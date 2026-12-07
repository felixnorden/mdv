/**
 * The ported update. The document reducer is the React arm's own
 * `applyServerMessage`, imported and run unchanged; this module adds nothing to
 * it but the fold that puts its result into the Model the frame paints.
 *
 * The Model is two fields because the two facts change at different rates: the
 * document is every server message, and the frame is what the chrome paints
 * from it. `withMessage` returns the same Model object when the reducer returns
 * the same document, so a stale frame costs no render.
 */
import type { ServerMessage } from "@mdv/core/protocol";

import {
  applyServerMessage,
  connectionOpened,
  emptyPreviewState,
  type PreviewState,
} from "../store.ts";
import { SCALE_PRESETS, WIDTH_PRESETS } from "../view-presets.ts";
import { appearanceOf, identityOf, initModel, type FrameProps, type Model } from "./model.ts";

/** The whole ported Model: the painted frame, and the document behind it. */
export type PortModel = {
  readonly frame: Model;
  readonly document: PreviewState;
};

/**
 * A page before its first message: the frame from the props, and a document
 * whose session slot already holds the session the page was served with. The
 * fold reads that slot, so leaving it empty would drop a served heading on the
 * first message.
 */
export const initPortModel = (props: FrameProps): PortModel => ({
  frame: initModel(props),
  // Fresh collections: `emptyPreviewState` is a module singleton, and a model
  // that shared its Map would leak any in-place edit across every page and test.
  document: {
    ...emptyPreviewState,
    order: [],
    blocks: new Map(),
    ...(props.session === null ? {} : { session: props.session }),
  },
});

/**
 * The one fold: the appearance and the identity are functions of the seed, the
 * newest session and the document, exactly as the React page derives them.
 */
const fold = (frame: Model, props: FrameProps, document: PreviewState): Model => ({
  ...frame,
  appearance: appearanceOf({ ...props, session: document.session }),
  identity: identityOf(document.session, document),
});

/**
 * A socket opened: the reducer's own connection rule clears the stale floor so
 * a replayed frame is never dropped, and the frame re-derives from what is left.
 */
export const withConnection = (model: PortModel, props: FrameProps): PortModel => {
  const document = connectionOpened(model.document);
  return { document, frame: fold(model.frame, props, document) };
};

/**
 * One server message: the reducer first, then the fold only when the document
 * actually changed. A stale patch returns the same document, so it returns the
 * same Model and the renderer has nothing to paint.
 */
export const withMessage = (
  model: PortModel,
  props: FrameProps,
  message: ServerMessage,
): PortModel => {
  const document = applyServerMessage(model.document, message);
  return document === model.document
    ? model
    : { document, frame: fold(model.frame, props, document) };
};

/**
 * The chrome's state transitions, kept here with the fold so `mount.ts` stays a
 * message table. Each returns the same Model object when the message changes
 * nothing — a refused toggle costs no render.
 *
 * The rules are today's page's: one panel at a time, the modal sheet closes the
 * panels and owns the page while it is open, and a toggle is refused while the
 * sheet holds the page.
 */
const sameStates = (a: Model["states"], b: Model["states"]): boolean =>
  a.chrome === b.chrome &&
  a.exporting === b.exporting &&
  a.lineNumbers === b.lineNumbers &&
  a.outline === b.outline;

const withStates = (model: PortModel, states: Model["states"]): PortModel =>
  sameStates(model.frame.states, states) ? model : { ...model, frame: { ...model.frame, states } };

/** One panel opens, or the same one closes; the sheet refuses both. */
export const withPanelToggled = (model: PortModel, panel: "settings" | "issues"): PortModel => {
  const states = model.frame.states;
  if (states.exporting) return model;
  const chrome = states.chrome === panel ? "none" : panel;
  return chrome === states.chrome ? model : withStates(model, { ...states, chrome });
};

/** Escape, the scrim or a close control: every one of them lands here. */
export const withChromeClosed = (model: PortModel): PortModel =>
  model.frame.states.chrome === "none"
    ? model
    : withStates(model, { ...model.frame.states, chrome: "none" });

/** The sheet is the one modal task: it closes the panels and owns the page. */
export const withExportOpened = (model: PortModel): PortModel =>
  model.frame.states.exporting && model.frame.states.chrome === "none"
    ? model
    : withStates(model, { ...model.frame.states, exporting: true, chrome: "none" });

export const withExportDismissed = (model: PortModel): PortModel =>
  model.frame.states.exporting
    ? withStates(model, { ...model.frame.states, exporting: false })
    : model;

/* The two toggles change one flag each; neither is refused by the sheet, because
   today's page keeps them available behind the modal. */
export const withLineNumbersToggled = (model: PortModel): PortModel =>
  withStates(model, { ...model.frame.states, lineNumbers: !model.frame.states.lineNumbers });

/** One offered value per axis; the guards narrow what the message carried. */
const isWidth = (value: string): value is Model["view"]["width"] =>
  WIDTH_PRESETS.some((preset) => preset === value);

const isScale = (value: string): value is Model["view"]["scale"] =>
  SCALE_PRESETS.some((preset) => preset === value);

/**
 * The scheme toggle: the painted name is the other slot's, which is why the
 * model remembers the slots and paints one name.
 */
export const withModeToggled = (model: PortModel): PortModel => {
  const { view, slots } = model.frame;
  const colorMode = view.colorMode === "dark" ? "light" : "dark";
  return withView(model, { ...view, colorMode, pageTheme: slots[colorMode] });
};

/** One preset axis moves, and only to a value the control offers. */
export const withPresetChanged = (
  model: PortModel,
  axis: "width" | "scale",
  value: string,
): PortModel => {
  const view = model.frame.view;
  if (axis === "width") {
    if (!isWidth(value) || view.width === value) return model;
    return withView(model, { ...view, width: value });
  }
  if (!isScale(value) || view.scale === value) return model;
  return withView(model, { ...view, scale: value });
};

/** The four axes are the write site's whole input; the same view costs no run. */
const sameView = (a: Model["view"], b: Model["view"]): boolean =>
  a.pageTheme === b.pageTheme &&
  a.colorMode === b.colorMode &&
  a.width === b.width &&
  a.scale === b.scale;

const withView = (model: PortModel, view: Model["view"]): PortModel =>
  sameView(model.frame.view, view) ? model : { ...model, frame: { ...model.frame, view } };
