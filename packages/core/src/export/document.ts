import { Array as Arr, Order, pipe, Result, String as Str } from "effect";
import { toHtml } from "hast-util-to-html";
import type { Element } from "hast";

import type { DocumentModel } from "../render/document.ts";
import {
  EXPORT_BLOCK_ATTRIBUTE,
  EXPORT_BODY_CLASS,
  EXPORT_CSS_ATTRIBUTE,
  EXPORT_CSS_ORDER,
  EXPORT_FAMILY_ATTRIBUTE,
  EXPORT_SCRIPT_ATTRIBUTE,
  EXPORT_STATUS_ATTRIBUTE,
  type ExportCssSlot,
} from "./names.ts";
import type { ExportOptions } from "./options.ts";

export type ExportUserSheet = {
  readonly slot: "user-markdown" | "user-code";
  readonly css: string;
};

export type ExportFamilyBundle = {
  readonly name: string;
  readonly bundle: string;
};

export type ExportParts = {
  readonly clientCss?: string;
  readonly tokenCss?: string;
  readonly userCss?: readonly ExportUserSheet[];
  readonly printCss?: string;
  readonly scripts?: { readonly draw?: string; readonly readiness?: string };
  readonly families?: readonly ExportFamilyBundle[];
};

/** A body the export refuses: script or `javascript:` address in the markup. */
export type ExportDocumentFailure = { readonly reason: "document-script" };

/** The finished document's HTML, or the reason it was refused. */
export type ExportDocument = Result.Result<string, ExportDocumentFailure>;

/** One top-level block, ready to wrap, in document order. */
export type ExportBlock = {
  readonly id: string;
  readonly html: string;
};
const DOCUMENT_SCRIPT = /<script/iu;
const JAVASCRIPT_URL = /\b(?:href|src|action|formaction|xlink:href)\s*=\s*["']?\s*javascript\s*:/iu;

const escapeAttribute = (value: string): string =>
  pipe(
    value,
    Str.replaceAll("&", "&amp;"),
    Str.replaceAll("<", "&lt;"),
    Str.replaceAll(">", "&gt;"),
    Str.replaceAll('"', "&quot;"),
  );

/**
 * One block, wrapped exactly as the reading surface wraps it. The client's prose
 * rules are keyed on this attribute, so the exported file keeps the preview's
 * heading sizes and rows, block rhythm, table widths, and edge margins. The id
 * is the block hash: the page's own ids never reach the file.
 */
export const wrapExportBlock = (block: ExportBlock): string =>
  `<div ${EXPORT_BLOCK_ATTRIBUTE}="${escapeAttribute(block.id)}">${block.html}</div>`;

const textElement = (tagName: string, text: string): string =>
  toHtml({
    type: "element",
    tagName,
    properties: {},
    children: [{ type: "text", value: text }],
  } satisfies Element);

const styleElement = (slot: ExportCssSlot, css: string): string =>
  `<style ${EXPORT_CSS_ATTRIBUTE}="${slot}">${css}</style>`;

const scriptElement = (attribute: string, value: string, body: string): string =>
  `<script ${attribute}="${escapeAttribute(value)}">${body}</script>`;

const byCssSlot = Order.mapInput(Order.Number, (sheet: { readonly slot: ExportCssSlot }) =>
  EXPORT_CSS_ORDER.indexOf(sheet.slot),
);

const orderedSheets = (parts: ExportParts): readonly { slot: ExportCssSlot; css: string }[] => {
  const users = Arr.sort(parts.userCss ?? [], byCssSlot);

  return Arr.filter(
    [
      { slot: "client" as const, css: parts.clientCss ?? "" },
      { slot: "tokens" as const, css: parts.tokenCss ?? "" },
      ...users,
      { slot: "print" as const, css: parts.printCss ?? "" },
    ],
    (sheet) => sheet.css !== "",
  );
};

/**
 * One standalone document from one model, one block list, and one set of parts.
 * Every block is wrapped here, not by the caller, so no path can produce a body
 * without the wrappers the reading surface keys on. The status is authored as
 * `pending` in the markup; script may only move it forward. A body that carries
 * a script or a `javascript:` address is refused, because the export's file is
 * opened by a reader with no server to answer for it.
 */
export const buildExportDocument = (input: {
  readonly model: DocumentModel;
  readonly options: ExportOptions;
  readonly blocks: readonly ExportBlock[];
  readonly parts: ExportParts;
}): ExportDocument => {
  const body = Arr.join(Arr.map(input.blocks, wrapExportBlock), "\n");

  if (DOCUMENT_SCRIPT.test(body) || JAVASCRIPT_URL.test(body)) {
    return Result.fail({ reason: "document-script" });
  }

  const title = input.model.title ?? "Markdown export";
  const heading = input.model.title === null ? "" : `\n${textElement("h1", input.model.title)}`;

  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    textElement("title", title),
    ...Arr.map(orderedSheets(input.parts), (sheet) => styleElement(sheet.slot, sheet.css)),
  ];

  const families = new Set(
    Arr.flatMap(input.model.blocks, (block) =>
      block.diagram === undefined || block.diagram.coverage !== "covered"
        ? []
        : [block.diagram.family],
    ),
  );

  const scripts = [
    ...Arr.map(
      Arr.filter(input.parts.families ?? [], (family) => families.has(family.name)),
      (family) => scriptElement(EXPORT_FAMILY_ATTRIBUTE, family.name, family.bundle),
    ),
    ...(input.parts.scripts?.draw === undefined
      ? []
      : [scriptElement(EXPORT_SCRIPT_ATTRIBUTE, "draw", input.parts.scripts.draw)]),
    ...(input.parts.scripts?.readiness === undefined
      ? []
      : [scriptElement(EXPORT_SCRIPT_ATTRIBUTE, "readiness", input.parts.scripts.readiness)]),
  ];

  const html = Arr.join(
    [
      "<!doctype html>",
      `<html lang="en" ${EXPORT_STATUS_ATTRIBUTE}="pending" data-color-mode="${escapeAttribute(input.options.printTheme)}">`,
      "<head>",
      ...head,
      "</head>",
      "<body>",
      `<main class="${EXPORT_BODY_CLASS}">${heading}`,
      body,
      "</main>",
      ...scripts,
      "</body>",
      "</html>",
      "",
    ],
    "\n",
  );

  return Result.succeed(html);
};
