// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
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
import { Array as Arr, Effect, Option, Schema } from "effect";
import { Command, Component } from "effect/ui";

import { EXPORT_FORMATS, SessionSchema } from "@mdv/core/protocol";

import { optionsForMode, type Display } from "./display.ts";
import { sheetLinks } from "./session.ts";
import {
  codeThemeChosen,
  focusRailRowHere,
  focusSelectorHere,
  pageThemeChosen,
  placeLayerHere,
  scrollHeadingHere,
  writeAxesHere,
  writeLineNumbersHere,
  chromeChosenHere,
  afterFrame,
  modeChosenHere,
  placeCursorHere,
  restoreAnchorHere,
  writeSheetsHere,
} from "./infrastructure.ts";
import { settleDiagrams } from "./diagram-watch.ts";
import { SlotsSchema, ViewSchema } from "./model.ts";
import { SettleSchema } from "./atoms.ts";
import { ExportRun, Transport } from "./transport.ts";

/**
 * The reading surface's settlements, as one Command: a patch corrects the anchor
 * after the paint, a cursor is placed once, and the covered diagrams draw. The
 * ingest edge computed the facts; this is where they are performed.
 */
export const SettleReading = Command.make(
  "SettleReading",
  { args: SettleSchema.fields },
  ({ anchor, cursor, diagrams }) =>
    Effect.gen(function* () {
      // The blocks land in the flush after this one, so the measurement waits
      // for the frame that paints them.
      if (anchor) yield* afterFrame(restoreAnchorHere);
      if (cursor !== null) placeCursorHere(cursor);
      // The draw is the command's wait, never the fold's: the region is read
      // after the paint barrier, and a held chunk leaves a silent skeleton.
      if (diagrams.length > 0) yield* Effect.promise(() => settleDiagrams(diagrams));
    }).pipe(Effect.as(Component.noop)),
);

/** The root's four axes and their two stored presets, in one write. */
export const WriteAxes = Command.make("WriteAxes", { args: { view: ViewSchema } }, ({ view }) =>
  Effect.sync(() => writeAxesHere(view)).pipe(Effect.as(Component.noop)),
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
 * page answers nothing. The caller names the message its region owns, so the
 * command carries no page-wide union.
 */
export const placeMenu = <Msg>(
  placed: (placement: {
    readonly top: number;
    readonly left: number;
    readonly width: number;
  }) => Msg,
) =>
  Command.make("PlaceMenu", { args: { trigger: Schema.String } }, ({ trigger }) =>
    Effect.sync(() => placeLayerHere(trigger)).pipe(
      Effect.map((placement) => (placement === null ? Component.noop : placed(placement))),
    ),
  );

/** The page's own slot write: a stored choice and its stamp, or the same slots. */
export const choosePageTheme = <Msg>(
  chosen: (slots: { readonly light: string; readonly dark: string }) => Msg,
) =>
  Command.make(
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
      Effect.sync(() => pageThemeChosen(slots, mode, name, configured)).pipe(Effect.map(chosen)),
  );

/** The display from the model's two ids, or null if a stored id is not offered. */
const displayOf = (ids: { readonly light: string; readonly dark: string }): Display | null => {
  const light = Option.getOrUndefined(
    Arr.findFirst(optionsForMode("light"), (option) => option.id === ids.light),
  );
  const dark = Option.getOrUndefined(
    Arr.findFirst(optionsForMode("dark"), (option) => option.id === ids.dark),
  );
  return light === undefined || dark === undefined ? null : { light, dark, lineNumbers: false };
};

/** The display's own write: one code slot, its pick and its stamp, or the same ids. */
export const chooseCodeTheme = <Msg>(
  chosen: (ids: { readonly light: string; readonly dark: string }) => Msg,
) =>
  Command.make(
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
      }).pipe(Effect.map(chosen)),
  );

/** The head's two code sheets follow the display, in today's slot order. */
export const WriteSheets = Command.make(
  "WriteSheets",
  { args: { ids: SlotsSchema, session: Schema.NullOr(SessionSchema) } },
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
 * Done: the page's one export request. The transport resolves from this
 * Command's service layer, so no view and no atom names a socket. The run lasts
 * as long as the export stream: a second request interrupts the first, and
 * Cancel interrupts the run, which cancels the request on the server.
 */
export class StartExport extends Command.Service<StartExport>()("mdv/StartExport", {
  args: { format: Schema.Literals(EXPORT_FORMATS), code: SlotsSchema },
  mode: "switch",
}) {}

/**
 * The export layer, at module scope so a module that imports the Command alone
 * does not ship the layer.
 */
export const StartExportLayer = StartExport.toLayer(
  Effect.gen(function* () {
    const run = yield* ExportRun;
    return ({
      format,
      code,
    }: {
      readonly format: (typeof EXPORT_FORMATS)[number];
      readonly code: { readonly light: string; readonly dark: string };
    }) => run.start({ format, codeThemeLight: code.light, codeThemeDark: code.dark });
  }),
);

/** Cancel: the request in flight is interrupted, and the server answers it. */
export const CancelExport = Command.interrupt(StartExport);

/**
 * One content action that leaves the page: the only caller of the transport's
 * `followLink` member. The page dispatches it as a message, so no view sends.
 */
export class FollowLink extends Command.Service<FollowLink>()("mdv/FollowLink", {
  args: { href: Schema.String },
}) {}

/** The follow-link layer, at module scope for the same reason as `StartExportLayer`. */
export const FollowLinkLayer = FollowLink.toLayer(
  Effect.gen(function* () {
    const transport = yield* Transport;
    return ({ href }: { readonly href: string }) =>
      transport.followLink({ href }).pipe(Effect.ignore, Effect.as(Component.noop));
  }),
);
