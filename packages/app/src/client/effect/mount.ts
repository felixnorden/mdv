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

import { outlineOf } from "../outline-derive.ts";
import type { ServerMessage } from "@mdv/core/protocol";
import type { PreviewState } from "../store.ts";
import {
  SettleFrame,
  CancelExport,
  ChooseCodeTheme,
  ChromeSettled,
  ChoosePageTheme,
  FocusRailRow,
  FocusTrigger,
  PlaceMenu,
  ScrollHeading,
  StartExport,
  WriteAxes,
  WriteChrome,
  WriteLineNumbers,
  WriteMode,
  WriteSheets,
} from "./commands.ts";
import { FrameMessage } from "./messages.ts";
import { diagramRegions } from "./diagram-watch.ts";
import { FramePropsSchema, ModelSchema, type FrameProps } from "./model.ts";
import {
  initPortModel,
  withChromeClosed,
  withClearedIssues,
  withCodeThemeSet,
  withConnection,
  withConnectionClosed,
  withExportDismissed,
  withExportFormatChosen,
  withExportOpened,
  withExportRequested,
  withExportSettled,
  withLineNumbersToggled,
  withMenuClosed,
  withMenuMoved,
  withMenuOpened,
  withMenuPlaced,
  withMessage,
  withModeToggled,
  withPageThemeSet,
  withPanelToggled,
  withPresetChanged,
  withRailActive,
  withRailFocused,
  withRailKey,
  type PortModel,
} from "./update.ts";
import { frameView } from "./view/frame.ts";
import { INSPECTOR_TOGGLE, menuTriggerSelector } from "./view/panel.ts";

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
    // A connection scopes the stale-seq floor; it changes no document. Both
    // edges close the sheet, as today's page does.
    ConnectionOpened: ($) => $.set(withConnection($.model, $.props)),
    ConnectionClosed: ($) => $.set(withConnectionClosed($.model)),
    // The fold returns the previous Model object when the reducer kept the
    // document; the renderer decides what to do with that identity.
    // A session frame also carries the appearance the entry resolved from it.
    // The fold applies it, and the root and the head follow in one write when
    // either actually moved; a patch carries none and costs no write.
    Received: ($, { message, appearance = null }) => {
      const folded = withMessage($.model, $.props, message, appearance);
      // A frame that cleared the last issue cannot leave the card open: its
      // trigger is gone, so the card closes and focus falls to the reading.
      const settled = withClearedIssues(folded);
      // A written export closes the sheet; a cancelled one leaves it open.
      const next = withExportSettled(settled.model, message);
      if (next === $.model && appearance === null) return $.set(next);
      return $.set(next).run(
        SettleFrame.make({
          view: next.frame.view,
          ids: next.frame.code,
          session: next.document.session,
          // Today's page only stores the card when its own rule closed it.
          chrome: settled.cleared ? next.frame.states.chrome : null,
          focus: settled.cleared ? ".preview-body" : null,
          // A patch moved blocks above the reader, so the anchor corrects what
          // native anchoring cannot; a cursor asks for one placement, and the
          // covered regions ask for a drawing at their new hash.
          anchor: message._tag === "patch",
          cursor: cursorPlacement(message, next.document),
          diagrams: diagramRegions(next.document),
        }),
      );
    },
    // A slot opens, and today's page stores it: the write is the whole act, so
    // a refused toggle costs neither a render nor a write.
    InspectorToggled: ($) => {
      const next = withPanelToggled($.model, "settings");
      return next === $.model
        ? $.set(next)
        : $.set(next).run(WriteChrome.make({ chrome: next.frame.states.chrome }));
    },
    IssuesToggled: ($) => {
      const next = withPanelToggled($.model, "issues");
      return next === $.model
        ? $.set(next)
        : $.set(next).run(WriteChrome.make({ chrome: next.frame.states.chrome }));
    },
    // Close returns focus to the panel's own trigger, as today's card does.
    ChromeClosed: ($) => {
      const selector = chromeTriggerOf($.model.frame.states.chrome);
      const next = withChromeClosed($.model);
      return next === $.model
        ? $.set(next)
        : $.set(next).run(ChromeSettled.make({ chrome: next.frame.states.chrome, selector }));
    },
    // Escape, a press outside and focus leaving land here; the event decided
    // whether the layer still held focus, so that decision travels with it.
    ChromeDismissed: ($, { returnFocus }) => {
      const selector = chromeTriggerOf($.model.frame.states.chrome);
      const next = withChromeClosed($.model);
      if (next === $.model) return $.set(next);
      return $.set(next).run(
        ChromeSettled.make({
          chrome: next.frame.states.chrome,
          selector: returnFocus ? selector : null,
        }),
      );
    },
    // The sheet's four intents. A format press is a pure Model change; Done is
    // one request, and both ways out cancel a request in flight or close an
    // idle sheet, as today's page decides in its own handler.
    ExportOpened: ($) => $.set(withExportOpened($.model)),
    ExportFormatChosen: ($, { format }) => $.set(withExportFormatChosen($.model, format)),
    ExportConfirmed: ($) => {
      const next = withExportRequested($.model);
      return next === $.model
        ? $.set(next)
        : $.set(next).run(
            StartExport.make({ format: next.frame.export.format, code: next.frame.code }),
          );
    },
    ExportDismissed: ($) => {
      // The request the press cancels is the one before the transition: the
      // reducer clears it, so a read afterwards could not tell the two apart.
      const pending = $.model.document.export.pending !== null;
      const next = withExportDismissed($.model);
      if (next === $.model) return $.set(next);
      return pending ? $.set(next).run(CancelExport.make({})) : $.set(next);
    },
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
      if (next === $.model) return $.set(next);
      // The choice is stored with the session mode it was made under, so the
      // next load keeps it; today's page writes the same pair in its handler.
      return $.set(next).run(
        WriteMode.make({
          view: next.frame.view,
          mode: next.frame.view.colorMode,
          configured: next.document.session?.themeMode ?? "system",
        }),
      );
    },
    PresetChanged: ($, { axis, value }) => {
      const next = withPresetChanged($.model, axis, value);
      return next === $.model
        ? $.set(next)
        : $.set(next).run(WriteAxes.make({ view: next.frame.view }));
    },
    // A list opening is placed from its trigger's own rect, measured where the
    // document lives; the focus and the row's scroll land when the list is
    // committed, through the mount.
    MenuOpened: ($, { menu, active }) => {
      const next = withMenuOpened($.model, menu, active);
      return next === $.model
        ? $.set(next)
        : $.set(next).run(PlaceMenu.make({ trigger: menuTriggerSelector(menu) }));
    },
    // Escape and a choice return focus to the trigger; Tab and a press outside
    // leave focus where the browser put it.
    MenuClosed: ($, { returnFocus }) => {
      const menu = $.model.frame.menu.open;
      const next = withMenuClosed($.model);
      if (next === $.model) return $.set(next);
      return returnFocus
        ? $.set(next).run(FocusTrigger.make({ selector: triggerOf(menu) }))
        : $.set(next);
    },
    MenuMoved: ($, { index }) => $.set(withMenuMoved($.model, index)),
    MenuPlaced: ($, { top, left, width }) => $.set(withMenuPlaced($.model, { top, left, width })),
    // A choice closes the list back onto its trigger and answers with the
    // page's own write, which the next message paints.
    MenuChosen: ($, { value }) => {
      const menu = $.model.frame.menu.open;
      const next = withMenuClosed($.model);
      if (next === $.model) return $.set(next);
      const focus = FocusTrigger.make({ selector: triggerOf(menu) });
      const view = $.model.frame.view;
      if (menu === "pageTheme") {
        if (value === view.pageTheme) return $.set(next).run(focus);
        return $.set(next).run(
          focus,
          ChoosePageTheme.make({
            slots: $.model.frame.slots,
            mode: view.colorMode,
            name: value,
            configured: $.model.frame.appearance.page[view.colorMode],
          }),
        );
      }
      if (menu === "codeTheme") {
        if (value === $.model.frame.code[view.colorMode]) return $.set(next).run(focus);
        return $.set(next).run(
          focus,
          ChooseCodeTheme.make({
            ids: $.model.frame.code,
            mode: view.colorMode,
            id: value,
            configured: $.model.frame.appearance.code[view.colorMode],
          }),
        );
      }
      return $.set(next).run(focus);
    },
    PageThemeSet: ($, { slots }) => {
      const next = withPageThemeSet($.model, slots);
      return next === $.model
        ? $.set(next)
        : $.set(next).run(WriteAxes.make({ view: next.frame.view }));
    },
    CodeThemeSet: ($, { light, dark }) => {
      const next = withCodeThemeSet($.model, { light, dark });
      return next === $.model
        ? $.set(next)
        : $.set(next).run(
            WriteSheets.make({ ids: next.frame.code, session: $.model.document.session }),
          );
    },
    // A rail key moves the roving identity in the Model; the row's focus is the
    // one effect, and it is issued only when the identity actually moved.
    RailKeyPressed: ($, { key }) => {
      const next = withRailKey($.model, key);
      if (next === $.model) return $.set(next);
      const entries = outlineOf($.model.document.order, $.model.document.blocks);
      const index = entries.findIndex((entry) => entry.id === next.frame.rail.focused);
      return index < 0 ? $.set(next) : $.set(next).run(FocusRailRow.make({ index }));
    },
    // A row's own focus (from Tab or the command above) lands here; the same id
    // returns the same Model, so the command's own focus is not a second render.
    RailFocused: ($, { id }) => $.set(withRailFocused($.model, id)),
    // The section at the reading line, measured where the document lives.
    RailActive: ($, { id }) => $.set(withRailActive($.model, id)),
    // A row's activation is the heading scroll, with the session's preference.
    RailNavigated: ($, { id }) =>
      $.set($.model).run(
        ScrollHeading.make({ id, smooth: $.model.document.session?.smoothScroll ?? true }),
      ),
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
/**
 * The cursor a frame asks the page to place, as the shared rule's own inputs:
 * the message's block and fraction, the document it was written against, and
 * the session's preferences. Anything else is no placement at all.
 */
