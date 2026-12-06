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
  appearance: appearanceOf({ seed: props.seed, session: document.session }),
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
