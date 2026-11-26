// @effect-diagnostics schemaNumber:off
import { Schema } from "effect";

/** A block id is minted by the session and never derived from content. */
export const BlockIdSchema = Schema.String.pipe(Schema.brand("BlockId"));
export type BlockId = typeof BlockIdSchema.Type;

export const BlockKindSchema = Schema.Literals([
  "frontMatter",
  "heading",
  "paragraph",
  "list",
  "blockquote",
  "table",
  "code",
  "html",
  "thematicBreak",
  "other",
  "math",
  "toc",
  "footnote",
  "diagram",
]);
export type BlockKind = typeof BlockKindSchema.Type;

/** 1-based, inclusive. Ranges come from the parser's token maps. */
export const LineRangeSchema = Schema.Struct({
  startLine: Schema.Number,
  endLine: Schema.Number,
});
export type LineRange = typeof LineRangeSchema.Type;
