// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: the specimen is the port's review surface.
/**
 * The design-system page as a mounted Effect UI tree. It has no document and no
 * socket: `?specimen` is a review surface, not a second app. Its Model is the
 * three lists, the values they show and the rail's tab stop, so the page can do
 * what today's page does with them — open a list where its trigger is, choose a
 * row, and scroll to a section — and nothing else.
 *
 * The mount is the page's, like `mountFrame`'s: the caller's Scope keeps it
 * alive, and the browser host builds the only layer it needs from the
 * container's own document.
 */
import { Array as Arr, Match, Option, Schema, type Effect, type Scope } from "effect";
import { Head, Renderer } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";

import { FocusRailRow, FocusTrigger, ScrollHeading, placeMenu } from "./commands.ts";
import { ViewEventSchema, type ViewEvent } from "./view/events.ts";

/** The specimen page answers the views' own events: its union is theirs. */
const FrameMessage = ViewEventSchema;
type FrameMessage = ViewEvent;
import {
  SPECIMEN_OUTLINE,
  SpecimenModelSchema,
  initialSpecimen,
  specimenTriggerOf,
  specimenView,
  type SpecimenModel,
} from "./view/specimen.ts";

/** The document's own name, so a tab reads the surface it shows. */
export const SPECIMEN_TITLE = "mdv design system";

/** The rail's own arithmetic, over the page's outline: the four keys only. */
const railIndexOf = (focused: string | null, key: string): number => {
  const last = SPECIMEN_OUTLINE.length - 1;
  const from = Math.max(
    0,
    Option.getOrElse(
      Arr.findFirstIndex(SPECIMEN_OUTLINE, (entry) => entry.id === focused),
      () => -1,
    ),
  );
  if (key === "ArrowDown") return Math.min(from + 1, last);
  if (key === "ArrowUp") return Math.max(from - 1, 0);
  if (key === "Home") return 0;
  if (key === "End") return last;
  return from;
};

/**
 * One choice lands in the value the list that made it shows. Two lists carry
 * the page-theme slot name, so the slot — not the menu — says which value moved.
 */
const withChosen = (model: SpecimenModel, slot: string, value: string): SpecimenModel => {
  const closed = { ...model, menu: null, slot: null, placement: null };
  if (slot === "specimen-code-theme") return { ...closed, codeTheme: value };
  if (slot === "specimen-chrome-theme") return { ...closed, inspectorTheme: value };
  return { ...closed, pageTheme: value };
};

export const Specimen = Html.component({
  name: "Specimen",
  props: Schema.Struct({}),
  model: SpecimenModelSchema,
  message: FrameMessage,
}).make({
  init: () => initialSpecimen,
  // The page's live controls are the three lists and the rail; every other
  // message is a still frame's press and changes nothing.
  // One branch per event the specimen answers; a still frame's press changes
  // nothing, so the fallback is the model it already had.
  update: ($, message) =>
    Match.value(message).pipe(
      Match.tag("MenuOpened", (current) => {
        const slot = current.slot ?? null;
        if (slot === null) return $;
        return $.set({
          ...$.model,
          menu: current.menu,
          slot,
          active: current.active,
          placement: null,
        }).run(PlaceMenu.make({ trigger: specimenTriggerOf(slot) }));
      }),
      Match.tag("MenuPlaced", (current) =>
        $.set({
          ...$.model,
          placement: { top: current.top, left: current.left, width: current.width },
        }),
      ),
      Match.tag("MenuClosed", (current) => {
        const slot = $.model.slot;
        if ($.model.menu === null || slot === null) return $;
        const closed = $.set({ ...$.model, menu: null, slot: null, placement: null });
        // Escape and a choice give the trigger back its focus, as today's
        // control does; a press outside leaves focus where the browser put it.
        return current.returnFocus
          ? closed.run(FocusTrigger.make({ selector: specimenTriggerOf(slot) }))
          : closed;
      }),
      Match.tag("MenuMoved", (current) =>
        $.model.menu === null ? $ : $.set({ ...$.model, active: current.index }),
      ),
      Match.tag("MenuChosen", (current) => {
        const slot = $.model.slot;
        if ($.model.menu === null || slot === null) return $;
        // A choice lands in the value its own list shows and closes back onto
        // the trigger, as today's control does; the slot names the list.
        return $.set(withChosen($.model, slot, current.value)).run(
          FocusTrigger.make({ selector: specimenTriggerOf(slot) }),
        );
      }),
      Match.tag("RailKeyPressed", (current) => {
        const index = railIndexOf($.model.focused, current.key);
        return $.set({ ...$.model, focused: SPECIMEN_OUTLINE[index]?.id ?? null }).run(
          FocusRailRow.make({ index }),
        );
      }),
      Match.tag("RailFocused", (current) => $.set({ ...$.model, focused: current.id })),
      Match.tag("RailNavigated", (current) =>
        $.set($.model).run(ScrollHeading.make({ id: current.id, smooth: true })),
      ),
      Match.orElse(() => $),
    ),
  head: () => [Head.title(SPECIMEN_TITLE)],
  view: specimenView,
});

/** The mounted specimen, as the entry reads it. */
const PlaceMenu = placeMenu(FrameMessage.MenuPlaced);

export type SpecimenRoot = Renderer.Root<SpecimenModel, FrameMessage, Record<string, never>>;

/** Mounts the specimen for the caller's Scope, exactly as the frame mounts. */
export const mountSpecimen = (
  container: Element,
): Effect.Effect<SpecimenRoot, never, Scope.Scope> =>
  BrowserHost.mountEffect(Specimen, {}, container);
