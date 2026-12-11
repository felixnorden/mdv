import { Array as Arr, String as Str, pipe } from "effect";

import type { Block, DocumentModel } from "./document.ts";
import { toHtml } from "hast-util-to-html";

const collapseLines = Str.replace(/\s*\n\s*/gu, " ");

/** A single-line preview for tables and logs. */
export const blockToHtml = (block: Block): string => collapseLines(toHtml([...block.hast]));

/** One block's html, exactly as the body serialises it: no newline collapse. */
export const blockBodyHtml = (block: Block): string => toHtml([...block.hast]);

export const documentToHtml = (document: DocumentModel): string =>
  pipe(
    document.blocks,
    Arr.map(blockBodyHtml),
    Arr.filter((html) => html !== ""),
    Arr.join("\n"),
  );
