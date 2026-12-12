// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: the reading surface reads the atom graph.
/**
 * The reading surface region: the reconnect notice, the store's banner and the
 * block list. It reads the document, the sheet's hold on the page and the
 * display's line numbers — never the session, so a session frame repaints the
 * chrome and leaves the blocks alone.
 *
 * The frame's settlements are Commands this region issues: the ingest edge
 * writes the facts, the reading surface performs them after the paint.
 */
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SettleSchema, type Settle } from "../atoms.ts";
import { SettleReading } from "../commands.ts";
import { readingView } from "../view/page.ts";
import {
  DocumentKey,
  ExportSheetKey,
  FrameKey,
  LineNumbersKey,
  ReconnectKey,
} from "../shared-keys.ts";

export const ReadingMessage = UiSchema.TaggedEnum({
  Settle: SettleSchema.fields,
});

export type ReadingMessage = typeof ReadingMessage.Type;

export const ReadingSurface = Html.component({
  name: "PreviewReadingSurface",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: ReadingMessage,
  reads: {
    document: DocumentKey,
    sheet: ExportSheetKey,
    lineNumbers: LineNumbersKey,
    reconnect: ReconnectKey,
    // One settlement message per new frame, never for the same facts twice.
    settle: {
      provider: FrameKey,
      onChange: (value: Settle | null) =>
        value === null ? undefined : ReadingMessage.Settle(value),
    },
  },
}).make({
  init: () => null,
  update: {
    Settle: ($, settle) => $.set($.model).run(SettleReading.make(settle)),
  },
  view: (h) =>
    readingView(h, {
      document: h.reads.document,
      sheet: h.reads.sheet,
      lineNumbers: h.reads.lineNumbers,
      reconnect: h.reads.reconnect.attempts,
    }),
});
