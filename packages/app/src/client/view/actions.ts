// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui* is @stability unstable API: the ported copy affordances are the experiment.
/**
 * The affordances that sit beside a payload: one copy cluster per code, table or
 * diagram block, and the heading's copy-link control. Both are icon buttons in
 * today's secondary recipe, and both carry three glyphs — copy, check, alert —
 * because the flash swaps the glyph rather than the button.
 *
 * The button carries no message: the press is a payload read from the DOM, and
 * the page's own handler answers it. A view that copied anything would need the
 * clipboard, which is the one thing a view must not touch.
 */
import type { Html } from "effect/ui/html";

import type { View } from "effect/ui";
import { glyph } from "./icons.ts";

/** The secondary recipe the cluster's buttons carry, as today's chrome writes it. */
export const SECONDARY_ICON_BUTTON = "mdv-button mdv-button--secondary mdv-button--icon";

/** The three glyphs one chip holds: the state's class names pick one. */
const chipGlyphs = <Msg>(h: Html.H<Msg>): readonly View.Content<Msg>[] => [
  glyph(h, "copy", { "data-mdv-icon": "copy" }),
  glyph(h, "check", { "data-mdv-icon": "check" }),
  glyph(h, "alert", { "data-mdv-icon": "alert" }),
];

export type ActionKind = "code" | "table" | "diagram";

const attributeOf = (kind: ActionKind): string =>
  kind === "code"
    ? "data-mdv-copy-code"
    : kind === "table"
      ? "data-mdv-copy-table"
      : "data-mdv-copy-diagram";

/** Today's names, including the diagram's syntax in its own label. */
const labelOf = (kind: ActionKind, syntax?: string): string =>
  kind === "code"
    ? "Copy code"
    : kind === "table"
      ? "Copy table"
      : `Copy ${syntax ?? "diagram"} fence source`;

/**
 * One cluster, after the payload it copies. The overlay owns no document space,
 * and the block wrapper is its positioning context.
 */
export const actionCluster = <Msg>(
  h: Html.H<Msg>,
  kind: ActionKind,
  syntax?: string,
): View.Content<Msg> => {
  const label = labelOf(kind, syntax);
  return h.div.attr("data-mdv-actions", "true").children(
    h.button
      .attr("type", "button")
      .attr("class", SECONDARY_ICON_BUTTON)
      .attr("aria-label", label)
      .attr("title", label)
      .attr(attributeOf(kind), "true")
      .children(...chipGlyphs(h)),
  );
};

/**
 * The heading's copy-link control: a sibling of the heading, not a child, so the
 * heading's own bytes and id are untouched and the anchor still resolves.
 */
export const copyLinkControl = <Msg>(
  h: Html.H<Msg>,
  id: string,
  text: string,
): View.Content<Msg> => {
  const label = `Copy link to ${text}`;
  return h.button
    .attr("type", "button")
    .attr("class", SECONDARY_ICON_BUTTON)
    .attr("aria-label", label)
    .attr("title", label)
    .attr("data-mdv-copy-link", id)
    .children(...chipGlyphs(h));
};

/** Exported for the test that compares a chip against React's own markup. */
export const chipContent = chipGlyphs;
