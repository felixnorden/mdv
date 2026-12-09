// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: asking the runtime to run the write is the experiment.
/**
 * The frame's side effects, as Commands: pure data the update returns, run after
 * the transition is applied. Every one of them calls a `…Here` wrapper in
 * `infrastructure.ts`, which binds the page's storage and root itself, so this
 * module names no global and the document contact stays countable in one file.
 *
 * The four writes are the page's own functions, run where the environment
 * lives: the root's axes and their stored presets, the display's flag, the two
 * theme slots, and the head's sheet links. The two choices answer with a message
 * because the update paints what the function computed; the rest are silent,
 * and what a reader sees after a toggle is the next render.
 */
import { Effect, Schema } from "effect";
import { Command, Component } from "effect/ui";

import { EXPORT_FORMATS } from "@mdv/core/protocol";

import { optionsForMode, type Display } from "../display.ts";
import { sheetLinks } from "../session.ts";
import {
  cancelExportHere,
  codeThemeChosen,
  focusRailRowHere,
  focusSelectorHere,
  pageThemeChosen,
  placeLayerHere,
  scrollHeadingHere,
  startExportHere,
  writeAxesHere,
  writeLineNumbersHere,
  chromeChosenHere,
  afterFrame,
  modeChosenHere,
  placeCursorHere,
  restoreAnchorHere,
  writeSheetsHere,
} from "./infrastructure.ts";
import { FrameMessage } from "./messages.ts";
import { settleDiagrams } from "./diagram-watch.ts";
import { DiagramRegionSchema, SlotsSchema, ViewSchema } from "./model.ts";

/** The root's four axes and their two stored presets, in one write. */
export const WriteAxes = Command.make("WriteAxes", { args: { view: ViewSchema } }, ({ view }) =>
  Effect.sync(() => writeAxesHere(view)).pipe(Effect.as(Component.noop)),
);

/**
 * A frame settled: the four root axes move, the head's two code sheets follow
 * the same answer, and — when the frame cleared the last issue — the stored card
 * closes and focus falls to the reading surface, because the trigger that owned
 * it is gone. Today's page does all three in one pass over the new state.
 */
export const SettleFrame = Command.make(
  "SettleFrame",
  {
    args: {
      view: ViewSchema,
      ids: SlotsSchema,
      session: Schema.Any,
      chrome: Schema.NullOr(Schema.Literals(["none", "settings", "issues"])),
      focus: Schema.NullOr(Schema.String),
      /** A patch: the visible text is corrected where it moved. */
      anchor: Schema.Boolean,
      /** A cursor: one placement, decided by the page's own rule. */
      cursor: Schema.NullOr(
        Schema.Struct({
          blockId: Schema.String,
          fraction: Schema.Finite,
          seq: Schema.Finite,
          appliedSeq: Schema.Finite,
          mode: Schema.Literals(["middle", "top", "relative"]),
          smooth: Schema.Boolean,
        }),
      ),
      /**
       * The covered diagram regions: a frame whose blocks changed asks for the
       * pending ones to be drawn. The watch skips a hash it already drew, so a
       * patch to a paragraph costs no import and replaces no drawing.
       */
      diagrams: Schema.Array(DiagramRegionSchema),
    },
  },
  ({ view, ids, session, chrome, focus, anchor, cursor, diagrams }) =>
    Effect.gen(function* () {
      writeAxesHere(view);
      const display = displayOf(ids);
      if (display !== null) writeSheetsHere(sheetLinks(display, session));
      if (chrome !== null) chromeChosenHere(chrome);
      if (focus !== null) focusSelectorHere(focus);
      // The blocks land in the flush after this one, so the measurement waits
      // for the frame that paints them.
      if (anchor) yield* Effect.promise(() => afterFrame(restoreAnchorHere));
      if (cursor !== null) placeCursorHere(cursor);
      // The draw is the command's wait, never the fold's: the region is read
      // after the paint barrier, and a held chunk leaves a silent skeleton.
      if (diagrams.length > 0) yield* Effect.promise(() => settleDiagrams(diagrams));
    }).pipe(Effect.as(Component.noop)),
);

