// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: the rail region reads the atom graph.
/**
 * The outline rail region: one row per derived heading, one tab stop, and the
 * four keys that move it. The rows come from the shared outline atom, so a
 * paragraph patch does not repaint the rail; a heading that moves does.
 *
 * The region keeps no model: the roving identity lives in `railAtom`, and the
 * section at the reading line is measured by the rail's own mount.
 */
import { Array as Arr, Match, Option, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Model } from "../model.ts";
import { FocusRailRow, ScrollHeading } from "../commands.ts";
import { railView } from "../view/outline.ts";
import type { RailEvent } from "../view/events.ts";
import { railWatchFor } from "../view/layers.ts";
import { OutlineKey, RailKey, SessionKey } from "../shared-keys.ts";

export const RailMessage = UiSchema.TaggedEnum({
  RailKeyPressed: { key: Schema.String },
  RailFocused: { id: Schema.NullOr(Schema.String) },
  RailActive: { id: Schema.NullOr(Schema.String) },
  RailNavigated: { id: Schema.String },
});

export type RailMessage = typeof RailMessage.Type;

/** The view's events as this region's messages: one tag each. */
const on = (event: RailEvent): RailMessage =>
  Match.value(event).pipe(
    Match.tag("RailKeyPressed", (current) => RailMessage.RailKeyPressed({ key: current.key })),
    Match.tag("RailFocused", (current) => RailMessage.RailFocused({ id: current.id })),
    Match.tag("RailActive", (current) => RailMessage.RailActive({ id: current.id })),
    Match.tag("RailNavigated", (current) => RailMessage.RailNavigated({ id: current.id })),
    Match.exhaustive,
  );

const railWatch = railWatchFor(on);

/** The row a key moves to, with today's arithmetic: clamp at both ends. */
const movedTo = (
  entries: readonly { readonly id: string }[],
  focused: string | null,
  key: string,
): string | null => {
  if (entries.length === 0) return null;
  const last = entries.length - 1;
  const from = Math.max(
    0,
    Option.getOrElse(
      Arr.findFirstIndex(entries, (entry) => entry.id === focused),
      () => -1,
    ),
  );
  const to =
    key === "ArrowDown"
      ? Math.min(from + 1, last)
      : key === "ArrowUp"
        ? Math.max(from - 1, 0)
        : key === "Home"
          ? 0
          : key === "End"
            ? last
            : null;
  return to === null ? null : (entries[to]?.id ?? null);
};

export const Rail = Html.component({
  name: "PreviewRail",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: RailMessage,
  reads: { outline: OutlineKey, rail: RailKey, session: SessionKey },
}).make({
  init: () => null,
  update: {
    // Any other key changes nothing: the focus move is the whole act.
    RailKeyPressed: ($, { key }) => {
      const id = movedTo($.reads.outline, $.reads.rail.focused, key);
      if (id === null) return $;
      const index = Option.getOrElse(
        Arr.findFirstIndex($.reads.outline, (entry) => entry.id === id),
        () => -1,
      );
      return $.set($.model).run(
        RailKey.set({ ...$.reads.rail, focused: id }),
        FocusRailRow.make({ index }),
      );
    },
    // A row's own focus (from Tab or the command above) lands here; the same id
    // returns the same value, so the command's own focus is not a second write.
    RailFocused: ($, { id }) => $.set($.model).run(RailKey.set({ ...$.reads.rail, focused: id })),
    // The section at the reading line, measured where the document lives.
    RailActive: ($, { id }) => $.set($.model).run(RailKey.set({ ...$.reads.rail, active: id })),
    // A row's activation is the heading scroll, with the session's preference.
    RailNavigated: ($, { id }) =>
      $.set($.model).run(ScrollHeading.make({ id, smooth: $.reads.session?.smoothScroll ?? true })),
  },
  view: (h) =>
    railView(h, {
      entries: h.reads.outline,
      activeId: h.reads.rail.active,
      focusedId: h.reads.rail.focused,
      on,
      railWatch,
    }),
});

export type RailState = Model["rail"];
