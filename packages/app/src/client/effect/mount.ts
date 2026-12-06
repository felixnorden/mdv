// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: mounting the ported tree is the experiment.
/**
 * The bridge between the Model and the document: one component, one mount, and
 * the re-drive handle `BrowserHost.mountEffect` hands back. A session change
 * sends one message to that root, never a second mount, so the container is
 * replaced exactly never.
 */
import { Effect, Schema, type Scope } from "effect";
import { Head, Renderer, UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";

import {
  FramePropsSchema,
  ModelSchema,
  initModel,
  sessionFields,
  type FrameProps,
  type Model,
} from "./model.ts";
import { frameView } from "./view/frame.ts";

/** A session change is the only fact this slice's Model follows. */
export const FrameMessage = UiSchema.TaggedEnum({ SessionChanged: { session: Schema.Any } });

export type FrameMessage = typeof FrameMessage.Type;

export const Frame = Html.component({
  name: "PreviewFrame",
  props: FramePropsSchema,
  model: ModelSchema,
  message: FrameMessage,
}).make({
  init: ($) => initModel($.props),
  // The session travels in the message, so the transition is (Model, message) and
  // one render. The seed is a prop that never changes after mount.
  update: {
    SessionChanged: ($, { session }) => $.evolve(sessionFields($.props, session)),
  },
  head: ({ model }) => [Head.title(model.identity.title)],
  view: frameView,
});

/** The mounted tree: the caller reads its Model and re-drives its props. */
export type FrameRoot = Renderer.Root<Model, FrameMessage, FrameProps>;

/** How the tree reaches the page: the one seam a test doubles. */
export type FrameMount = (
  props: FrameProps,
  container: Element,
) => Effect.Effect<FrameRoot, never, Scope.Scope>;

/** `BrowserHost.mountEffect`, with this frame bound and the root handed back. */
const mountWithBrowserHost: FrameMount = (props, container) =>
  BrowserHost.mountEffect(Frame, props, container);

/**
 * Mounts the frame for the caller's Scope. The Scope is what keeps it mounted,
 * so the entry runs this for the life of the page rather than to completion.
 */
export const mountFrame = (deps: {
  readonly container: Element;
  readonly props: FrameProps;
  /** Absent on the page; a test passes the recorder it wants to drive. */
  readonly mount?: FrameMount | undefined;
}): Effect.Effect<FrameRoot, never, Scope.Scope> =>
  (deps.mount ?? mountWithBrowserHost)(deps.props, deps.container);

/**
 * A session change, re-driven rather than remounted: one message, one render,
 * and the container is never replaced.
 */
export const drive = (root: FrameRoot, session: FrameProps["session"]): void => {
  root.send(FrameMessage.SessionChanged({ session }));
};
