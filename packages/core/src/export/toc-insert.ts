import { Array as Arr, Option } from "effect";
import { toHtml } from "hast-util-to-html";

import type { DocumentModel } from "../render/document.ts";
import type { TocListType } from "../render/options.ts";
import { buildToc } from "../render/toc.ts";
import type { ExportBlock } from "./document.ts";
import type { ExportOptions } from "./options.ts";

const HEADING_TAG = /<h[1-6][\s>]/iu;

/** The inserted list is a block of its own, so a wrapper never holds two. */
const TOC_BLOCK_ID = "mdv-toc";

/**
 * The option inserts the list `buildToc` already builds, as its own block after
 * the first heading block, once. A source that carried a marker already has its
 * `toc` block, so the option adds nothing.
 */
export const insertDocumentToc = (input: {
  readonly model: DocumentModel;
  readonly blocks: readonly ExportBlock[];
  readonly options: ExportOptions;
  readonly listType?: TocListType;
}): readonly ExportBlock[] => {
  if (!input.options.toc) return input.blocks;
  if (Arr.some(input.model.blocks, (block) => block.kind === "toc")) return input.blocks;

  const nav = buildToc(input.model.headings, input.listType ?? "ol");
  if (nav === null) return input.blocks;

  const index = Option.getOrElse(
    Arr.findFirstIndex(input.blocks, (block) => HEADING_TAG.test(block.html)),
    () => -1,
  );
  if (index < 0) return input.blocks;

  return [
    ...input.blocks.slice(0, index + 1),
    { id: TOC_BLOCK_ID, html: toHtml(nav) },
    ...input.blocks.slice(index + 1),
  ];
};
