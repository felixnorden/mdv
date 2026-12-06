// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: the frame is the ported arm's first markup.
/**
 * The page frame the browser assertions pin: the shell, the toolbar's skip
 * link, identity and status region, the document frame with its banner, and the
 * reading surface's identities. The selected region inside it stays absent, so
 * the page paints no `[data-block-id]` at all.
 *
 * Classes are set with `attr("class", …)` rather than the builder's `class`,
 * so the design scan's class reader sees the ported sources and the daisyUI
 * rule covers them (`src/client/design-system.test.ts`).
 */
import type { Html } from "effect/ui/html";

import { bannerSentence } from "../../export-copy.ts";
import { bannerLandmark, skipLink, statusRegion } from "../controls.ts";
import type { PortModel } from "../update.ts";
import { blocksView } from "./blocks.ts";

/**
 * Generic over the message so one view fits the component that composes it: the
 * frame sends nothing yet, so nothing here names a message.
 */
export const frameView = <Msg>(h: Html.H<Msg>, port: PortModel) => {
  const { frame: model, document } = port;
  return h.div
    .attr("class", "preview-shell")
    .attrs({
      // The shell's two states; the rail's gutter stays off while no rail renders.
      "data-inspector": model.states.inspector,
      "data-outline": model.states.outline ? "on" : undefined,
    })
    .children(
      // The page's one h1 is the toolbar's, and it is absent until a session
      // names the document: today's page renders no empty heading slot.
      h.header
        .attr("class", "mdv-toolbar")
        .attr("role", "banner")
        .children(
          skipLink(h),
          h.div
            .attr("class", "mdv-toolbar__group mdv-toolbar__identity")
            .children(
              model.identity.heading === null
                ? null
                : h.h1.attr("class", "preview-title").children(model.identity.heading),
              model.identity.fileName === null
                ? null
                : h.span.attr("class", "preview-file-name").children(model.identity.fileName),
            ),
          // Inside the banner landmark, as today: the page's one live region.
          statusRegion(h),
        ),
      h.main
        .attrs({ id: "preview-main" })
        .attr("class", "preview-main")
        .children(
          h.div.attr("class", "preview-document").children(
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
              .attrs({ id: "preview-document", tabindex: "-1" })
              .attr("class", "preview-body")
              .children(...blocksView(h, document)),
          ),
        ),
    );
};
