import { Array as Arr } from "effect";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it } from "vitest";

import { collectDocument, createMarkdownIt, type Token } from "../render/blocks.ts";
import { defaultRenderOptions } from "../render/options.ts";
import type { MentionTokenShape } from "./adapters.ts";
import { readMentionProfile } from "./profile.ts";

const SCOPE = "123456789012345678";
const PROFILE = readMentionProfile({ mention: { provider: "discord", scope: SCOPE } }).profile;

const inlineChildrenOf = (tokens: readonly Token[]): readonly Token[] =>
  Arr.flatMap(tokens, (token) => token.children ?? []);

const mentionsOf = (tokens: readonly Token[]): readonly MentionTokenShape[] =>
  Arr.flatMap(inlineChildrenOf(tokens), (token) => {
    const mention = token.meta?.mention;
    return mention === undefined ? [] : [mention];
  });

const parse = (source: string, profile = PROFILE): readonly Token[] =>
  createMarkdownIt(defaultRenderOptions, profile).parse(source, {});

describe("the mention inline rule", () => {
  it("claims a user token and normalises the legacy form", () => {
    const tokens = parse("ping <@123456789012345678> and <@!123456789012345678>");
    const mentions = mentionsOf(tokens);

    expect(Arr.map(mentions, ({ kind, id }) => ({ kind, id }))).toEqual([
      { kind: "user", id: "123456789012345678" },
      { kind: "user", id: "123456789012345678" },
    ]);
    expect(Arr.map(mentions, (mention) => mention.raw)).toEqual([
      "<@123456789012345678>",
      "<@!123456789012345678>",
    ]);
  });

  it("claims the emoji, timestamp, channel, and role shapes", () => {
    const mentions = mentionsOf(
      parse(
        "<:blob:111111111111111111> <a:wave:222222222222222222> <t:1712345678:R> <#987654321098765432> <@&111222333444555666>",
      ),
    );

    expect(Arr.map(mentions, (mention) => mention.kind)).toEqual([
      "emoji",
      "emoji",
      "timestamp",
      "channel",
      "role",
    ]);
    expect(mentions[0]).toMatchObject({
      name: "blob",
      animated: false,
      id: "111111111111111111",
    });
    expect(mentions[1]).toMatchObject({
      name: "wave",
      animated: true,
      id: "222222222222222222",
    });
    expect(mentions[2]).toMatchObject({ instant: 1712345678, style: "R" });
  });

  it("leaves a token alone when the profile does not claim it", () => {
    const source = "ping <@123456789012345678> and <@!123456789012345678>";
    const unprofiled = parse(source, null);
    const today = createMarkdownIt(defaultRenderOptions).parse(source, {});

    expect(mentionsOf(unprofiled)).toEqual([]);
    expect(Arr.map(inlineChildrenOf(unprofiled), (child) => [child.type, child.content])).toEqual(
      Arr.map(inlineChildrenOf(today), (child) => [child.type, child.content]),
    );
  });

  it("is reached before the autolink and HTML rules", () => {
    const tokens = parse(
      Arr.join(
        [
          "<#987654321098765432>",
          "",
          "<@123456789012345678> <#987654321098765432> <@&111222333444555666> <t:1712345678:R> <:blob:111111111111111111>",
          "",
          "<https://example.com> <span>x</span>",
        ],
        "\n",
      ),
    );

    const paragraphs = Arr.filter(tokens, (token) => token.type === "paragraph_open");
    expect(paragraphs).toHaveLength(3);
    expect(mentionsOf(tokens)).toHaveLength(6);

    const paragraphChildren = inlineChildrenOf(tokens);
    expect(Arr.some(paragraphChildren, (child) => child.type === "link_open")).toBe(true);
    expect(Arr.some(paragraphChildren, (child) => child.type === "html_inline")).toBe(true);
  });

  it("leaves the block ruler alone for a line-start token and a heading", () => {
    const lineStart = parse("<#987654321098765432>");
    expect(lineStart[0]?.type).toBe("paragraph_open");
    expect(mentionsOf(lineStart)).toHaveLength(1);

    const heading = parse("# <#987654321098765432>");
    expect(heading[0]?.type).toBe("heading_open");
    expect(mentionsOf(heading)).toHaveLength(1);
  });

  it("defaults an omitted timestamp style to f", () => {
    const implicit = mentionsOf(parse("<t:1712345678>"));
    const explicit = mentionsOf(parse("<t:1712345678:f>"));

    expect(implicit[0]?.style).toBe("f");
    expect(implicit[0]?.style).toBe(explicit[0]?.style);
  });

  it("keeps a mention out of the heading text and the slug", () => {
    const parser = createMarkdownIt(defaultRenderOptions, PROFILE);
    const first = collectDocument(parser, "# Hi <@123456789012345678>", defaultRenderOptions);
    const second = collectDocument(parser, "# <@123456789012345678>", defaultRenderOptions);

    expect(first.headings[0]).toMatchObject({ text: "Hi", id: "hi" });
    expect(second.headings[0]?.id).toBe("section");
    expect(second.headings[0]?.text).toBe("section");
    expect(second.headings[0]?.id).not.toMatch(/\d/u);
    const block = first.blocks[0];
    const hast = block !== undefined && "hast" in block ? block.hast : [];
    expect(toHtml(hast)).toContain("&#x3C;@123456789012345678>");
  });

  it("recognises no shape outside the grammar's bounds", () => {
    for (const source of [
      "<@123>",
      "<:a-b:111111111111111111>",
      "<t:1234567890123>",
      "<t:1712345678:x>",
    ]) {
      expect(mentionsOf(parse(source))).toEqual([]);
    }
  });
});
