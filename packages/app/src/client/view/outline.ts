// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui/html is @stability unstable API: this module paints the outline rail.
/**
 * The outline rail: one row per derived heading, expanded at rest in the
 * leading gutter. It is today's `TableOfContents` markup, attribute for
 * attribute, including the eyebrow's glyph and the two hidden spans inside each
 * link.
 *
 * The rail is one tab stop, not one per heading. The row the tab stop sits on is
 * `focusedId ?? activeId ?? entries[0].id`, and the mount owns the arrows that
 * move it; this view only paints the identity the Model holds. Fewer than two
 * rows is not an outline, so it paints nothing.
 */
import { Array as Arr } from "effect";
import type { Html } from "effect/ui/html";

import type { OutlineEntry } from "../outline-derive.ts";
import type { RailEvent } from "./events.ts";
import { glyph } from "./icons.ts";
import type { RailWatchMount } from "./layers.ts";

export type RailInput<Msg> = {
  readonly entries: readonly OutlineEntry[];
  /** The section at the reading line; `aria-current="location"` marks it. */
  readonly activeId: string | null;
  /** The row the roving tab stop sits on while the rail holds focus. */
  readonly focusedId: string | null;
  readonly on: (event: RailEvent) => Msg;
  /** The rail's own mount, made for the region's messages. */
  readonly railWatch: RailWatchMount<Msg>;
};

export const railView = <Msg>(h: Html.H<Msg>, input: RailInput<Msg>) => {
  // The shell paints the rail only with two rows or more; fewer is no outline.
  // Today's tab stop: the focused row, else the reading line, else the first
  // row; an empty outline never reaches this view.
  const tabStop = input.focusedId ?? input.activeId ?? input.entries[0]?.id ?? null;

  return h.nav
    .attr("class", "mdv-toc")
    .attr("aria-label", "On this page")
    .onMount(input.railWatch({ entries: input.entries }))
    .children(
      h.span
        .attr("class", "mdv-toc__eyebrow")
        .attr("aria-hidden", "true")
        .children(
          glyph(h, "list"),
          h.span.attr("class", "mdv-toc__title").children("On this page"),
        ),
      h.ol.attr("class", "mdv-toc__list").children(
        ...Arr.map(input.entries, (entry) =>
          h.li.children(
            h.a
              .attr("class", "mdv-toc__link")
              .attrs({
                href: `#${entry.id}`,
                "aria-label": entry.text,
                ...(entry.id === input.activeId ? { "aria-current": "location" } : {}),
                "data-level": String(entry.level),
                tabindex: entry.id === tabStop ? "0" : "-1",
              })
              .children(
                h.span.attr("class", "mdv-toc__tick").attr("aria-hidden", "true"),
                h.span
                  .attr("class", "mdv-toc__label")
                  .attr("aria-hidden", "true")
                  .children(entry.text),
              ),
          ),
        ),
      ),
    );
};