const cursorPlacement = (
  message: ServerMessage,
  document: PreviewState,
): {
  readonly blockId: string;
  readonly fraction: number;
  readonly seq: number;
  readonly appliedSeq: number;
  readonly mode: "middle" | "top" | "relative";
  readonly smooth: boolean;
} | null => {
  if (message._tag !== "cursor") return null;
  return {
    blockId: message.blockId,
    fraction: message.fraction,
    seq: message.seq,
    appliedSeq: document.lastSeq,
    mode: document.session?.scrollMode ?? "middle",
    smooth: document.session?.smoothScroll ?? true,
  };
};

/** The toolbar trigger a panel returns focus to, by the slot it occupies. */
const chromeTriggerOf = (chrome: PortModel["frame"]["states"]["chrome"]): string =>
  chrome === "issues" ? "[data-issues-toggle]" : INSPECTOR_TOGGLE;

/** The trigger a closed list returns focus to; a closed menu has none to name. */
const triggerOf = (menu: PortModel["frame"]["menu"]["open"]): string =>
  menu === null ? "" : menuTriggerSelector(menu);

export const drive = (root: FrameRoot, session: FrameProps["session"]): void => {
  // Nothing to apply before a session arrives; mounting already returned the
  // Model for that case, so a null sends nothing rather than an empty message.
  if (session !== null) root.send(FrameMessage.Received({ message: session }));
};
