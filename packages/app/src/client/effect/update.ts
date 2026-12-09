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

import { diagnosticsView } from "../diagnostics.ts";
import { levelOf } from "../diagnostics-level.ts";
import { outlineOf } from "../outline-derive.ts";
import {
  applyServerMessage,
  cancelExport,
  connectionClosed,
  connectionOpened,
  emptyPreviewState,
  openExport,
  requestExport,
  type ExportFormat,
  type PreviewState,
} from "../store.ts";
import { SCALE_PRESETS, WIDTH_PRESETS } from "../view-presets.ts";
import {
  appearanceOf,
  exportOf,
  identityOf,
  initModel,
  type FrameProps,
  type MenuName,
  type Model,
  type Placement,
  type SessionAppearance,
} from "./model.ts";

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
 * The export's running facts are the shared slice's, turned into Model fields
 * here: the reduce that records a request, its progress and its answer owns
 * them, and this arm paints what it recorded.
 */
const runningOf = (
  slice: PreviewState["export"],
): Pick<Model["export"], "running" | "cancelling" | "progress"> => ({
  running: slice.pending !== null,
  cancelling: slice.cancelling,
  progress: slice.progress,
});

/**
 * The one fold: the appearance and the identity are functions of the seed, the
 * newest session and the document, exactly as the React page derives them.
 */
const fold = (frame: Model, props: FrameProps, document: PreviewState): Model => {
  // The region re-derives from the newest session, but the format a reader chose
  // survives: today's page keeps `export.format` across every server message.
  const region = exportOf(document.session);
  return {
    ...frame,
    appearance: appearanceOf({ ...props, session: document.session }),
    identity: identityOf(document.session, document),
    export: { ...region, format: frame.export.format, ...runningOf(document.export) },
  };
};

/**
 * The two connection edges, as today's page runs them. The sheet's flag lives in
 * `states`, so the close must be written here too: the store's `connectionOpened`
 * and `connectionClosed` both reset its own export slice, and a page that kept a
 * modal sheet over a dead socket would disagree with the arm it replaces.
 */
const sheetClosed = (frame: Model): Model =>
  frame.states.exporting ? { ...frame, states: { ...frame.states, exporting: false } } : frame;

/** The attempt count, with the same Model when it already reads what it should. */
const withAttempts = (frame: Model, attempts: number | null): Model =>
  frame.reconnect.attempts === attempts ? frame : { ...frame, reconnect: { attempts } };

/**
 * A socket opened: the reducer's own connection rule clears the stale floor so
 * a replayed frame is never dropped, and the frame re-derives from what is left.
 *
 * This is the one transition that allocates unconditionally, and deliberately:
 * `connectionOpened` returns a new state object even when the three fields it
 * clears were already clear, so React's page renders once per connection too.
 * Folding an identity check in here would be a render the other arm does not
 * have, which is the divergence the no-op rule exists to prevent.
 */
export const withConnection = (model: PortModel, props: FrameProps): PortModel => {
  const document = connectionOpened(model.document);
  return { document, frame: sheetClosed(fold(model.frame, props, document)) };
};

/**
 * A close: today's page closes the sheet, resets its export slice and counts the
 * attempt; the count clears on the next frame, never on a reconnect. No
 * transition here can be a no-op — the count always moves.
 */
export const withConnectionClosed = (model: PortModel): PortModel => {
  const attempts = (model.frame.reconnect.attempts ?? 0) + 1;
  return {
    document: connectionClosed(model.document),
    frame: { ...sheetClosed(model.frame), reconnect: { attempts } },
  };
};

/**
 * One server message: the reducer first, then the fold only when the document
 * actually changed. A stale patch returns the same document, so it returns the
 * same Model and the renderer has nothing to paint. A frame also clears the
 * reconnect count, as today's page does on every decoded message.
 */
export const withMessage = (
  model: PortModel,
  props: FrameProps,
  message: ServerMessage,
  appearance: SessionAppearance | null = null,
): PortModel => {
  const document = applyServerMessage(model.document, message);
  const folded = withAttempts(
    document === model.document ? model.frame : fold(model.frame, props, document),
    null,
  );
  // A session frame carries the appearance the entry resolved from it. Today's
  // page re-derives the four axes on every session, so the fold applies the same
  // answer here: one render, and the handler writes the root and the head.
  const frame = appearance === null ? folded : withAppearance(folded, appearance);
  return document === model.document && frame === model.frame ? model : { document, frame };
};

/**
 * The session's appearance, applied to the frame. It returns the frame it was
 * given when all four facts already read that way, so a session frame that
 * changed only the document costs no axis write.
 */
