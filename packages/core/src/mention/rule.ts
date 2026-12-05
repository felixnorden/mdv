import type { StateInline } from "markdown-it";

import type { MentionTokenShape } from "./adapters.ts";

/** The one inline token type the mention rule emits; it never reaches renderInline. */
export const MENTION_INLINE_TOKEN = "mdv_mention";

/**
 * One synchronous rule: recognise a claimed shape at the cursor and emit one
 * lexed leaf. The rule is installed only when a profile exists, so an unprofiled
 * parser is identical to today's.
 */
export const mentionRule =
  (grammar: (source: string, offset: number) => MentionTokenShape | null) =>
  (state: StateInline, silent: boolean): boolean => {
    const token = grammar(state.src, state.pos);
    if (token === null) return false;
    // A token that does not fit the inline window is not a token.
    if (state.pos + token.raw.length > state.posMax) return false;

    if (!silent) {
      const node = state.push(MENTION_INLINE_TOKEN, "", 0);
      node.content = token.raw;
      node.meta = { mention: token };
    }

    state.pos += token.raw.length;
    return true;
  };
