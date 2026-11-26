import { toHtml } from "hast-util-to-html";

import type { DocumentModel } from "../render/document.ts";
import type { TocListType } from "../render/options.ts";
import { buildToc } from "../render/toc.ts";
import type { ExportOptions } from "./options.ts";

const FIRST_HEADING = /<\/(?:h[1-6])>/iu;

/**
 * The option inserts the list `buildToc` already builds, after the first
 * heading, once. A source that carried a marker already has its `toc` block, so
 * the option adds nothing.
 */
export const insertDocumentToc = (input: {
  readonly model: DocumentModel;
  readonly bodyHtml: string;
  readonly options: ExportOptions;
  readonly listType?: TocListType;
}): string => {
  if (!input.options.toc) return input.bodyHtml;
  if (input.model.blocks.some((block) => block.kind === "toc")) return input.bodyHtml;

  const nav = buildToc(input.model.headings, input.listType ?? "ol");
  if (nav === null) return input.bodyHtml;

  const match = FIRST_HEADING.exec(input.bodyHtml);
  if (match === null) return input.bodyHtml;

  const end = match.index + match[0].length;
  return `${input.bodyHtml.slice(0, end)}\n${toHtml(nav)}${input.bodyHtml.slice(end)}`;
};
