// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: asking the runtime to run the write is the experiment.
/**
 * The frame's side effects, as Commands: pure data the update returns, run after
 * the transition is applied. Both write through `infrastructure.ts`, which owns
 * the only direct document contact in the ported subtree, so no view grows one.
 *
 * The four writes are the page's own functions, run where the environment
 * lives: the root's axes and their stored presets, the display's flag, the two
 * theme slots, and the head's sheet links. The two choices answer with a message
 * because the update paints what the function computed; the rest are silent,
 * and what a reader sees after a toggle is the next render.
 */
import { Effect, Schema } from "effect";
import { Command, Component } from "effect/ui";

import { optionsForMode, withTheme, type Display } from "../display.ts";
import { setPageTheme } from "../page-theme.ts";
import { sheetLinks } from "../session.ts";
import {
  focusRailRow,
  focusSelector,
  placeLayer,
  railElement,
  scrollToHeading,
  writeAxes,
  writeLineNumbers,
  writeThemeSheets,
} from "./infrastructure.ts";
import { FrameMessage } from "./messages.ts";
import { SlotsSchema, ViewSchema } from "./model.ts";

/** The root's four axes and their two stored presets, in one write. */
export const WriteAxes = Command.make("WriteAxes", { args: { view: ViewSchema } }, ({ view }) =>
  Effect.sync(() =>
    writeAxes(view, { storage: window.sessionStorage, root: document.documentElement }),
  ).pipe(Effect.as(Component.noop)),
);

/** The display's one stored flag. */
export const WriteLineNumbers = Command.make(
  "WriteLineNumbers",
  { args: { on: Schema.Boolean } },
  ({ on }) =>
    Effect.sync(() => writeLineNumbers(on, window.sessionStorage)).pipe(Effect.as(Component.noop)),
);

/** Back to the trigger a dismissed or chosen layer owes its focus. */
export const FocusTrigger = Command.make(
  "FocusTrigger",
  { args: { selector: Schema.String } },
  ({ selector }) =>
    Effect.sync(() => focusSelector(document, selector)).pipe(Effect.as(Component.noop)),
);

/**
 * Open must place the list: the trigger's own rect, measured where the document
 * lives, answered as the placement the view draws. A trigger that is not in the
 * page answers nothing.
 */
export const PlaceMenu = Command.make(
  "PlaceMenu",
  { args: { trigger: Schema.String } },
  ({ trigger }) =>
    Effect.sync(() => placeLayer(document, trigger)).pipe(
      Effect.map((placement) =>
        placement === null ? Component.noop : FrameMessage.MenuPlaced(placement),
      ),
    ),
);

/** The page's own slot write: a stored choice and its stamp, or the same slots. */
export const ChoosePageTheme = Command.make(
  "ChoosePageTheme",
  {
    args: {
      slots: SlotsSchema,
      mode: Schema.Literals(["light", "dark"]),
      name: Schema.String,
      configured: Schema.NullOr(Schema.String),
    },
  },
  ({ slots, mode, name, configured }) =>
    Effect.sync(() =>
      setPageTheme(slots, mode, name, { storage: window.sessionStorage, configured }),
    ).pipe(Effect.map((next) => FrameMessage.PageThemeSet({ slots: next }))),
);

/** The display from the model's two ids, or null if a stored id is not offered. */
const displayOf = (ids: { readonly light: string; readonly dark: string }): Display | null => {
  const light = optionsForMode("light").find((option) => option.id === ids.light);
  const dark = optionsForMode("dark").find((option) => option.id === ids.dark);
  return light === undefined || dark === undefined ? null : { light, dark, lineNumbers: false };
};

/** The display's own write: one code slot, its pick and its stamp, or the same ids. */
export const ChooseCodeTheme = Command.make(
  "ChooseCodeTheme",
  {
    args: {
      ids: SlotsSchema,
      mode: Schema.Literals(["light", "dark"]),
      id: Schema.String,
      configured: Schema.NullOr(Schema.String),
    },
  },
  ({ ids, mode, id, configured }) =>
    Effect.sync(() => {
      const display = displayOf(ids);
      if (display === null) return ids;
      const next = withTheme(display, mode, id, {
        storage: window.sessionStorage,
        configured,
      });
      return { light: next.light.id, dark: next.dark.id };
    }).pipe(Effect.map((next) => FrameMessage.CodeThemeSet(next))),
);

/** The head's two code sheets follow the display, in today's slot order. */
export const WriteSheets = Command.make(
  "WriteSheets",
  { args: { ids: SlotsSchema, session: Schema.Any } },
  ({ ids, session }) =>
    Effect.sync(() => {
      const display = displayOf(ids);
      if (display !== null) writeThemeSheets(document, sheetLinks(display, session));
    }).pipe(Effect.as(Component.noop)),
);

/**
 * The rail's roving tab stop moved: focus that row, as today's rail focuses it
 * from its own key handler. The Model decided the index; this command only
 * performs the move.
 */
export const FocusRailRow = Command.make(
  "FocusRailRow",
  { args: { index: Schema.Finite } },
  ({ index }) =>
    Effect.sync(() => {
      const rail = railElement(document);
      if (rail !== null) focusRailRow(rail, index);
    }).pipe(Effect.as(Component.noop)),
);

/** A row was activated: today's heading scroll, with the session's preference. */
export const ScrollHeading = Command.make(
  "ScrollHeading",
  { args: { id: Schema.String, smooth: Schema.Boolean } },
  ({ id, smooth }) =>
    Effect.sync(() => scrollToHeading(id, smooth)).pipe(Effect.as(Component.noop)),
);
