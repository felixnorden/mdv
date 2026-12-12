// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: the issues card reads the atom graph.
/**
 * The issues card region: the one card the issues trigger opens, painted from
 * the shared issue derivation. When a frame clears the last issue the trigger
 * that owns the card is gone, so the card closes itself and focus falls to the
 * reading surface — today's rule, moved to the region that owns the card.
 */
import { Match, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ChromeSettled } from "../commands.ts";
import { ISSUES_TOGGLE, issuesCardView } from "../view/panel.ts";
import type { IssuesEvent } from "../view/events.ts";
import { layerWatchFor, type LayerEvent } from "../view/layers.ts";
import { ChromeKey, ExportSheetKey, IssuesKey } from "../shared-keys.ts";

export const IssuesMessage = UiSchema.TaggedEnum({
  ChromeClosed: {},
  ChromeDismissed: { returnFocus: Schema.Boolean },
  // The derivation reached zero: the trigger is gone, so the card closes.
  Cleared: {},
});

export type IssuesMessage = typeof IssuesMessage.Type;

/** The card's own two events; a panel's list events never reach it. */
const on = (event: IssuesEvent): IssuesMessage =>
  Match.value(event).pipe(
    Match.tag("ChromeClosed", () => IssuesMessage.ChromeClosed()),
    Match.tag("ChromeDismissed", (current) =>
      IssuesMessage.ChromeDismissed({ returnFocus: current.returnFocus }),
    ),
    Match.exhaustive,
  );

/**
 * The card's watch raises only the shared dismissal; a list request cannot
 * reach it, because the card installs no list.
 */
const layerOn = (event: LayerEvent): IssuesMessage =>
  Match.value(event).pipe(
    Match.tag("ChromeDismissed", (current) =>
      IssuesMessage.ChromeDismissed({ returnFocus: current.returnFocus }),
    ),
    Match.orElse(() => IssuesMessage.ChromeClosed()),
  );

const layerWatch = layerWatchFor(layerOn);

export const IssuesCard = Html.component({
  name: "PreviewIssuesCard",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: IssuesMessage,
  reads: {
    // The card closes on the transition to zero, not on a repeat reading.
    issues: {
      provider: IssuesKey,
      onChange: (value: { readonly total: number }) =>
        value.total === 0 ? IssuesMessage.Cleared() : undefined,
    },
    chrome: ChromeKey,
    sheet: ExportSheetKey,
  },
}).make({
  init: () => null,
  update: {
    ChromeClosed: ($) =>
      $.set($.model).run(
        ChromeKey.set("nothing"),
        ChromeSettled.make({ chrome: "none", selector: ISSUES_TOGGLE }),
      ),
    ChromeDismissed: ($, { returnFocus }) =>
      $.set($.model).run(
        ChromeKey.set("nothing"),
        ChromeSettled.make({ chrome: "none", selector: returnFocus ? ISSUES_TOGGLE : null }),
      ),
    // Only an open card closes on zero; a card already closed costs nothing.
    Cleared: ($) =>
      $.reads.chrome !== "issues"
        ? $
        : $.set($.model).run(
            ChromeKey.set("nothing"),
            ChromeSettled.make({ chrome: "none", selector: ".preview-body" }),
          ),
  },
  view: (h) =>
    issuesCardView(h, {
      states: {
        chrome: h.reads.chrome === "nothing" ? "none" : h.reads.chrome,
        exporting: h.reads.sheet,
      },
      view: h.reads.issues,
      on,
      mounts: { layer: layerWatch },
    }),
});
