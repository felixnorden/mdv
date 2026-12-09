// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: the frame is the ported arm's first markup.
/**
 * The page frame the browser assertions pin: the shell, the toolbar (its own
 * module), the document frame with its banner, and the reading surface, which
 * holds the replayed document's block list.
 *
 * Classes are set with `attr("class", …)` rather than the builder's `class`,
 * so the design scan's class reader sees the ported sources and the daisyUI
 * rule covers them (`src/client/design-system.test.ts`).
 */
import type { Html } from "effect/ui/html";

import { diagnosticsView } from "../../diagnostics.ts";
import { levelOf } from "../../diagnostics-level.ts";
import { bannerSentence } from "../../export-copy.ts";
import { reconnectSentence } from "../../reconnect-copy.ts";
import { outlineOf } from "../../outline-derive.ts";
import { layoutStyleOf } from "../../session.ts";
import { bannerLandmark } from "../controls.ts";
import { type FrameMessage } from "../messages.ts";
import type { PreviewState } from "../../store.ts";
import type { PortModel } from "../update.ts";
import { blocksView } from "./blocks.ts";
import { railView } from "./outline.ts";
import { exportView } from "./export.ts";
import { issuesCardView, panelView } from "./panel.ts";
import { toolbarView } from "./toolbar.ts";

/**
 * The frame names the message because the toolbar sends one; the document half
 * still paints from the replay alone.
 */
export const frameView = (h: Html.H<FrameMessage>, port: PortModel) => {
  const { frame: model, document } = port;
  // The issues trigger and, later, the card read one derivation: the reasons
  // that did not expand, over the replayed order and the session's level.
  const issues = diagnosticsView({
    order: document.order,
    blocks: document.blocks,
    level: levelOf(document.session),
  });
  // One derivation for the rail and the shell's gutter attribute: the shared
  // outline, never a second copy. Two rows are the least an outline can be.
  const entries = outlineOf(document.order, document.blocks);
  return h.div
    .attr("class", "preview-shell")
    .attrs({
      // The shell's states, in today's spelling: the settings panel is the
      // inspector, the sheet yields to the page, and the rail's gutter is on
      // exactly while the rail itself renders.
      "data-inspector":
        model.states.chrome === "settings" && !model.states.exporting ? "open" : "closed",
      "data-export": model.states.exporting ? "open" : undefined,
      "data-outline": entries.length >= 2 ? "on" : undefined,
      // The session's own measurements, in React's serialization: a custom
      // property per axis and a space between them, so the two shells compare.
      style: styleOf(document.session),
    })
    .children(
      toolbarView(h, {
        model,
        issues: issues.total,
        inactive: model.states.exporting,
      }),
      // The panel sits under the toolbar in today's DOM, hidden while closed;
      // the issues card follows it, under the same one-slot rule.
      panelView(h, { model }),
      issuesCardView(h, { model, view: issues }),
      // Chrome, not content: the rail sits between the cards and main, so the
      // exported document and the reading surface compare equal.
      railView(h, {
        entries,
        activeId: model.rail.active,
        focusedId: model.rail.focused,
      }),
      h.main
        // The sheet owns the page while it is open, so the reading surface
        // leaves the tab order beside the toolbar.
        .attrs({ id: "preview-main", inert: model.states.exporting ? "" : undefined })
        .attr("class", "preview-main")
        .children(
          h.div.attr("class", "preview-document").children(
            // The reconnect notice comes first and yields to a store banner: a
            // version mismatch is the one close where retrying cannot help.
            document.banner === null && model.reconnect.attempts !== null
              ? bannerLandmark(h, {
                  tone: "warning",
                  children: reconnectSentence(model.reconnect.attempts),
                })
              : null,
            document.banner === null
              ? null
              : bannerLandmark(h, {
                  tone: document.banner.tone,
                  children: bannerSentence(document.banner),
                }),
            // The reading surface is the skip link's target, so it is a
            // programmatic focus stop; the blocks it holds paint from the
            // replayed document.
            h.article
              .attrs({
                id: "preview-document",
                tabindex: "-1",
                // The sheet reads this attribute, so it sits on the surface as
                // today, not on the shell.
                "data-line-numbers": model.states.lineNumbers ? "on" : undefined,
              })
              .attr("class", "preview-body")
              .children(...blocksView(h, document)),
          ),
        ),
      // The sheet is the page's one modal task: the scrim and the dialog sit
      // last, as today, over everything the frame paints.
      ...exportView(h, {
        open: model.states.exporting,
        format: model.export.format,
        // The displayed name only: the session's, or the document's own.
        fileName: document.session?.fileName ?? document.fileName,
        running: model.export.running,
        cancelling: model.export.cancelling,
        progress: model.export.progress,
      }),
    );
};

/**
 * The shell's custom properties, spelled as React writes them. `layoutStyleOf`
 * is today's own reader, so the two arms take the values from one place; only
 * the serialization is this function's, and a browser assertion compares it.
 */
const styleOf = (session: PreviewState["session"]): string | undefined => {
  const style = layoutStyleOf(session);
  if (style === undefined) return undefined;
  return Object.entries(style)
    .map(([name, value]) => `${name}: ${value};`)
    .join(" ");
};
