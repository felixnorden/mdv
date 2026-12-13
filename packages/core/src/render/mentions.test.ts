// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
// The renderer's requirement is the evidence: naming `Digest.Digest` is the point of the test.
import { it } from "@effect/vitest";
import { Array as Arr, ConfigProvider, Effect, Layer, String as Str } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import type { Element } from "hast";
import { describe, expect } from "vitest";

import {
  MENTION_ATTR_KIND,
  MENTION_ATTR_KNOWN,
  MENTION_ATTR_REASON,
  MENTION_ATTR_SOURCE,
} from "../mention/reasons.ts";
import type { MentionKey, MentionOutcome } from "../mention/resolver.ts";
import {
  MentionResolver,
  MentionResolverLayer,
  MentionResolverOfflineLayer,
} from "../mention/resolver.ts";
import type { MentionTransport } from "../mention/transport.ts";
import { PlatformTestLayer } from "../test-platform.ts";
import type { DocumentModel } from "./document.ts";
import { CodeHighlightingLayer, type HighlighterPort } from "./highlight.ts";
import { defaultRenderOptions, type RenderOptions } from "./options.ts";
import { Renderer, RendererLayer, type RenderError } from "./renderer.ts";
import { RendererTestLayer } from "./test-layer.ts";
import { documentToHtml } from "./to-html.ts";

const SCOPE = "123456789012345678";
const PROFILE_BLOCK = `---\ntitle: Claimed\nmention:\n  provider: discord\n  scope: "${SCOPE}"\n---\n`;

