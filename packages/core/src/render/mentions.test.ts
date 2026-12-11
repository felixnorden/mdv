import { Array as Arr, ConfigProvider, Effect, Layer, String as Str } from "effect";
import { Digest } from "effect/crypto";
import type { Element } from "hast";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  MENTION_ATTR_KIND,
  MENTION_ATTR_KNOWN,
  MENTION_ATTR_REASON,
  MENTION_ATTR_SOURCE,
} from "../mention/reasons.ts";
import type { MentionKey, MentionOutcome } from "../mention/resolver.ts";
import { MentionResolver } from "../mention/resolver.ts";
import type { MentionTransport } from "../mention/transport.ts";
import type { DocumentModel } from "./document.ts";
import { CodeHighlighting, type HighlighterPort } from "./highlight.ts";
import { defaultRenderOptions, type RenderOptions } from "./options.ts";
import { Renderer, type RenderError } from "./renderer.ts";
import { rendererTestLayer } from "./test-layer.ts";
import { documentToHtml } from "./to-html.ts";

const SCOPE = "123456789012345678";
const PROFILE_BLOCK = `---\ntitle: Claimed\nmention:\n  provider: discord\n  scope: "${SCOPE}"\n---\n`;

const stubPort: HighlighterPort = {
  codeToHast: async (code) => ({
    type: "root",
    children: [
      {
        type: "element",
        tagName: "pre",
        properties: {},
        children: [{ type: "text", value: code }],
      },
    ],
  }),
  getLoadedLanguages: () => ["text"],
  loadLanguage: async () => {},
};

const silentTransport: MentionTransport = {
  lookup: () => Effect.succeed({ _tag: "failed" }),
  roles: () => Effect.succeed({ _tag: "failed" }),
};

const tokenProvider = ConfigProvider.layer(ConfigProvider.fromUnknown({ DISCORD_TOKEN: "token" }));
const noTokenProvider = ConfigProvider.layer(ConfigProvider.fromUnknown({}));

const tableTransport = (payload: unknown) => {
  const calls: string[] = [];
  const transport: MentionTransport = {
    lookup: (request) =>
      Effect.sync(() => {
        calls.push(request.url);
        return { _tag: "answer", payload } as const;
      }),
    roles: () => Effect.succeed({ _tag: "failed" as const }),
  };
  return { calls, transport };
};

const layerWith = (resolver: Layer.Layer<MentionResolver>) =>
  Layer.mergeAll(
    Renderer.layer.pipe(
      Layer.provide(
        Layer.mergeAll(CodeHighlighting.layerOf(stubPort), resolver, rendererTestLayer),
      ),
    ),
    rendererTestLayer,
  );

const renderWith = (
  source: string,
  resolver: Layer.Layer<MentionResolver>,
  options: RenderOptions = defaultRenderOptions,
  mentionMode: "await" | "defer" = "await",
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const renderer = yield* Renderer;
      return yield* renderer.render(source, options, mentionMode);
    }).pipe(
      // The render effect's own context must read the same configuration the
      // resolver does, so the provider is supplied beside the layer.
      Effect.provide(layerWith(resolver).pipe(Layer.merge(resolver))),
    ),
  );

const render = (source: string, options: RenderOptions = defaultRenderOptions) =>
  renderWith(source, MentionResolver.layer, options);

const fixtureOf = (name: string): string =>
  readFileSync(new URL(`../../../../fixtures/render-fidelity/${name}.md`, import.meta.url), "utf8");

const elementsOf = (document: DocumentModel, tagName: string): Element[] => {
  const found: Element[] = [];
  const walk = (nodes: DocumentModel["blocks"][number]["hast"]): void => {
    for (const node of nodes) {
      if (node.type !== "element") continue;
      if (node.tagName === tagName) found.push(node);
      walk(node.children);
    }
  };
  for (const block of document.blocks) walk(block.hast);
  return found;
};

/** A resolver that records every batch and answers every key unresolved. */
const recordingResolver = () => {
  const calls: (readonly MentionKey[])[] = [];
  const layer = Layer.succeed(
    MentionResolver,
    MentionResolver.of({
      resolve: (batch) =>
        Effect.sync(() => {
          calls.push(batch);
          return Arr.map(batch, (): MentionOutcome => ({
            _tag: "unresolved",
            reason: "lookup_failed",
          }));
        }),
    }),
  );
  return { calls, layer };
};

