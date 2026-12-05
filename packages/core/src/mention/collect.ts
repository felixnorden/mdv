import type { Token } from "../render/blocks.ts";
import type { MentionProfile } from "./profile.ts";
import { mentionKeyOf, mentionKeySignature, type MentionKey } from "./resolver.ts";

export type MentionBatchEntry = {
  readonly key: MentionKey;
  /** Every occurrence in the document, so the record counts what the page counts. */
  readonly occurrences: number;
  /** The distinct source spellings, so a legacy form keeps its own identity line. */
  readonly raws: readonly string[];
};

export type MentionCollection = {
  readonly batch: readonly MentionBatchEntry[];
  /** The outcome of a token's key is looked up through this map at assembly time. */
  readonly byInlineToken: ReadonlyMap<Token, MentionKey>;
};

/**
 * Exactly one batch per render, deduplicated, ordered by first appearance. The
 * batch carries multiplicity; assembly still decides what each occurrence shows.
 */
export const collectMentions = (
  tokens: readonly Token[],
  profile: MentionProfile | null,
): MentionCollection => {
  const batch: MentionBatchEntry[] = [];
  const byInlineToken = new Map<Token, MentionKey>();
  if (profile === null) return { batch, byInlineToken };

  const positions = new Map<string, number>();

  const visit = (token: Token): void => {
    const mention = token.meta?.mention;
    if (mention !== undefined) {
      const key = mentionKeyOf(mention, profile);
      byInlineToken.set(token, key);
      const id = mentionKeySignature(key);
      const at = positions.get(id);
      const entry = at === undefined ? undefined : batch[at];
      if (at === undefined || entry === undefined) {
        positions.set(id, batch.length);
        batch.push({ key, occurrences: 1, raws: [mention.raw] });
      } else {
        batch[at] = {
          key: entry.key,
          occurrences: entry.occurrences + 1,
          raws: entry.raws.includes(mention.raw) ? entry.raws : [...entry.raws, mention.raw],
        };
      }
    }
    for (const child of token.children ?? []) visit(child);
  };

  for (const token of tokens) visit(token);
  return { batch, byInlineToken };
};
