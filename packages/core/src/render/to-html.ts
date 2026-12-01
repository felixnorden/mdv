import type { Block, DocumentModel } from "./document.ts";
import { toHtml } from "hast-util-to-html";

/** A single-line preview for tables and logs. */
export const blockToHtml = (block: Block): string =>
  toHtml([...block.hast]).replace(/\s*\n\s*/gu, " ");

/** One block's html, exactly as the body serialises it: no newline collapse. */
export const blockBodyHtml = (block: Block): string => toHtml([...block.hast]);

export const documentToHtml = (document: DocumentModel): string =>
  document.blocks
    .map(blockBodyHtml)
    .filter((html) => html !== "")
    .join("\n");
