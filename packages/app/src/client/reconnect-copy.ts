/**
 * The reconnect notice's sentence, beside `export-copy.ts` and React-free so the
 * page and the ported arm name the same failure the same way: one reader under
 * two arms must not read two different instructions.
 *
 * The threshold is the point at which a retry stops looking like a blip and
 * starts looking like a dead editor, so the copy names the command that starts
 * it again.
 */
export const RESTART_HINT_ATTEMPTS = 6;

/** One sentence per attempt count: the plain notice, or the one naming the command. */
export const reconnectSentence = (attempts: number): string =>
  attempts >= RESTART_HINT_ATTEMPTS
    ? "Reconnecting to the preview… Restart with :MarkdownPreview"
    : "Reconnecting to the preview…";
