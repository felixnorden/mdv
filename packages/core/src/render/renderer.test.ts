// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { assert, it, layer } from "@effect/vitest";
import { Array as Arr, Effect, Layer, String as Str } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import type { Element } from "hast";
import { describe, expect } from "vitest";

import { collectBlocks, createMarkdownIt } from "./blocks.ts";
import { documentToHtml } from "./to-html.ts";
import { readFrontMatter } from "./front-matter.ts";
import {
  CodeHighlightingBundledLayer,
  CodeHighlightingLayer,
  type HighlighterPort,
} from "./highlight.ts";
import { MentionResolverOfflineLayer } from "../mention/resolver.ts";
import { defaultRenderOptions, optionsHash } from "./options.ts";
import { Renderer, RendererLayer, RenderError } from "./renderer.ts";
import { RendererTestLayer } from "./test-layer.ts";
import type { DocumentModel } from "./document.ts";
import { PlatformTestLayer } from "../test-platform.ts";

/** The committed kitchen-sink fixture, four directories above this file. */
const kitchenSinkOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  string,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .readFileString(`${import.meta.dirname}/../../../../fixtures/kitchen-sink.md`)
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

const stubPort = (overrides: Partial<HighlighterPort> = {}): HighlighterPort => ({
  codeToHast: (code) => Promise.resolve({ type: "root", children: [preWithText(code)] }),
  getLoadedLanguages: () => ["text"],
  loadLanguage: () => Promise.resolve(),
  ...overrides,
});

const RendererControlLayer = (port: HighlighterPort = stubPort()) =>
  Layer.mergeAll(
    RendererLayer.pipe(
      Layer.provide(
        Layer.mergeAll(CodeHighlightingLayer(port), MentionResolverOfflineLayer, RendererTestLayer),
      ),
    ),
    RendererTestLayer,
  );

const preloadState: { loaded: string[]; loads: string[][] } = { loaded: [], loads: [] };
const preloadPort = stubPort({
  getLoadedLanguages: () => preloadState.loaded,
  loadLanguage: (...langs) => {
    preloadState.loads.push([...langs]);
    preloadState.loaded.push(...langs);
    return Promise.resolve();
  },
});

const RendererRealLayer = Layer.mergeAll(
  RendererLayer.pipe(
    Layer.provide(
      Layer.mergeAll(CodeHighlightingBundledLayer, MentionResolverOfflineLayer, RendererTestLayer),
    ),
  ),
  RendererTestLayer,
);

/** A digest double that records every call and answers one fixed hex. */
const recordingDigest = (hex = "0123456789abcdef" + Str.repeat("f", 48)) => {
  const calls: Array<{ readonly algorithm: Digest.Algorithm; readonly data: Uint8Array }> = [];
  const service = Digest.Digest.of({
    digest: Effect.fn("Digest.Digest.digest")(function* () {
      return yield* Effect.succeed(new Uint8Array());
    }),
    digestHex: Effect.fn("Digest.Digest.digestHex")(function* (algorithm, data) {
      calls.push({ algorithm, data });
      return yield* Effect.succeed(hex);
    }),
  });

  return { calls, hex, layer: Layer.succeed(Digest.Digest, service) };
};

