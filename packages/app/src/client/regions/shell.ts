// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: the shell composes the regions.
/**
 * The shell region: the page's outer element and the order of the six regions
 * that sit in it. It owns the states a reader sees on the page — the panel
 * slot, the sheet's hold, the rail's gutter — and nothing else: each region
 * paints its own facts from the atom graph.
 *
 * The scrim is the shell's own node, not a wrapper: it exists only while the
 * sheet is open, and its dismissal is the sheet's one rule. The rail is a child
 * only with two rows or more, because fewer is no outline.
 */
import type { View } from "effect/ui";
import { Head } from "effect/ui";
import type { AtomRegistry } from "effect/reactivity";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { FollowLink, StartExport, WriteAxes, WriteSheets } from "../commands.ts";
import { scrimView } from "../view/export.ts";
import { shellView } from "../view/page.ts";
import { dismissExport, ExportSheet } from "./export-sheet.ts";
import { IssuesCard } from "./issues-card.ts";
import { Rail } from "./rail.ts";
import { ReadingSurface } from "./reading-surface.ts";
import { SettingsPanel } from "./settings-panel.ts";
import { Toolbar } from "./toolbar.ts";
import {
  AppearanceKey,
  ChromeKey,
  CodeKey,
  IdentityKey,
  ExportJobKey,
  ExportSheetKey,
  OutlineKey,
  SessionKey,
  SlotsKey,
  ViewKey,
} from "../shared-keys.ts";

/** The page's own messages: the scrim, and the answers the head must follow. */
export const ShellMessage = UiSchema.TaggedEnum({
  ScrimDismissed: {},
  SessionArrived: {},
  CodeArrived: {},
  // The tab's name follows the identity the toolbar paints.
  IdentityArrived: { title: Schema.String },
  // A content action leaves the page; the Shell is the page's dispatcher.
  LinkRequested: { href: Schema.String },
});

export type ShellMessage = typeof ShellMessage.Type;

/** The scrim's only event, as the shell's message. */
const onScrim = (): ShellMessage => ShellMessage.ScrimDismissed();

/** The page's one mount root, named for the log and for a test. */
export const Shell = Html.component({
  name: "PreviewShell",
  props: Schema.Struct({}),
  // The tab's name is the shell's only Model: `head` is a pure function of it.
  model: Schema.Struct({ title: Schema.String }),
  message: ShellMessage,
  reads: {
    chrome: ChromeKey,
    sheet: ExportSheetKey,
    outline: OutlineKey,
    view: ViewKey,
    // The session's resolved axes, written by the ingest edge in the batch.
    appearance: AppearanceKey,
    // A session names the configured sheets and the page's own axes, so the
    // head follows the frame; the shell is the page's owner, not a region.
    session: {
      provider: SessionKey,
      onChange: () => ShellMessage.SessionArrived(),
    },
    code: {
      provider: CodeKey,
      onChange: () => ShellMessage.CodeArrived(),
    },
    job: ExportJobKey,
    identity: {
      provider: IdentityKey,
      onChange: (value: { readonly title: string }) =>
        ShellMessage.IdentityArrived({ title: value.title }),
    },
  },
}).make({
  init: () => ({ title: "Preview" }),
  update: {
    IdentityArrived: ($, { title }) => $.set({ ...$.model, title }),
    LinkRequested: ($, { href }) => $.set($.model).run(FollowLink.make({ href })),
    // A session re-resolves the four axes through the environment: the ingest
    // edge wrote that answer, and the page paints it in one pass, as today's
    // page does on every frame that names them.
    SessionArrived: ($) => {
      const appearance = $.reads.appearance;
      if (appearance === null) return $.set($.model);
      const view = {
        ...$.reads.view,
        colorMode: appearance.colorMode,
        pageTheme: appearance.pageTheme,
      };
      return $.set($.model).run(
        SlotsKey.set(appearance.slots),
        CodeKey.set(appearance.code),
        ViewKey.set(view),
        WriteAxes.make({ view }),
        WriteSheets.make({ ids: appearance.code, session: $.reads.session }),
      );
    },
    CodeArrived: ($) =>
      $.set($.model).run(WriteSheets.make({ ids: $.reads.code, session: $.reads.session })),
    // The scrim's press is the sheet's own dismissal rule, run by the page: the
    // job's `cancelling` flag is the request, and the sheet interrupts its run.
    ScrimDismissed: ($) => {
      const next = dismissExport($.reads.job);
      return $.set($.model).run(
        ExportJobKey.set(next.job),
        ...(next.close ? [ExportSheetKey.set(false)] : []),
      );
    },
  },
  // The tab names the document: the identity's title, held in the Model so the
  // head stays a pure function of it.
  head: ({ model }) => [Head.title(model.title)],
  view: (h) =>
    shellView(h, {
      chrome: h.reads.chrome,
      sheet: h.reads.sheet,
      outline: h.reads.outline.length >= 2,
      session: h.reads.session,
      children: [
        Toolbar(h, {}),
        SettingsPanel(h, {}),
        IssuesCard(h, {}),
        h.reads.outline.length >= 2 ? Rail(h, {}) : null,
        ReadingSurface(h, {}),
        scrimView(h, { open: h.reads.sheet, on: onScrim }),
        ExportSheet(h, {}),
      ] satisfies readonly (View.Content<
        ShellMessage,
        AtomRegistry.AtomRegistry | StartExport | FollowLink
      > | null)[],
    }),
});
