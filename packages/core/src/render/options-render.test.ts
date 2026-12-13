// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Layer } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import type { Element } from "hast";
import { describe, expect } from "vitest";

import type { DocumentModel } from "./document.ts";
import { CodeHighlightingLayer, type HighlighterPort } from "./highlight.ts";
import { MentionResolverOfflineLayer } from "../mention/resolver.ts";
import { defaultRenderOptions, optionsHash, type RenderOptions } from "./options.ts";
import { Renderer, RendererLayer } from "./renderer.ts";
import { PlatformTestLayer } from "../test-platform.ts";
import { RendererTestLayer } from "./test-layer.ts";
import { documentToHtml } from "./to-html.ts";

/** One committed render fixture, four directories above this file. */
const fixtureOf = Effect.fnUntraced(function* (
  name: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .readFileString(`${import.meta.dirname}/../../../../fixtures/render-fidelity/${name}.md`)
    .pipe(Effect.orDie);
});

const preWithText = (code: string): Element => ({
  type: "element",
  tagName: "pre",
  properties: { className: ["shiki"] },
  children: [
    {
      type: "element",
      tagName: "code",
      properties: {},
      children: [{ type: "text", value: code }],
    },
  ],
});

const stubPort: HighlighterPort = {
  codeToHast: (code) => Promise.resolve({ type: "root", children: [preWithText(code)] }),
  getLoadedLanguages: () => ["text"],
  loadLanguage: () => Promise.resolve(),
};

const OptionsRenderLayer = Layer.mergeAll(
  RendererLayer.pipe(
    Layer.provide(
      Layer.mergeAll(
        CodeHighlightingLayer(stubPort),
        MentionResolverOfflineLayer,
        RendererTestLayer,
      ),
    ),
  ),
  RendererTestLayer,
);

const renderIn = Effect.fnUntraced(function* (source: string, options: RenderOptions) {
  const renderer = yield* Renderer;
  return yield* renderer.render(source, options);
});

const render = (source: string, options: RenderOptions = defaultRenderOptions) =>
  renderIn(source, options).pipe(Effect.provide(OptionsRenderLayer));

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

describe("option markup", () => {
  it.effect("changes markup when html changes", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("options-html");
      const off = yield* render(source, { ...defaultRenderOptions, html: false }).pipe(
        Effect.map(documentToHtml),
      );
      const on = yield* render(source).pipe(Effect.map(documentToHtml));

      expect(off).toContain('&#x3C;div class="box">raw block&#x3C;/div>');
      expect(off).toContain("&#x3C;b>bold&#x3C;/b>");
      expect(on).toContain("<div>raw block</div>");
      expect(on).toContain("<b>bold</b>");
      expect({ off, on }).toMatchSnapshot();
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("changes markup when linkify changes", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("options-linkify");
      const off = yield* render(source, { ...defaultRenderOptions, linkify: false }).pipe(
        Effect.map(documentToHtml),
      );
      const on = yield* render(source).pipe(Effect.map(documentToHtml));

      expect(off).not.toContain("<a");
      expect(on).toContain('<a href="https://example.com/path">');
      expect({ off, on }).toMatchSnapshot();
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("changes markup when breaks changes", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("options-breaks");
      const off = yield* render(source, { ...defaultRenderOptions, breaks: false }).pipe(
        Effect.map(documentToHtml),
      );
      const on = yield* render(source, { ...defaultRenderOptions, breaks: true }).pipe(
        Effect.map(documentToHtml),
      );

      expect(off).not.toContain("A soft break ends this line.<br>");
      expect(on).toContain("A soft break ends this line.<br>");
      expect({ off, on }).toMatchSnapshot();
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});

describe("typographer and quotes", () => {
  it.effect("renders typographic replacements only when typographer is on", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("options-typographer");
      const off = yield* render(source, { ...defaultRenderOptions, typographer: false }).pipe(
        Effect.map(documentToHtml),
      );
      const on = yield* render(source, { ...defaultRenderOptions, typographer: true }).pipe(
        Effect.map(documentToHtml),
      );

      for (const literal of ["--", "---", "...", "(c)", '"', "'"]) expect(off).toContain(literal);
      for (const replaced of ["–", "—", "…", "©", "“", "”", "‘", "’"])
        expect(on).toContain(replaced);
      expect({ off, on }).toMatchSnapshot();
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("maps all to the four characters and any four-unit value verbatim", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("options-quotes");
      const all = yield* render(source, {
        ...defaultRenderOptions,
        typographer: true,
        quotes: "all",
      }).pipe(Effect.map(documentToHtml));
      const custom = yield* render(source, {
        ...defaultRenderOptions,
        typographer: true,
        quotes: "«»„‚",
      }).pipe(Effect.map(documentToHtml));

      expect(all).toContain("“Double quotes”");
      expect(all).toContain("‘single quotes’");
      expect(custom).toContain("«Double quotes»");
      expect(custom).toContain("„single quotes‚");
      expect({ all, custom }).toMatchSnapshot();
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("leaves quotes inert while typographer is off", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("options-quotes");
      const all = yield* render(source, { ...defaultRenderOptions, quotes: "all" });
      const custom = yield* render(source, {
        ...defaultRenderOptions,
        quotes: "«»„‚",
      });

      expect(documentToHtml(custom)).toBe(documentToHtml(all));
      // The markup is inert, but `quotes` stays in the salt, so hashes differ by
      // construction. A quotes-only change is therefore a snapshot, by design.
      expect(Arr.map(custom.blocks, (block) => block.hash)).not.toEqual(
        Arr.map(all.blocks, (block) => block.hash),
      );
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});

describe("fallback fence and xhtmlOut", () => {
  it.effect("applies langPrefix on the fallback fence only", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("options-langprefix");
      const language = yield* render(source, {
        ...defaultRenderOptions,
        langPrefix: "language-",
      });
      const lang = yield* render(source, { ...defaultRenderOptions, langPrefix: "lang-" });

      const languageCode = Arr.filter(
        elementsOf(language, "code"),
        (element) => element.properties.className !== undefined,
      );
      const langCode = Arr.filter(
        elementsOf(lang, "code"),
        (element) => element.properties.className !== undefined,
      );
      expect(languageCode).toHaveLength(1);
      expect(langCode).toHaveLength(1);
      expect(languageCode[0]?.properties.className).toEqual(["language-ts"]);
      expect(langCode[0]?.properties.className).toEqual(["lang-ts"]);

      for (const document of [language, lang]) {
        const pres = elementsOf(document, "pre");
        expect(pres).toHaveLength(2);
        expect(pres[0]?.properties.className).toBeUndefined();
        expect(pres[1]?.properties.className).toEqual(["shiki"]);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("renders identical markup and identical hashes for both xhtmlOut values", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("options-xhtml-out");
      const off = yield* render(source, { ...defaultRenderOptions, xhtmlOut: false });
      const on = yield* render(source, { ...defaultRenderOptions, xhtmlOut: true });

      // markdown-it emits `<br />`/`<hr />` when `xhtmlOut` is true, and the
      // equality holds because every inline fragment is re-parsed into HAST and
      // re-serialised before it is hashed.
      expect(documentToHtml(on)).toBe(documentToHtml(off));
      expect(Arr.map(on.blocks, (block) => block.hash)).toEqual(
        Arr.map(off.blocks, (block) => block.hash),
      );
      const expectedHash = yield* optionsHash({ ...defaultRenderOptions, xhtmlOut: true }).pipe(
        Effect.provide(Digest.layerWebCrypto),
      );

      expect(on.optionsHash).toBe(expectedHash);
      expect(on.optionsHash).toBe(off.optionsHash);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
