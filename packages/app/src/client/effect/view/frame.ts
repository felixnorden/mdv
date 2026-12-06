// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: the frame is the ported arm's first markup.
/**
 * The page frame the browser assertions pin: the shell, the toolbar's identity,
 * and the reading surface's identities and relationships. The selected region
 * inside it stays absent, so the page paints no `[data-block-id]` at all.
 *
 * Classes are set with `attr("class", …)` rather than the builder's `class`,
 * so the design scan's class reader sees the ported sources and the daisyUI
 * rule covers them (`src/client/design-system.test.ts`).
 */
import type { Html } from "effect/ui/html";

import type { Model } from "../model.ts";

/**
 * Generic over the message so one view fits the component that composes it: the
 * frame sends nothing yet, so nothing here names a message.
 */
export const frameView = <Msg>(h: Html.H<Msg>, model: Model) =>
  h.div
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
        ),
      h.main
        .attrs({ id: "preview-main" })
        .attr("class", "preview-main")
        .children(
          h.div.attr("class", "preview-document").children(
            // The reading surface is the skip link's target, so it is a
            // programmatic focus stop; the region inside it stays absent.
            h.article
              .attrs({ id: "preview-document", tabindex: "-1" })
              .attr("class", "preview-body"),
          ),
        ),
    );