/**
 * The reader's mode toggle: the choice and its stamp are stored, and the root's
 * axes follow in the same write, as today's page does in one handler.
 */
export const WriteMode = Command.make(
  "WriteMode",
  {
    args: {
      view: ViewSchema,
      mode: Schema.Literals(["light", "dark"]),
      configured: Schema.NullOr(Schema.String),
    },
  },
  ({ view, mode, configured }) =>
    Effect.sync(() => {
      modeChosenHere(mode, configured);
      writeAxesHere(view);
    }).pipe(Effect.as(Component.noop)),
);

/**
 * The card a reader left open, stored under today's key so a reload reopens it.
 * The Model's `none` is the page's `nothing`; the two cards keep their names.
 */
export const WriteChrome = Command.make(
  "WriteChrome",
  { args: { chrome: Schema.Literals(["none", "settings", "issues"]) } },
  ({ chrome }) => Effect.sync(() => chromeChosenHere(chrome)).pipe(Effect.as(Component.noop)),
);

/**
 * A card closed: the stored slot follows it, and focus returns to the trigger
 * that owns it when the event asked. One act, as today's page performs it.
 */
export const ChromeSettled = Command.make(
  "ChromeSettled",
  {
    args: {
      chrome: Schema.Literals(["none", "settings", "issues"]),
      selector: Schema.NullOr(Schema.String),
    },
  },
  ({ chrome, selector }) =>
    Effect.sync(() => {
      chromeChosenHere(chrome);
      if (selector !== null) focusSelectorHere(selector);
    }).pipe(Effect.as(Component.noop)),
);

/** The display's one stored flag. */
export const WriteLineNumbers = Command.make(
  "WriteLineNumbers",
  { args: { on: Schema.Boolean } },
  ({ on }) => Effect.sync(() => writeLineNumbersHere(on)).pipe(Effect.as(Component.noop)),
);

/** Back to the trigger a dismissed or chosen layer owes its focus. */
export const FocusTrigger = Command.make(
  "FocusTrigger",
  { args: { selector: Schema.String } },
  ({ selector }) => Effect.sync(() => focusSelectorHere(selector)).pipe(Effect.as(Component.noop)),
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
    Effect.sync(() => placeLayerHere(trigger)).pipe(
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
    Effect.sync(() => pageThemeChosen(slots, mode, name, configured)).pipe(
      Effect.map((next) => FrameMessage.PageThemeSet({ slots: next })),
    ),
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
      const next = codeThemeChosen(display, mode, id, configured);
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
      if (display !== null) writeSheetsHere(sheetLinks(display, session));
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
  ({ index }) => Effect.sync(() => focusRailRowHere(index)).pipe(Effect.as(Component.noop)),
);

/** A row was activated: today's heading scroll, with the session's preference. */
export const ScrollHeading = Command.make(
  "ScrollHeading",
  { args: { id: Schema.String, smooth: Schema.Boolean } },
  ({ id, smooth }) =>
    Effect.sync(() => scrollHeadingHere(id, smooth)).pipe(Effect.as(Component.noop)),
);

/**
 * Done: the page's one export request, with the two code slots it shows, sent
 * where the socket lives. The Model already records the request, so a second
 * press before the result is refused by the reducer instead of racing it.
 */
export const StartExport = Command.make(
  "StartExport",
  { args: { format: Schema.Literals(EXPORT_FORMATS), code: SlotsSchema } },
  ({ format, code }) =>
    Effect.sync(() => startExportHere(format, code)).pipe(Effect.as(Component.noop)),
);

/** Cancel: the request in flight is cancelled, and the server's frame answers it. */
export const CancelExport = Command.make("CancelExport", { args: {} }, () =>
  Effect.sync(cancelExportHere).pipe(Effect.as(Component.noop)),
);