describe("claimed mentions", () => {
  it("keeps a claimed custom emoji's name instead of becoming an emoji glyph", async () => {
    const unprofiled = await render("look <:smile:123456789012345678>");
    const claimed = await render(`${PROFILE_BLOCK}look <:smile:123456789012345678>`);

    expect(documentToHtml(unprofiled)).toContain("&#x3C;😄");
    const html = documentToHtml(claimed);
    expect(html).toContain(":smile:");
    expect(html).toContain("mdv-mention-emoji");
    expect(html).not.toContain("😄");
  });

  it("renders a resolved emoji chip as a generated span with a class and no role", async () => {
    const document = await render(`${PROFILE_BLOCK}look <:blob:111111111111111111>`);
    const spans = elementsOf(document, "span");

    expect(spans).toHaveLength(1);
    expect(spans[0]?.properties.className).toContain("mdv-mention-emoji");
    expect(spans[0]?.properties.role).toBeUndefined();
    expect(spans[0]?.properties.ariaLabel).toBeUndefined();
    expect(spans[0]?.children).toEqual([{ type: "text", value: ":blob:" }]);
    expect(elementsOf(document, "img")).toHaveLength(0);
  });

  it("renders a timestamp occurrence as plain text", async () => {
    const document = await renderWith(
      `${PROFILE_BLOCK}at <t:1796310297:R>`,
      MentionResolver.layerOf({
        transport: silentTransport,
        now: () => 1_796_310_297_000 + 7_200_000,
        budgetMillis: 5,
      }),
    );
    const html = documentToHtml(document);

    expect(html).toContain("at 2 hours ago");
    expect(elementsOf(document, "span")).toHaveLength(0);
    expect(html).not.toContain("role=");
    expect(html).not.toContain("<t:1796310297:R>");
  });

  it("defers lookup-backed mentions and keeps the raw token", async () => {
    const { calls, transport } = tableTransport({ global_name: "Ada", username: "ada_old" });
    const document = await renderWith(
      `${PROFILE_BLOCK}hi <@123456789012345678>`,
      Layer.merge(
        MentionResolver.layerOf({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
        tokenProvider,
      ),
      defaultRenderOptions,
      "defer",
    );

    expect(calls).toEqual([]);
    expect(document.mentionsPending).toBe(true);
    expect(document.mentions).toBeUndefined();
    expect(documentToHtml(document)).toContain("&#x3C;@123456789012345678>");
    expect(elementsOf(document, "span")).toEqual([]);
  });

  it("renders a user chip with the handle as text and the raw token as title", async () => {
    const { calls, transport } = tableTransport({ global_name: "Ada", username: "ada_old" });
    const document = await renderWith(
      `${PROFILE_BLOCK}hi <@123456789012345678>`,
      Layer.merge(
        MentionResolver.layerOf({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
        tokenProvider,
      ),
    );
    const spans = elementsOf(document, "span");

    expect(spans).toHaveLength(1);
    expect(spans[0]?.properties.title).toBe("<@123456789012345678>");
    expect(spans[0]?.properties.className).toContain("mdv-mention-chip");
    expect(spans[0]?.properties.role).toBeUndefined();
    expect(spans[0]?.properties.ariaLabel).toBeUndefined();
    expect(spans[0]?.children).toEqual([{ type: "text", value: "@Ada" }]);
    expect(calls).toHaveLength(1);
  });

  it("sends one request for nine mentions of one identity", async () => {
    const { calls, transport } = tableTransport({ username: "ada" });
    const mention = "<@123456789012345678>";

    await renderWith(
      `${PROFILE_BLOCK}${Arr.join(
        Array.from({ length: 9 }, () => mention),
        " ",
      )}`,
      Layer.merge(
        MentionResolver.layerOf({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
        tokenProvider,
      ),
    );

    expect(calls).toHaveLength(1);
  });

  it("leaves identity mentions literal when the credential is missing", async () => {
    const { calls, transport } = tableTransport({ username: "ada" });
    const document = await renderWith(
      `${PROFILE_BLOCK}hi <@123456789012345678>`,
      Layer.merge(
        MentionResolver.layerOf({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
        noTokenProvider,
      ),
    );

    expect(calls).toEqual([]);
    expect(documentToHtml(document)).toContain("&#x3C;@123456789012345678>");
    const spans = elementsOf(document, "span");
    expect(spans).toHaveLength(1);
    expect(spans[0]?.properties.className).toBeUndefined();
    expect(spans[0]?.properties[MENTION_ATTR_REASON]).toBe("credentials_missing");
    expect(spans[0]?.children).toEqual([{ type: "text", value: "<@123456789012345678>" }]);
  });

  it("renders a channel with a hash and a role from the guild map", async () => {
    const { transport } = tableTransport({ name: "general" });

    const channel = await renderWith(
      `${PROFILE_BLOCK}see <#987654321098765432>`,
      Layer.merge(
        MentionResolver.layerOf({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
        tokenProvider,
      ),
    );
    expect(elementsOf(channel, "span")[0]?.children).toEqual([{ type: "text", value: "#general" }]);

    // The roles request carries the guild map; the lookup method never sees a role key.
    const rolesTransport: MentionTransport = {
      lookup: () => Effect.succeed({ _tag: "failed" as const }),
      roles: (request) =>
        Effect.succeed(
          Str.includes(request.url, "/roles")
            ? {
                _tag: "answer" as const,
                payload: [{ id: "111222333444555666", name: "mods" }],
              }
            : { _tag: "failed" as const },
        ),
    };
    const role = await renderWith(
      `${PROFILE_BLOCK}ping <@&111222333444555666>`,
      Layer.merge(
        MentionResolver.layerOf({
          transport: rolesTransport,
          now: () => 1_712_345_678_000,
          budgetMillis: 50,
        }),
        tokenProvider,
      ),
    );
    expect(elementsOf(role, "span")[0]?.children).toEqual([{ type: "text", value: "@mods" }]);
  });

  it("expands a user without a scope and reports the role's missing scope", async () => {
    const { calls, transport } = tableTransport({ username: "ada" });
    const document = await renderWith(
      `---\ntitle: No scope\nmention:\n  provider: discord\n---\nhi <@123456789012345678> and <@&111222333444555666>`,
      Layer.merge(
        MentionResolver.layerOf({
          transport,
          now: () => 1_712_345_678_000,
          budgetMillis: 50,
        }),
        tokenProvider,
      ),
    );
    const spans = elementsOf(document, "span");

    expect(calls).toHaveLength(1);
    expect(spans[0]?.children).toEqual([{ type: "text", value: "@ada" }]);
    expect(spans[1]?.properties[MENTION_ATTR_REASON]).toBe("scope_missing");
    expect(spans[1]?.children).toEqual([{ type: "text", value: "<@&111222333444555666>" }]);
    expect(document.mentions).toMatchObject({ counts: { scope_missing: 1 } });
    expect(documentToHtml(document)).toContain('data-mdv-mention-reason="scope_missing"');
  });

  it("resolves timestamps and emoji without a scope", async () => {
    const document = await renderWith(
      `---\ntitle: No scope\nmention:\n  provider: discord\n---\nat <t:1712345678:F> and <:blob:111111111111111111>`,
      Layer.merge(
        MentionResolver.layerOf({
          transport: silentTransport,
          now: () => 1_712_345_678_000,
          budgetMillis: 50,
        }),
        noTokenProvider,
      ),
    );
    const html = documentToHtml(document);

    expect(html).toContain("Friday, April 5, 2024 at 7:34:38 PM");
    expect(html).toContain(":blob:");
    expect(html).not.toContain("&#x3C;t:1712345678:F>");
    expect(html).not.toContain("&#x3C;:blob:");
  });

  it("stamps an unresolved occurrence with its reason, kind, and raw source", async () => {
    const document = await renderWith(
      `${PROFILE_BLOCK}hi <@123456789012345678>`,
      Layer.merge(
        MentionResolver.layerOf({
          transport: {
            lookup: () => Effect.succeed({ _tag: "failed" as const }),
            roles: () => Effect.succeed({ _tag: "failed" as const }),
          },
          now: () => 1_712_345_678_000,
          budgetMillis: 50,
        }),
        tokenProvider,
      ),
    );
    const spans = elementsOf(document, "span");

    expect(spans).toHaveLength(1);
    expect(spans[0]?.properties[MENTION_ATTR_REASON]).toBe("lookup_failed");
    expect(spans[0]?.properties[MENTION_ATTR_KIND]).toBe("user");
    expect(spans[0]?.properties[MENTION_ATTR_SOURCE]).toBe("<@123456789012345678>");
    expect(spans[0]?.children).toEqual([{ type: "text", value: "<@123456789012345678>" }]);
    expect(documentToHtml(document)).toContain('data-mdv-mention-reason="lookup_failed"');
  });

  it("keeps the front-matter block empty for a well-formed profile", async () => {
    const document = await render(fixtureOf("mentions-claimed"));

    expect(document.blocks[0]?.kind).toBe("frontMatter");
    expect(document.blocks[0]?.hast).toEqual([]);
  });

  it("stamps an unknown provider on the front-matter block with the known list", async () => {
    const document = await render(fixtureOf("mentions-malformed"));
    const causes = document.blocks[0]?.hast ?? [];

    expect(causes).toHaveLength(1);
    expect(causes[0]).toMatchObject({
      type: "element",
      properties: {
        [MENTION_ATTR_REASON]: "unknown_provider",
        [MENTION_ATTR_KNOWN]: "discord",
      },
      children: [],
    });
  });

  it("stamps an invalid profile without a known list", async () => {
    const document = await render(fixtureOf("mentions-invalid-profile"));
    const causes = document.blocks[0]?.hast ?? [];

    expect(causes).toHaveLength(1);
    expect(causes[0]).toMatchObject({
      type: "element",
      properties: { [MENTION_ATTR_REASON]: "invalid_profile" },
      children: [],
    });
    expect(
      causes[0]?.type === "element" ? causes[0].properties[MENTION_ATTR_KNOWN] : undefined,
    ).toBeUndefined();
  });

  it("leaves a token in code, a fence, and authored HTML literal", async () => {
    const source = Arr.join(
      [
        Str.trimEnd(PROFILE_BLOCK),
        "",
        "Inline `code <@123456789012345678>` here.",
        "",
        "```text",
        "fence <@123456789012345678>",
        "```",
        "",
        "<div>html <@123456789012345678></div>",
      ],
      "\n",
    );
    const document = await render(source);
    const html = documentToHtml(document);

    expect(elementsOf(document, "span")).toHaveLength(0);
    expect(html).toContain("code &#x3C;@123456789012345678>");
    expect(html).toContain("fence &#x3C;@123456789012345678>");
    expect(html).toContain("html &#x3C;@123456789012345678>");
  });

  it("gathers one resolve call for the whole document", async () => {
    const { calls, layer } = recordingResolver();

    await renderWith(
      `${PROFILE_BLOCK}hi <@123456789012345678> <@123456789012345678> <:blob:111111111111111111> <:blob:111111111111111111>`,
      layer,
    );

    expect(calls).toHaveLength(1);
    expect(Arr.map(calls[0] ?? [], (key) => key.kind)).toEqual(["user", "emoji"]);
  });

  it("yields no resolve call for a document with no profile", async () => {
    const { calls, layer } = recordingResolver();

    await renderWith("hi <@123456789012345678>", layer);

    expect(calls).toEqual([]);
  });

  it("renders the mention output identically with html: false", async () => {
    const source = fixtureOf("mentions-claimed");
    const withHtml = await render(source, { ...defaultRenderOptions, html: true });
    const withoutHtml = await render(source, { ...defaultRenderOptions, html: false });

    expect(documentToHtml(withoutHtml)).toBe(documentToHtml(withHtml));

    const unprofiled = fixtureOf("mentions-unprofiled");
    expect(documentToHtml(await render(unprofiled, { ...defaultRenderOptions, html: false }))).toBe(
      documentToHtml(await render(unprofiled, { ...defaultRenderOptions, html: true })),
    );
  });

  it("never reaches the salt", async () => {
    const source = `A mention <@123456789012345678>.`;
    const profiled = await render(`${PROFILE_BLOCK}${source}`);
    const unprofiled = await render(source);

    expect(profiled.optionsHash).toBe(unprofiled.optionsHash);
  });

  it("renders an unprofiled document as the author's literal characters", async () => {
    const document = await render(fixtureOf("mentions-unprofiled"));
    const html = documentToHtml(document);

    expect(html).toContain("&#x3C;@123456789012345678>");
    expect(html).toContain("&#x3C;#987654321098765432>");
    expect(html).toContain("&#x3C;t:1712345678:R>");
    expect(elementsOf(document, "span")).toHaveLength(0);
  });

  it("carries a record only when something did not expand", async () => {
    const failed = await render(`${PROFILE_BLOCK}hi <@123456789012345678>`);
    expect(failed.mentions).toMatchObject({ counts: { offline_export: 1 } });

    const clean = await render(`${PROFILE_BLOCK}a custom emoji <:blob:111111111111111111>`);
    expect(clean.mentions).toBeUndefined();

    const noProfile = await render("hi <@123456789012345678>");
    expect(noProfile.mentions).toBeUndefined();
  });

  it("keeps the render's own environment at Digest", async () => {
    // Compile-time: the resolver requirement is captured by `Renderer.layer`,
    // so one render needs `Digest.Digest` and nothing else.
    const check = Effect.fnUntraced(function* () {
      const renderer = yield* Renderer;
      const effect: Effect.Effect<DocumentModel, RenderError, Digest.Digest> = renderer.render(
        "# Heading",
        defaultRenderOptions,
      );
      return yield* effect;
    });

    await expect(
      Effect.runPromise(check().pipe(Effect.provide(layerWith(MentionResolver.layer)))),
    ).resolves.toBeDefined();
  });
});