const render = Effect.fnUntraced(function* (source: string, options = defaultRenderOptions) {
  const renderer = yield* Renderer;
  return yield* renderer.render(source, options);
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

layer(RendererControlLayer())("renderer with a stub highlighter", (tests) => {
  tests.effect("returns one block per top-level block with kind, range, and hash", () =>
    Effect.gen(function* () {
      const kitchenSink = yield* kitchenSinkOf().pipe(Effect.provide(PlatformTestLayer));
      const document = yield* render(kitchenSink);
      const body = readFrontMatter(kitchenSink)?.body ?? kitchenSink;
      const skeletons = collectBlocks(
        createMarkdownIt(defaultRenderOptions),
        body,
        defaultRenderOptions,
      );
      const lineCount = Str.split(kitchenSink, "\n").length;

      assert.strictEqual(document.blocks.length, skeletons.length + 1);
      for (const block of document.blocks) {
        assert.isAtMost(block.range.endLine, lineCount);
        assert.isAtLeast(block.range.startLine, 1);
        assert.match(block.hash, /^[0-9a-f]{16}$/);
      }
    }),
  );

  tests.effect("hides front matter as the first block and uses its title", () =>
    Effect.gen(function* () {
      const source = "---\ntitle: Kitchen Sink\ntags: [a]\n---\n# Heading";
      const document = yield* render(source);

      assert.strictEqual(document.title, "Kitchen Sink");
      assert.strictEqual(document.blocks[0]?.kind, "frontMatter");
      assert.deepStrictEqual(document.blocks[0]?.range, { startLine: 1, endLine: 4 });
    }),
  );

  tests.effect("leaves the title null when there is no front matter", () =>
    Effect.gen(function* () {
      const document = yield* render("# Heading");

      assert.isNull(document.title);
      assert.strictEqual(document.blocks[0]?.kind, "heading");
    }),
  );

  tests.effect("puts the option hash on the document", () =>
    Effect.gen(function* () {
      const kitchenSink = yield* kitchenSinkOf().pipe(Effect.provide(PlatformTestLayer));
      const document = yield* render(kitchenSink);
      const expected = yield* optionsHash(defaultRenderOptions);

      assert.strictEqual(document.optionsHash, expected);
    }),
  );

  tests.effect("changes only the edited block's hash", () =>
    Effect.gen(function* () {
      const kitchenSink = yield* kitchenSinkOf().pipe(Effect.provide(PlatformTestLayer));
      const before = yield* render(kitchenSink);
      const after = yield* render(
        Str.replace(kitchenSink, "A paragraph with", "A changed paragraph with"),
      );

      assert.strictEqual(after.blocks.length, before.blocks.length);
      const changed = Arr.filter(
        before.blocks,
        (block, index) => block.hash !== after.blocks[index]?.hash,
      );
      assert.strictEqual(changed.length, 1);
      assert.deepStrictEqual(
        Arr.map(after.blocks, (block) => block.range),
        Arr.map(before.blocks, (block) => block.range),
      );
    }),
  );

  tests.effect("changes only the TOC and heading blocks when a heading's text changes", () =>
    Effect.gen(function* () {
      const before = yield* render("${toc}\n\nA paragraph.\n\n# Alpha");
      const after = yield* render("${toc}\n\nA paragraph.\n\n# Beta");

      assert.deepStrictEqual(
        Arr.map(after.blocks, (block) => block.kind),
        Arr.map(before.blocks, (block) => block.kind),
      );
      assert.notStrictEqual(after.blocks[0]?.hash, before.blocks[0]?.hash);
      assert.strictEqual(after.blocks[1]?.hash, before.blocks[1]?.hash);
      assert.notStrictEqual(after.blocks[2]?.hash, before.blocks[2]?.hash);
    }),
  );

  tests.effect("renders an inline math paragraph with kind paragraph", () =>
    Effect.gen(function* () {
      const document = yield* render("text $E = mc^2$ end");

      assert.strictEqual(document.blocks.length, 1);
      assert.strictEqual(document.blocks[0]?.kind, "paragraph");
      assert.match(document.blocks[0]?.hash ?? "", /^[0-9a-f]{16}$/);
      assert.isAtLeast(elementsOf(document, "math").length, 1);
    }),
  );

  tests.effect("renders a footnote section as one block of kind footnote", () =>
    Effect.gen(function* () {
      const document = yield* render("A[^a].\n\n[^a]: text\n");

      assert.strictEqual(document.blocks.length, 2);
      assert.strictEqual(document.blocks[1]?.kind, "footnote");
      assert.match(document.blocks[1]?.hash ?? "", /^[0-9a-f]{16}$/);
    }),
  );

  tests.effect("sanitizes raw HTML without merging neighbouring blocks", () =>
    Effect.gen(function* () {
      const document = yield* render('<div class="open">\n\nafter');

      assert.strictEqual(document.blocks.length, 2);
      assert.strictEqual(document.blocks[1]?.kind, "paragraph");
      assert.strictEqual(elementsOf(document, "p").length, 1);
    }),
  );

  tests.effect("renders a math block with kind math and a KaTeX subtree", () =>
    Effect.gen(function* () {
      const document = yield* render("$$\nx=1\n$$");

      assert.strictEqual(document.blocks.length, 1);
      assert.strictEqual(document.blocks[0]?.kind, "math");
      assert.match(document.blocks[0]?.hash ?? "", /^[0-9a-f]{16}$/);
      assert.isAtLeast(elementsOf(document, "math").length, 1);
    }),
  );

  tests.effect("sanitizes inline raw HTML inside a paragraph", () =>
    Effect.gen(function* () {
      const document = yield* render('a <script>alert(1)</script> <b onclick="x()">bold</b> c');

      assert.strictEqual(document.blocks.length, 1);
      assert.strictEqual(elementsOf(document, "script").length, 0);
      assert.strictEqual(elementsOf(document, "b").length, 1);
      assert.isUndefined(elementsOf(document, "b")[0]?.properties.onclick);
      assert.strictEqual(Str.includes(documentToHtml(document), "bold"), true);
    }),
  );
});

layer(RendererControlLayer())("renderer with a recording digest", (tests) => {
  tests.effect("asks the digest service once for the salt and once per block", () =>
    Effect.gen(function* () {
      const recording = recordingDigest();
      const document = yield* render("---\ntitle: T\n---\n# One\n\nA paragraph.").pipe(
        Effect.provide(recording.layer),
      );

      assert.strictEqual(recording.calls.length, document.blocks.length + 1);
      for (const call of recording.calls) {
        assert.strictEqual(call.algorithm.name, "SHA-256");
      }
      assert.strictEqual(document.optionsHash, Str.slice(recording.hex, 0, 16));
      for (const block of document.blocks) {
        assert.strictEqual(block.hash, Str.slice(recording.hex, 0, 16));
      }
    }),
  );
});

layer(RendererControlLayer(preloadPort))("renderer preload", (tests) => {
  tests.effect("preloads each unique fence language once", () =>
    Effect.gen(function* () {
      preloadState.loaded.length = 0;
      preloadState.loads.length = 0;
      const source = Arr.join(
        ["```ts", "a", "```", "", "```json", "{}", "```", "", "```ts", "b", "```"],
        "\n",
      );

      const document = yield* render(source);

      expect(preloadState.loads).toEqual([["typescript", "json"]]);
      assert.strictEqual(document.blocks.length, 3);
    }),
  );
});

layer(RendererRealLayer)("renderer with the real highlighter", (tests) => {
  tests.effect("falls back to plain text for an unknown fence language", () =>
    Effect.gen(function* () {
      const document = yield* render("```notalang\nplain text fallback\n```");
      const html = documentToHtml(document);

      assert.strictEqual(document.blocks[0]?.kind, "code");
      assert.strictEqual(elementsOf(document, "pre").length, 1);
      assert.include(html, "plain text fallback");
    }),
  );
});

layer(
  RendererControlLayer(
    stubPort({
      codeToHast: () => Promise.reject(new Error("boom")),
    }),
  ),
)("renderer with a failing highlighter", (tests) => {
  tests.effect("reports a highlighter failure as RenderError with the stage and line", () =>
    Effect.gen(function* () {
      const source = Arr.join(["one", "", "two", "", "three", "", "```ts", "x", "```"], "\n");
      const error = yield* Effect.flip(render(source));

      assert.instanceOf(error, RenderError);
      assert.strictEqual(error.stage, "highlight");
      assert.strictEqual(error.line, 7);
      assert.isAbove(error.message.length, 0);
    }),
  );
});

describe("kitchen-sink snapshot", () => {
  it.effect("pins the blocks and the rendered HTML", () =>
    Effect.gen(function* () {
      const kitchenSink = yield* kitchenSinkOf();
      const document = yield* render(kitchenSink).pipe(Effect.provide(RendererRealLayer));

      expect(document.blocks).toMatchSnapshot();
      yield* Effect.promise(() =>
        expect(documentToHtml(document)).toMatchFileSnapshot("__snapshots__/kitchen-sink.html"),
      );
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
