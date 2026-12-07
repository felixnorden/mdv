/**
 * The reconnect sentence: one function, so the page and the ported arm name the
 * same failure the same way. The threshold is the sixth attempt, the point at
 * which today's copy stops waiting and names the command that starts the editor.
 */
import { describe, expect, it } from "vitest";

import { RESTART_HINT_ATTEMPTS, reconnectSentence } from "./reconnect-copy.ts";

describe("the reconnect sentence", () => {
  it("waits without advice, then names the command", () => {
    expect(reconnectSentence(1)).toBe("Reconnecting to the preview…");
    expect(reconnectSentence(RESTART_HINT_ATTEMPTS - 1)).toBe("Reconnecting to the preview…");
    expect(reconnectSentence(RESTART_HINT_ATTEMPTS)).toBe(
      "Reconnecting to the preview… Restart with :MarkdownPreview",
    );
    expect(reconnectSentence(RESTART_HINT_ATTEMPTS + 4)).toBe(
      "Reconnecting to the preview… Restart with :MarkdownPreview",
    );
  });
});
