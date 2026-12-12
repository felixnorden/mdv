// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: the export sheet reads the atom graph.
/**
 * The export sheet region: the one modal sheet, its format pair, the request it
 * sends and the two ways out. The sheet's own open state, format and job are
 * atoms; its own message union is the five intents it answers.
 *
 * The announcement fires once, on the transition into a written export: the
 * outcome atom's equality keeps a repeated written value quiet, and the polite
 * region the toolbar paints carries the sentence.
 */
import { Array as Arr, Match, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { exportedSentence } from "../export-copy.ts";
import { CancelExport, StartExport } from "../commands.ts";
import { sheetView } from "../view/export.ts";
import type { ExportJob } from "../atoms.ts";
import type { SheetEvent } from "../view/events.ts";
import { sheetWatchFor } from "../view/layers.ts";
import {
  AnnouncementKey,
  CodeKey,
  ExportIntentKey,
  ExportJobKey,
  ExportOutcomeKey,
  ExportSheetKey,
  SessionKey,
} from "../shared-keys.ts";

const FORMATS = ["pdf", "html"] as const;

export const SheetMessage = UiSchema.TaggedEnum({
  FormatChosen: { format: Schema.Literals(FORMATS) },
  Confirmed: {},
  Dismissed: {},
  // A cancel press, from this sheet or from the page's scrim: the run is
  // interrupted and the job goes idle, as today's page does on its cancel frame.
  Cancelled: {},
  // A written file: the one announcement, and the sheet closes.
  Written: { fileName: Schema.String },
});

export type SheetMessage = typeof SheetMessage.Type;

/** The view's events as this region's messages: one tag each. */
const on = (event: SheetEvent): SheetMessage =>
  Match.value(event).pipe(
    Match.tag("ExportFormatChosen", (current) =>
      SheetMessage.FormatChosen({ format: current.format }),
    ),
    Match.tag("ExportConfirmed", () => SheetMessage.Confirmed()),
    Match.tag("ExportDismissed", () => SheetMessage.Dismissed()),
    Match.exhaustive,
  );

const sheetWatch = sheetWatchFor(on);

const isFormat = (value: string): value is (typeof FORMATS)[number] =>
  Arr.some(FORMATS, (format) => format === value);

export const ExportSheet = Html.component({
  name: "PreviewExportSheet",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: SheetMessage,
  reads: {
    sheet: ExportSheetKey,
    intent: ExportIntentKey,
    // The request in flight is cancelled by a flag, and this sheet owns the
    // interrupt: the accessor interrupt a run of the instance that issued it.
    job: {
      provider: ExportJobKey,
      onChange: (job: ExportJob) =>
        job.pending !== null && job.cancelling ? SheetMessage.Cancelled() : undefined,
    },
    code: CodeKey,
    session: SessionKey,
    announcement: AnnouncementKey,
    // A written outcome is the one announcement; the same file announces once.
    written: {
      provider: ExportOutcomeKey,
      onChange: (value: { readonly fileName: string } | null) =>
        value === null ? undefined : SheetMessage.Written({ fileName: value.fileName }),
    },
  },
}).make({
  init: () => null,
  update: {
    // A format press is a pure atom change: the sheet paints the pair it picked.
    FormatChosen: ($, { format }) =>
      isFormat(format) ? $.set($.model).run(ExportIntentKey.set(format)) : $,
    // Done is one request: the job records it and the Command sends the wire.
    Confirmed: ($) => {
      if ($.reads.job.pending !== null) return $;
      const format = $.reads.intent;
      return $.set($.model).run(
        ExportJobKey.set({ pending: format, cancelling: false, progress: null, failure: null }),
        StartExport.make({ format, code: $.reads.code }),
      );
    },
    // Both ways out cancel a request in flight, or close an idle sheet. The
    // `cancelling` flag is the request, and the read above answers it.
    Dismissed: ($) => {
      const next = dismissExport($.reads.job);
      return $.set($.model).run(
        ExportJobKey.set(next.job),
        ...(next.close ? [ExportSheetKey.set(false)] : []),
      );
    },
    // The interrupt cancels the request on the server; the job is idle at once,
    // so Done is available and the sheet stays open on its cancelled body.
    Cancelled: ($) =>
      $.set($.model).run(
        ExportJobKey.set({ pending: null, cancelling: false, progress: null, failure: null }),
        CancelExport,
      ),
    // A written file speaks once through the page's polite region, and closes
    // the sheet; the job is idle again, so Done is available on the next open.
    Written: ($, { fileName }) =>
      $.set($.model).run(
        AnnouncementKey.set(exportedSentence(fileName)),
        ExportSheetKey.set(false),
        ExportJobKey.set({ pending: null, cancelling: false, progress: null, failure: null }),
      ),
  },
  view: (h) =>
    // The sheet paints one node; the page paints the scrim beside it.
    sheetView(h, {
      open: h.reads.sheet,
      format: h.reads.intent,
      fileName: h.reads.session?.fileName ?? null,
      running: h.reads.job.pending !== null,
      cancelling: h.reads.job.cancelling,
      progress: h.reads.job.progress,
      on,
      sheetWatch,
    }),
});

/**
 * The one dismissal rule, shared by the sheet and the scrim the page paints: a
 * request in flight is cancelled, an idle sheet closes.
 */
export const dismissExport = (
  job: ExportJob,
): { readonly job: ExportJob; readonly close: boolean } =>
  job.pending === null ? { job, close: true } : { job: { ...job, cancelling: true }, close: false };
