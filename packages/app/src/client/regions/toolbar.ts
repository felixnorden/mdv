// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: the toolbar reads the atom graph.
/**
 * The toolbar region: the bar's own controls, its heading and the page's one
 * polite region. It reads the identity, the issue count and the chrome slot it
 * reflects, and it writes the one card a press toggles through `ChromeKey`.
 *
 * The settings trigger and the issues trigger are the only writers of
 * `chromeAtom`; both name `toggledChrome`, so the card rule lives in one place.
 */
import { Match, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { toggledChrome } from "../atoms.ts";
import type { ChromeState } from "../inspector-state.ts";
import { WriteChrome, WriteLineNumbers, WriteMode } from "../commands.ts";
import {
  AnnouncementKey,
  ChromeKey,
  ExportIntentKey,
  ExportJobKey,
  ExportSheetKey,
  IdentityKey,
  IssuesKey,
  LineNumbersKey,
  SessionKey,
  SlotsKey,
  ViewKey,
} from "../shared-keys.ts";
import { ViewEventSchema, type ToolbarEvent } from "../view/events.ts";
import { toolbarView } from "../view/toolbar.ts";

export const ToolbarMessage = UiSchema.TaggedEnum({
  InspectorToggled: {},
  IssuesToggled: {},
  ModeToggled: {},
  LineNumbersToggled: {},
  ExportOpened: {},
});

export type ToolbarMessage = typeof ToolbarMessage.Type;

/** The stored slot's spelling: the page's `nothing` is today's `none`. */
const storedChrome = (chrome: ChromeState): "none" | "settings" | "issues" =>
  chrome === "nothing" ? "none" : chrome;

/** The page's four axes, as the atoms hold them. */
type TabView = {
  readonly pageTheme: string;
  readonly colorMode: "light" | "dark";
  readonly width: "narrow" | "normal" | "wide";
  readonly scale: "small" | "normal" | "large";
};

/** The view's events as this region's messages: one tag each, no other event. */
const on = (event: ToolbarEvent): ToolbarMessage =>
  Match.value(event).pipe(
    Match.tag("InspectorToggled", () => ToolbarMessage.InspectorToggled()),
    Match.tag("IssuesToggled", () => ToolbarMessage.IssuesToggled()),
    Match.tag("ModeToggled", () => ToolbarMessage.ModeToggled()),
    Match.tag("LineNumbersToggled", () => ToolbarMessage.LineNumbersToggled()),
    Match.tag("ExportOpened", () => ToolbarMessage.ExportOpened()),
    Match.exhaustive,
  );

export const Toolbar = Html.component({
  name: "PreviewToolbar",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: ToolbarMessage,
  reads: {
    identity: IdentityKey,
    issues: IssuesKey,
    chrome: ChromeKey,
    view: ViewKey,
    slots: SlotsKey,
    lineNumbers: LineNumbersKey,
    sheet: ExportSheetKey,
    session: SessionKey,
    intent: ExportIntentKey,
    job: ExportJobKey,
    announcement: AnnouncementKey,
  },
}).make({
  init: () => null,
  update: {
    // A press opens the card it owns, or closes the one already open; the
    // stored slot follows in the same act, as today's page writes it.
    InspectorToggled: ($) => {
      const chrome = toggledChrome($.reads.chrome, "settings");
      return $.set($.model).run(
        ChromeKey.set(chrome),
        WriteChrome.make({ chrome: storedChrome(chrome) }),
      );
    },
    IssuesToggled: ($) => {
      const chrome = toggledChrome($.reads.chrome, "issues");
      return $.set($.model).run(
        ChromeKey.set(chrome),
        WriteChrome.make({ chrome: storedChrome(chrome) }),
      );
    },
    // The scheme toggle: the painted name is the other slot's, so the slot pair
    // and the axes move together and the choice is stored under its session.
    ModeToggled: ($) => {
      const view: TabView = $.reads.view;
      const colorMode = view.colorMode === "dark" ? "light" : "dark";
      const moved: TabView = { ...view, colorMode, pageTheme: $.reads.slots[colorMode] };
      return $.set($.model).run(
        ViewKey.set(moved),
        WriteMode.make({
          view: moved,
          mode: colorMode,
          configured: $.reads.session?.themeMode ?? "system",
        }),
      );
    },
    // The display's one flag: the atom paints it and the page remembers it.
    LineNumbersToggled: ($) => {
      const enabled = !$.reads.lineNumbers;
      return $.set($.model).run(
        LineNumbersKey.set(enabled),
        WriteLineNumbers.make({ on: enabled }),
      );
    },
    // The sheet opens over the page: the panels yield, the format resets to the
    // session's preference, and no request is in flight.
    ExportOpened: ($) =>
      $.set($.model).run(
        ExportSheetKey.set(true),
        ChromeKey.set("nothing"),
        ExportIntentKey.set($.reads.session?.exportFormat ?? "pdf"),
        ExportJobKey.set({ pending: null, cancelling: false, progress: null, failure: null }),
      ),
  },
  view: (h) =>
    toolbarView(h, {
      model: {
        identity: h.reads.identity,
        view: { colorMode: h.reads.view.colorMode },
        states: {
          chrome: storedChrome(h.reads.chrome),
          lineNumbers: h.reads.lineNumbers,
          exporting: h.reads.sheet,
        },
        export: { canExport: h.reads.session?.canExport === true },
      },
      issues: h.reads.issues.total,
      inactive: h.reads.sheet,
      status: h.reads.announcement,
      on,
    }),
});

export { ViewEventSchema };