export const withAppearance = (frame: Model, appearance: SessionAppearance): Model => {
  const unchanged =
    frame.slots.light === appearance.slots.light &&
    frame.slots.dark === appearance.slots.dark &&
    frame.code.light === appearance.code.light &&
    frame.code.dark === appearance.code.dark &&
    frame.view.colorMode === appearance.colorMode &&
    frame.view.pageTheme === appearance.pageTheme;
  if (unchanged) return frame;
  return {
    ...frame,
    slots: appearance.slots,
    code: appearance.code,
    view: { ...frame.view, colorMode: appearance.colorMode, pageTheme: appearance.pageTheme },
  };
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
  a.chrome === b.chrome && a.exporting === b.exporting && a.lineNumbers === b.lineNumbers;

const withStates = (model: PortModel, states: Model["states"]): PortModel =>
  sameStates(model.frame.states, states) ? model : { ...model, frame: { ...model.frame, states } };

/** One panel opens, or the same one closes; the sheet refuses both. */
export const withPanelToggled = (model: PortModel, panel: "settings" | "issues"): PortModel => {
  const states = model.frame.states;
  if (states.exporting) return model;
  const chrome = states.chrome === panel ? "none" : panel;
  return chrome === states.chrome ? model : withStates(model, { ...states, chrome });
};

/**
 * When the last reason clears, the issues action disappears and the card cannot
 * stay: today's page closes it in an effect and focuses the reading surface,
 * because the trigger that would take focus back is gone with it.
 */
export const withClearedIssues = (
  model: PortModel,
): { readonly model: PortModel; readonly cleared: boolean } => {
  if (model.frame.states.chrome !== "issues") return { model, cleared: false };
  const total = diagnosticsView({
    order: model.document.order,
    blocks: model.document.blocks,
    level: levelOf(model.document.session),
  }).total;
  if (total > 0) return { model, cleared: false };
  return { model: withChromeClosed(model), cleared: true };
};

/** Escape, the scrim or a close control: every one of them lands here. */
export const withChromeClosed = (model: PortModel): PortModel =>
  model.frame.states.chrome === "none"
    ? model
    : withStates(model, { ...model.frame.states, chrome: "none" });

/**
 * Today's `openExport`: the sheet opens on a format, closes the panels and owns
 * the page. The trigger opens it on the session's preference, so a reopen does
 * not keep a choice the reader made last time; a format press reuses the same
 * transition, which is why the two are one function.
 */
const openedOn = (model: PortModel, format: ExportFormat): PortModel => {
  const before = model.frame.states;
  const opened = { ...before, exporting: true, chrome: "none" as const };
  // A format press inside the open sheet changes no state, so it keeps the same
  // states object and only the region moves.
  const states = sameStates(before, opened) ? before : opened;
  if (states === before && model.frame.export.format === format) return model;
  return {
    ...model,
    frame: {
      ...model.frame,
      states,
      export: { ...model.frame.export, format },
    },
  };
};

export const withExportOpened = (model: PortModel): PortModel =>
  openedOn(model, model.frame.export.preferred);

/** One segment of the format pair: the Model changes, nothing else does. */
export const withExportFormatChosen = (model: PortModel, format: ExportFormat): PortModel =>
  openedOn(model, format);

/**
 * The sheet closes and the region settles. Escape, the scrim, the close control
 * and Cancel all land here: a request in flight is cancelled, and an idle sheet
 * closes. Today's page makes the same two-way decision in its one handler.
 */
const closed = (model: PortModel): PortModel =>
  model.frame.states.exporting
    ? withStates(model, { ...model.frame.states, exporting: false })
    : model;

/** One request's own facts, with the same Model when the reducer refused it. */
const withRunning = (model: PortModel, document: PreviewState): PortModel =>
  document === model.document
    ? model
    : {
        document,
        frame: {
          ...model.frame,
          export: { ...model.frame.export, ...runningOf(document.export) },
        },
      };

/** Done: the sheet's format reaches the reducer, then one request is recorded. */
export const withExportRequested = (model: PortModel): PortModel => {
  const slice = model.document.export;
  // The reducer refuses a second request while one is in flight: the press
  // costs no render and no second frame.
  if (slice.pending !== null || slice.cancelling) return model;
  const synced =
    slice.format === model.frame.export.format
      ? model.document
      : openExport(model.document, model.frame.export.format);
  return withRunning(model, requestExport(synced));
};

/** A cancel pressed: the sheet waits for the frame that answers it. */
const withExportCancelled = (model: PortModel): PortModel =>
  withRunning(model, cancelExport(model.document));

/** Escape, the scrim, Close or Cancel: cancel a request, else close the sheet. */
export const withExportDismissed = (model: PortModel): PortModel => {
  const slice = model.document.export;
  if (slice.cancelling) return model;
  if (slice.pending !== null) return withExportCancelled(model);
  return closed(model);
};

/**
 * A written result closes the sheet; a cancelled one leaves it open on the idle
 * body, so the reader can press Done again. The reducer decided the slice; this
 * is the sheet's own edge of the same frame.
 */
export const withExportSettled = (model: PortModel, message: ServerMessage): PortModel =>
  message._tag === "exportResult" && message.outcome === "written" ? closed(model) : model;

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

/* The Appearance group's two lists. The rules are today's `Dropdown`: one list
   at a time, an active row that stays inside the options, and a placement that
   only an open list carries. */
const samePlacement = (a: Model["menu"]["placement"], b: Model["menu"]["placement"]): boolean =>
  a === b ||
  (a !== null && b !== null && a.top === b.top && a.left === b.left && a.width === b.width);

const sameMenu = (a: Model["menu"], b: Model["menu"]): boolean =>
  a.open === b.open && a.active === b.active && samePlacement(a.placement, b.placement);

const withMenu = (model: PortModel, menu: Model["menu"]): PortModel =>
  sameMenu(model.frame.menu, menu) ? model : { ...model, frame: { ...model.frame, menu } };

/** A trigger opens its list at the selected row, exactly as today's control. */
export const withMenuOpened = (model: PortModel, menu: MenuName, active: number): PortModel => {
  const current = model.frame.menu;
  const index = Math.max(0, Math.trunc(active));
  if (current.open === menu && current.active === index) return model;
  return withMenu(model, {
    open: menu,
    active: index,
    // A list that moves between triggers has no older placement to keep.
    placement: current.open === menu ? current.placement : null,
  });
};

/** Escape, a choice, Tab or a press outside: every close clears the placement. */
export const withMenuClosed = (model: PortModel): PortModel =>
  model.frame.menu.open === null
    ? model
    : withMenu(model, { ...model.frame.menu, open: null, placement: null });

/** Arrow, Home and End move the active row; the view clamps it to the options. */
export const withMenuMoved = (model: PortModel, index: number): PortModel => {
  const menu = model.frame.menu;
  if (menu.open === null || index < 0 || index === menu.active) return model;
  return withMenu(model, { ...menu, active: index });
};

/** The measured rect is the open list's; a late measurement of a closed one is stale. */
export const withMenuPlaced = (model: PortModel, placement: Placement): PortModel => {
  const menu = model.frame.menu;
  if (menu.open === null || samePlacement(menu.placement, placement)) return model;
  return withMenu(model, { ...menu, placement });
};

/** The page theme's own answer: one remembered slot per scheme, unchanged when refused. */
export const withPageThemeSet = (model: PortModel, slots: Model["slots"]): PortModel => {
  const pageTheme = slots[model.frame.view.colorMode];
  if (
    slots.light === model.frame.slots.light &&
    slots.dark === model.frame.slots.dark &&
    pageTheme === model.frame.view.pageTheme
  ) {
    return model;
  }
  return withView(
    { ...model, frame: { ...model.frame, slots } },
    { ...model.frame.view, pageTheme },
  );
};

/** The code sheets' own answer: the display's two ids, as `withTheme` returned them. */
export const withCodeThemeSet = (model: PortModel, code: Model["code"]): PortModel =>
  code.light === model.frame.code.light && code.dark === model.frame.code.dark
    ? model
    : { ...model, frame: { ...model.frame, code } };

/* The rail's two identities. The rows stay derived from the document, so this
   holds only which row is at the reading line and which one the tab stop sits
   on; the same pair costs no render. */
const sameRail = (a: Model["rail"], b: Model["rail"]): boolean =>
  a.active === b.active && a.focused === b.focused;

const withRail = (model: PortModel, rail: Model["rail"]): PortModel =>
  sameRail(model.frame.rail, rail) ? model : { ...model, frame: { ...model.frame, rail } };

/** The section at the reading line, as the mount measured it. */
export const withRailActive = (model: PortModel, id: string | null): PortModel =>
  withRail(model, { ...model.frame.rail, active: id });

/** The row holding focus; a row's own focus message repeats this id. */
export const withRailFocused = (model: PortModel, id: string | null): PortModel =>
  withRail(model, { ...model.frame.rail, focused: id });

/**
 * The rail's four keys, with today's arithmetic: the move starts at the focused
 * row (or the first while none is focused), clamps to the ends, and any other
 * key changes nothing. The rows are re-derived here because the Model keeps only
 * identities, never a second copy of the outline.
 */
export const withRailKey = (model: PortModel, key: string): PortModel => {
  const entries = outlineOf(model.document.order, model.document.blocks);
  if (entries.length === 0) return model;

  const last = entries.length - 1;
  const focused = model.frame.rail.focused;
  const from = Math.max(
    0,
    entries.findIndex((entry) => entry.id === focused),
  );
  const to =
    key === "ArrowDown"
      ? Math.min(from + 1, last)
      : key === "ArrowUp"
        ? Math.max(from - 1, 0)
        : key === "Home"
          ? 0
          : key === "End"
            ? last
            : null;
  if (to === null) return model;

  const next = entries[to];
  return next === undefined ? model : withRailFocused(model, next.id);
};
