// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: mounting the ported tree is the experiment.
/**
 * The bridge between the Model and the document: one component, one mount, and
 * the handle `BrowserHost.mountEffect` hands back. A server message sends one
 * message to that root, never a second mount, so the container is replaced
 * exactly never.
 */
import { Effect, Schema, type Scope } from "effect";
import { Head, Renderer } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";

import { WriteAxes, WriteLineNumbers } from "./commands.ts";
import { FrameMessage } from "./messages.ts";
import { FramePropsSchema, ModelSchema, type FrameProps } from "./model.ts";
import {
  initPortModel,
  withChromeClosed,
  withConnection,
  withExportDismissed,
  withExportOpened,
  withLineNumbersToggled,
  withMessage,
  withModeToggled,
  withPanelToggled,
  withPresetChanged,
  type PortModel,
} from "./update.ts";
import { frameView } from "./view/frame.ts";

/**
 * The document holds the wire's blocks in a Map, so its Schema is the wire's
 * own decoder's business; the frame half is declared.
 */
export const PortModelSchema = Schema.Struct({
  frame: ModelSchema,
  document: Schema.Any,
});

/** The message enum lives in its own module so a view can name one. */
export { FrameMessage };

export const Frame = Html.component({
  name: "PreviewFrame",
  props: FramePropsSchema,
  model: PortModelSchema,
  message: FrameMessage,
}).make({
  init: ($) => initPortModel($.props),
  // The message carries the fact, so the transition is (Model, message) and one
  // render. The seed is a prop that never changes after mount.
  update: {
    // A connection scopes the stale-seq floor; it changes no document.
    ConnectionOpened: ($) => $.set(withConnection($.model, $.props)),
    // The fold returns the previous Model object when the reducer kept the
    // document; the renderer decides what to do with that identity.
    Received: ($, { message }) => $.set(withMessage($.model, $.props, message)),
    // The panel transitions are pure: a slot opens, and nothing outside the
    // rendered tree changes, so there is no Command to issue.
    InspectorToggled: ($) => $.set(withPanelToggled($.model, "settings")),
    IssuesToggled: ($) => $.set(withPanelToggled($.model, "issues")),
    ChromeClosed: ($) => $.set(withChromeClosed($.model)),
    ExportOpened: ($) => $.set(withExportOpened($.model)),
    ExportDismissed: ($) => $.set(withExportDismissed($.model)),
    // The choices a reload remembers write beside their transition, and only
    // when the transition moved: a refused toggle costs neither a render nor a
    // write, and the same Model object is the test for "moved".
    LineNumbersToggled: ($) => {
      const next = withLineNumbersToggled($.model);
      return next === $.model
        ? $.set(next)
        : $.set(next).run(WriteLineNumbers.make({ on: next.frame.states.lineNumbers }));
    },
    ModeToggled: ($) => {
      const next = withModeToggled($.model);
      return next === $.model
        ? $.set(next)
        : $.set(next).run(WriteAxes.make({ view: next.frame.view }));
    },
    PresetChanged: ($, { axis, value }) => {
      const next = withPresetChanged($.model, axis, value);
      return next === $.model
        ? $.set(next)
        : $.set(next).run(WriteAxes.make({ view: next.frame.view }));
    },
  },
  head: ({ model }) => [Head.title(model.frame.identity.title)],
  view: frameView,
});

/** The mounted tree: the caller reads its Model and sends it messages. */
export type FrameRoot = Renderer.Root<PortModel, FrameMessage, FrameProps>;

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
 * A session, delivered rather than remounted: one message, one render, and the
 * container is never replaced. Other messages take the socket's own path.
 */
export const drive = (root: FrameRoot, session: FrameProps["session"]): void => {
  // Nothing to apply before a session arrives; mounting already returned the
  // Model for that case, so a null sends nothing rather than an empty message.
  if (session !== null) root.send(FrameMessage.Received({ message: session }));
};
