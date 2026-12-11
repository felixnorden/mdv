import { Array as Arr } from "effect";
import { describe, expect, it } from "vitest";

import { createMarkdownIt, parseBody } from "../render/blocks.ts";
import { defaultRenderOptions } from "../render/options.ts";
import { collectMentions } from "./collect.ts";
import { readMentionProfile } from "./profile.ts";

const SCOPE = "123456789012345678";
const PROFILE = readMentionProfile({ mention: { provider: "discord", scope: SCOPE } }).profile;

const tokensOf = (source: string) =>
  parseBody(createMarkdownIt(defaultRenderOptions, PROFILE), source);

describe("collectMentions", () => {
  it("gathers one deduplicated batch for the whole document", () => {
    const { batch, byInlineToken } = collectMentions(
      tokensOf(
        "hi <@123456789012345678> and <@123456789012345678> <:blob:111111111111111111> <:blob:111111111111111111>",
      ),
      PROFILE,
    );

    expect(
      Arr.map(batch, (entry) => ({ kind: entry.key.kind, occurrences: entry.occurrences })),
    ).toEqual([
      { kind: "user", occurrences: 2 },
      { kind: "emoji", occurrences: 2 },
    ]);
    expect(byInlineToken.size).toBe(4);
  });

  it("orders the batch by first appearance", () => {
    const { batch } = collectMentions(
      tokensOf("<:wave:222222222222222222> <@123456789012345678>"),
      PROFILE,
    );

    expect(Arr.map(batch, (entry) => entry.key.kind)).toEqual(["emoji", "user"]);
  });

  it("normalises the legacy nickname form to one key", () => {
    const { batch, byInlineToken } = collectMentions(
      tokensOf("<@123456789012345678> and <@!123456789012345678>"),
      PROFILE,
    );

    expect(batch).toHaveLength(1);
    expect(batch[0]?.occurrences).toBe(2);
    expect(byInlineToken.size).toBe(2);
  });

  it("yields an empty batch for a document with no profile", () => {
    const tokens = parseBody(createMarkdownIt(defaultRenderOptions), "<@123456789012345678>");
    const { batch, byInlineToken } = collectMentions(tokens, null);

    expect(batch).toEqual([]);
    expect(byInlineToken.size).toBe(0);
  });
});