const stubPort: HighlighterPort = {
  codeToHast: (code) =>
    Promise.resolve({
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
  loadLanguage: () => Promise.resolve(),
};

const silentTransport: MentionTransport = {
  lookup: () => Effect.succeed({ _tag: "failed" }),
  roles: () => Effect.succeed({ _tag: "failed" }),
};

const DiscordTokenConfigLayer = ConfigProvider.layer(
  ConfigProvider.fromUnknown({ DISCORD_TOKEN: "token" }),
);
const NoDiscordTokenConfigLayer = ConfigProvider.layer(ConfigProvider.fromUnknown({}));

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

const MentionResolverTestLayer = (resolver: Layer.Layer<MentionResolver>) =>
  Layer.mergeAll(
    RendererLayer.pipe(
      Layer.provide(Layer.mergeAll(CodeHighlightingLayer(stubPort), resolver, RendererTestLayer)),
    ),
    RendererTestLayer,
  );

const RenderContextLayer = (resolver: Layer.Layer<MentionResolver>) =>
  MentionResolverTestLayer(resolver).pipe(Layer.merge(resolver));

const renderIn = Effect.fnUntraced(function* (
  source: string,
  options: RenderOptions,
  mentionMode: "await" | "defer",
) {
  const renderer = yield* Renderer;
  return yield* renderer.render(source, options, mentionMode);
});

const renderWith = (
  source: string,
  resolver: Layer.Layer<MentionResolver>,
  options: RenderOptions = defaultRenderOptions,
  mentionMode: "await" | "defer" = "await",
) =>
  renderIn(source, options, mentionMode).pipe(
    // The render effect's own context must read the same configuration the
    // resolver does, so the provider is supplied beside the MentionsTestLayer.
    Effect.provide(RenderContextLayer(resolver)),
  );

const render = (source: string, options: RenderOptions = defaultRenderOptions) =>
  renderWith(source, MentionResolverOfflineLayer, options);

/** One committed render fixture, four directories above this file. */
const fixtureOf = Effect.fnUntraced(function* (
  name: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .readFileString(`${import.meta.dirname}/../../../../fixtures/render-fidelity/${name}.md`)
    .pipe(Effect.orDie);
});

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
  const MentionsTestLayer = Layer.succeed(
    MentionResolver,
    MentionResolver.of({
      resolve: Effect.fn("MentionResolver.resolve")(function* (batch) {
        calls.push(batch);
        return yield* Effect.succeed(
          Arr.map(batch, (): MentionOutcome => ({
            _tag: "unresolved",
            reason: "lookup_failed",
          })),
        );
      }),
    }),
  );
  return { calls, MentionsTestLayer };
};

describe("claimed mentions", () => {
  it.effect("keeps a claimed custom emoji's name instead of becoming an emoji glyph", () =>
    Effect.gen(function* () {
      const unprofiled = yield* render("look <:smile:123456789012345678>");
      const claimed = yield* render(`${PROFILE_BLOCK}look <:smile:123456789012345678>`);

      expect(documentToHtml(unprofiled)).toContain("&#x3C;😄");
      const html = documentToHtml(claimed);
      expect(html).toContain(":smile:");
      expect(html).toContain("mdv-mention-emoji");
      expect(html).not.toContain("😄");
    }),
  );

  it.effect("renders a resolved emoji chip as a generated span with a class and no role", () =>
    Effect.gen(function* () {
      const document = yield* render(`${PROFILE_BLOCK}look <:blob:111111111111111111>`);
      const spans = elementsOf(document, "span");

      expect(spans).toHaveLength(1);
      expect(spans[0]?.properties.className).toContain("mdv-mention-emoji");
      expect(spans[0]?.properties.role).toBeUndefined();
      expect(spans[0]?.properties.ariaLabel).toBeUndefined();
      expect(spans[0]?.children).toEqual([{ type: "text", value: ":blob:" }]);
      expect(elementsOf(document, "img")).toHaveLength(0);
    }),
  );

  it.effect("renders a timestamp occurrence as plain text", () =>
    Effect.gen(function* () {
      const document = yield* renderWith(
        `${PROFILE_BLOCK}at <t:1796310297:R>`,
        MentionResolverLayer({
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
    }),
  );

  it.effect("defers lookup-backed mentions and keeps the raw token", () =>
    Effect.gen(function* () {
      const { calls, transport } = tableTransport({ global_name: "Ada", username: "ada_old" });
      const document = yield* renderWith(
        `${PROFILE_BLOCK}hi <@123456789012345678>`,
        Layer.merge(
          MentionResolverLayer({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
          DiscordTokenConfigLayer,
        ),
        defaultRenderOptions,
        "defer",
      );

      expect(calls).toEqual([]);
      expect(document.mentionsPending).toBe(true);
      expect(document.mentions).toBeUndefined();
      expect(documentToHtml(document)).toContain("&#x3C;@123456789012345678>");
      expect(elementsOf(document, "span")).toEqual([]);
    }),
  );

  it.effect("renders a user chip with the handle as text and the raw token as title", () =>
    Effect.gen(function* () {
      const { calls, transport } = tableTransport({ global_name: "Ada", username: "ada_old" });
      const document = yield* renderWith(
        `${PROFILE_BLOCK}hi <@123456789012345678>`,
        Layer.merge(
          MentionResolverLayer({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
          DiscordTokenConfigLayer,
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
    }),
  );

  it.effect("sends one request for nine mentions of one identity", () =>
    Effect.gen(function* () {
      const { calls, transport } = tableTransport({ username: "ada" });
      const mention = "<@123456789012345678>";

      yield* renderWith(
        `${PROFILE_BLOCK}${Arr.join(
          Array.from({ length: 9 }, () => mention),
          " ",
        )}`,
        Layer.merge(
          MentionResolverLayer({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
          DiscordTokenConfigLayer,
        ),
      );

      expect(calls).toHaveLength(1);
    }),
  );

  it.effect("leaves identity mentions literal when the credential is missing", () =>
    Effect.gen(function* () {
      const { calls, transport } = tableTransport({ username: "ada" });
      const document = yield* renderWith(
        `${PROFILE_BLOCK}hi <@123456789012345678>`,
        Layer.merge(
          MentionResolverLayer({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
          NoDiscordTokenConfigLayer,
        ),
      );

      expect(calls).toEqual([]);
      expect(documentToHtml(document)).toContain("&#x3C;@123456789012345678>");
      const spans = elementsOf(document, "span");
      expect(spans).toHaveLength(1);
      expect(spans[0]?.properties.className).toBeUndefined();
      expect(spans[0]?.properties[MENTION_ATTR_REASON]).toBe("credentials_missing");
      expect(spans[0]?.children).toEqual([{ type: "text", value: "<@123456789012345678>" }]);
    }),
  );

  it.effect("renders a channel with a hash and a role from the guild map", () =>
    Effect.gen(function* () {
      const { transport } = tableTransport({ name: "general" });

      const channel = yield* renderWith(
        `${PROFILE_BLOCK}see <#987654321098765432>`,
        Layer.merge(
          MentionResolverLayer({ transport, now: () => 1_712_345_678_000, budgetMillis: 50 }),
          DiscordTokenConfigLayer,
        ),
      );
      expect(elementsOf(channel, "span")[0]?.children).toEqual([
        { type: "text", value: "#general" },
      ]);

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
      const role = yield* renderWith(
        `${PROFILE_BLOCK}ping <@&111222333444555666>`,
        Layer.merge(
          MentionResolverLayer({
            transport: rolesTransport,
            now: () => 1_712_345_678_000,
            budgetMillis: 50,
          }),
          DiscordTokenConfigLayer,
        ),
      );
      expect(elementsOf(role, "span")[0]?.children).toEqual([{ type: "text", value: "@mods" }]);
    }),
  );

  it.effect("expands a user without a scope and reports the role's missing scope", () =>
    Effect.gen(function* () {
      const { calls, transport } = tableTransport({ username: "ada" });
      const document = yield* renderWith(
        `---\ntitle: No scope\nmention:\n  provider: discord\n---\nhi <@123456789012345678> and <@&111222333444555666>`,
        Layer.merge(
          MentionResolverLayer({
            transport,
            now: () => 1_712_345_678_000,
            budgetMillis: 50,
          }),
          DiscordTokenConfigLayer,
        ),
      );
      const spans = elementsOf(document, "span");

      expect(calls).toHaveLength(1);
      expect(spans[0]?.children).toEqual([{ type: "text", value: "@ada" }]);
      expect(spans[1]?.properties[MENTION_ATTR_REASON]).toBe("scope_missing");
      expect(spans[1]?.children).toEqual([{ type: "text", value: "<@&111222333444555666>" }]);
      expect(document.mentions).toMatchObject({ counts: { scope_missing: 1 } });
      expect(documentToHtml(document)).toContain('data-mdv-mention-reason="scope_missing"');
    }),
  );

  it.effect("resolves timestamps and emoji without a scope", () =>
    Effect.gen(function* () {
      const document = yield* renderWith(
        `---\ntitle: No scope\nmention:\n  provider: discord\n---\nat <t:1712345678:F> and <:blob:111111111111111111>`,
        Layer.merge(
          MentionResolverLayer({
            transport: silentTransport,
            now: () => 1_712_345_678_000,
            budgetMillis: 50,
          }),
          NoDiscordTokenConfigLayer,
        ),
      );
      const html = documentToHtml(document);

      expect(html).toContain("Friday, April 5, 2024 at 7:34:38 PM");
      expect(html).toContain(":blob:");
      expect(html).not.toContain("&#x3C;t:1712345678:F>");
      expect(html).not.toContain("&#x3C;:blob:");
    }),
  );

  it.effect("stamps an unresolved occurrence with its reason, kind, and raw source", () =>
    Effect.gen(function* () {
      const document = yield* renderWith(
        `${PROFILE_BLOCK}hi <@123456789012345678>`,
        Layer.merge(
          MentionResolverLayer({
            transport: {
              lookup: () => Effect.succeed({ _tag: "failed" as const }),
              roles: () => Effect.succeed({ _tag: "failed" as const }),
            },
            now: () => 1_712_345_678_000,
            budgetMillis: 50,
          }),
          DiscordTokenConfigLayer,
        ),
      );
      const spans = elementsOf(document, "span");

      expect(spans).toHaveLength(1);
      expect(spans[0]?.properties[MENTION_ATTR_REASON]).toBe("lookup_failed");
      expect(spans[0]?.properties[MENTION_ATTR_KIND]).toBe("user");
      expect(spans[0]?.properties[MENTION_ATTR_SOURCE]).toBe("<@123456789012345678>");
      expect(spans[0]?.children).toEqual([{ type: "text", value: "<@123456789012345678>" }]);
      expect(documentToHtml(document)).toContain('data-mdv-mention-reason="lookup_failed"');
    }),
  );

  it.effect("keeps the front-matter block empty for a well-formed profile", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("mentions-claimed");
      const document = yield* render(source);

      expect(document.blocks[0]?.kind).toBe("frontMatter");
      expect(document.blocks[0]?.hast).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("stamps an unknown provider on the front-matter block with the known list", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("mentions-malformed");
      const document = yield* render(source);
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
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("stamps an invalid profile without a known list", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("mentions-invalid-profile");
      const document = yield* render(source);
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
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("leaves a token in code, a fence, and authored HTML literal", () =>
    Effect.gen(function* () {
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
      const document = yield* render(source);
      const html = documentToHtml(document);

      expect(elementsOf(document, "span")).toHaveLength(0);
      expect(html).toContain("code &#x3C;@123456789012345678>");
      expect(html).toContain("fence &#x3C;@123456789012345678>");
      expect(html).toContain("html &#x3C;@123456789012345678>");
    }),
  );

  it.effect("gathers one resolve call for the whole document", () =>
    Effect.gen(function* () {
      const { calls, MentionsTestLayer } = recordingResolver();

      yield* renderWith(
        `${PROFILE_BLOCK}hi <@123456789012345678> <@123456789012345678> <:blob:111111111111111111> <:blob:111111111111111111>`,
        MentionsTestLayer,
      );

      expect(calls).toHaveLength(1);
      expect(Arr.map(calls[0] ?? [], (key) => key.kind)).toEqual(["user", "emoji"]);
    }),
  );

  it.effect("yields no resolve call for a document with no profile", () =>
    Effect.gen(function* () {
      const { calls, MentionsTestLayer } = recordingResolver();

      yield* renderWith("hi <@123456789012345678>", MentionsTestLayer);

      expect(calls).toEqual([]);
    }),
  );

  it.effect("renders the mention output identically with html: false", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("mentions-claimed");
      const withHtml = yield* render(source, { ...defaultRenderOptions, html: true });
      const withoutHtml = yield* render(source, { ...defaultRenderOptions, html: false });

      expect(documentToHtml(withoutHtml)).toBe(documentToHtml(withHtml));

      const unprofiled = yield* fixtureOf("mentions-unprofiled");
      const unprofiledOff = yield* render(unprofiled, { ...defaultRenderOptions, html: false });
      const unprofiledOn = yield* render(unprofiled, { ...defaultRenderOptions, html: true });

      expect(documentToHtml(unprofiledOff)).toBe(documentToHtml(unprofiledOn));
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("never reaches the salt", () =>
    Effect.gen(function* () {
      const source = `A mention <@123456789012345678>.`;
      const profiled = yield* render(`${PROFILE_BLOCK}${source}`);
      const unprofiled = yield* render(source);

      expect(profiled.optionsHash).toBe(unprofiled.optionsHash);
    }),
  );

  it.effect("renders an unprofiled document as the author's literal characters", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("mentions-unprofiled");
      const document = yield* render(source);
      const html = documentToHtml(document);

      expect(html).toContain("&#x3C;@123456789012345678>");
      expect(html).toContain("&#x3C;#987654321098765432>");
      expect(html).toContain("&#x3C;t:1712345678:R>");
      expect(elementsOf(document, "span")).toHaveLength(0);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("carries a record only when something did not expand", () =>
    Effect.gen(function* () {
      const failed = yield* render(`${PROFILE_BLOCK}hi <@123456789012345678>`);
      expect(failed.mentions).toMatchObject({ counts: { offline_export: 1 } });

      const clean = yield* render(`${PROFILE_BLOCK}a custom emoji <:blob:111111111111111111>`);
      expect(clean.mentions).toBeUndefined();

      const noProfile = yield* render("hi <@123456789012345678>");
      expect(noProfile.mentions).toBeUndefined();
    }),
  );

  it.effect("keeps the render's own environment at Digest", () =>
    Effect.gen(function* () {
      // Compile-time: the resolver requirement is captured by `RendererLayer`,
      // so one render needs `Digest.Digest` and nothing else.
      const check = Effect.fnUntraced(function* () {
        const renderer = yield* Renderer;
        const effect: Effect.Effect<DocumentModel, RenderError, Digest.Digest> = renderer.render(
          "# Heading",
          defaultRenderOptions,
        );
        return yield* effect;
      });

      const document = yield* check().pipe(
        Effect.provide(MentionResolverTestLayer(MentionResolverOfflineLayer)),
      );

      expect(document).toBeDefined();
    }),
  );
});
