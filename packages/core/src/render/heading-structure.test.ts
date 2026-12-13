// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import type { Element, ElementContent } from "hast";
import { Array as Arr, Effect, Layer } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { collectBlocks, createMarkdownIt } from "./blocks.ts";
import { readFrontMatter } from "./front-matter.ts";
import { CodeHighlightingBundledLayer } from "./highlight.ts";
import { MentionResolverOfflineLayer } from "../mention/resolver.ts";
import { defaultRenderOptions } from "./options.ts";
import { Renderer, RendererLayer } from "./renderer.ts";
import { PlatformTestLayer } from "../test-platform.ts";
import { RendererTestLayer } from "./test-layer.ts";

/** The committed heading-structure fixture, four directories above this file. */
const fixtureOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  string,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .readFileString(
      `${import.meta.dirname}/../../../../fixtures/render-fidelity/heading-structure.md`,
    )
    .pipe(Effect.orDie);
});

const markdownIt = createMarkdownIt(defaultRenderOptions);

const collect = (nodes: readonly ElementContent[], tagName: string): Element[] => {
  const found: Element[] = [];
  for (const node of nodes) {
    if (node.type !== "element") continue;
    if (node.tagName === tagName) found.push(node);
    found.push(...collect(node.children, tagName));
  }
  return found;
};

const HEADING_TAGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

/** Every heading element in the document, in document order. */
const headingsOf = (source: string): Element[] => {
  const headings: Element[] = [];
  for (const block of collectBlocks(markdownIt, source, defaultRenderOptions)) {
    if (block.kind !== "heading") continue;
    for (const tagName of HEADING_TAGS) headings.push(...collect(block.hast, tagName));
  }
  return headings;
};

/** The heading elements of one block, by the block's index in the document. */
const headingsOfBlock = (source: string, index: number): Element[] => {
  const block = collectBlocks(markdownIt, source, defaultRenderOptions)[index];
  if (block === undefined || block.kind !== "heading") return [];
  return Arr.flatMap(HEADING_TAGS, (tagName) => collect(block.hast, tagName));
};

describe("heading demotion on the fixture", () => {
  it.effect("the model carries one heading entry per rendered heading with the same ids", () =>
    Effect.gen(function* () {
      const source = "## Same\n\n### Child\n\n## Same\n";
      const document = yield* Effect.gen(function* () {
        const renderer = yield* Renderer;
        return yield* renderer.render(source, defaultRenderOptions);
      }).pipe(
        Effect.provide([
          RendererLayer.pipe(
            Layer.provide(
              Layer.mergeAll(
                CodeHighlightingBundledLayer,
                MentionResolverOfflineLayer,
                RendererTestLayer,
              ),
            ),
          ),
          RendererTestLayer,
        ]),
      );

      const rendered = Arr.flatMap(document.blocks, (block) =>
        Arr.flatMap(HEADING_TAGS, (tagName) => collect(block.hast, tagName)),
      );
      const ids = Arr.map(rendered, (heading) => heading.properties.id);

      expect(Arr.map(document.headings, (entry) => entry.id)).toEqual(ids);
      expect(Arr.map(document.headings, (entry) => entry.sourceLevel)).toEqual([2, 3, 2]);
      expect(new Set(Arr.map(document.headings, (entry) => entry.id)).size).toBe(
        document.headings.length,
      );
      for (const entry of document.headings) {
        expect(Arr.filter(rendered, (heading) => heading.properties.id === entry.id)).toHaveLength(
          1,
        );
      }
    }),
  );

  it.effect("demotes the fixture's source h1 to h2 and keeps its slug id", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureOf();
      const headings = headingsOf(fixture);

      expect(headings[0]?.tagName).toBe("h2");
      expect(headings[0]?.properties.id).toBe("document-head");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("does not synthesise the fixture's skipped level", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureOf();
      const headings = headingsOfBlock(fixture, 2);

      expect(headings).toHaveLength(1);
      expect(headings[0]?.tagName).toBe("h4");
      expect(headings[0]?.properties.id).toBe("skipped-level");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("leaves the fixture's h6 at h6 and produces no h7", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureOf();
      const headings = headingsOfBlock(fixture, 4);

      expect(headings).toHaveLength(1);
      expect(headings[0]?.tagName).toBe("h6");
      expect(headings[0]?.properties.id).toBe("deepest-level");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("starts a document without front matter with a heading", () =>
    Effect.gen(function* () {
      const fixture = yield* fixtureOf();
      const blocks = collectBlocks(markdownIt, fixture, defaultRenderOptions);

      expect(readFrontMatter(fixture)).toBeNull();
      expect(blocks[0]?.kind).toBe("heading");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("keeps duplicate ids stable across the demotion", () => {
    const headings = headingsOf("## Same\n\n## Same");

    expect(Arr.map(headings, (heading) => heading.tagName)).toEqual(["h3", "h3"]);
    expect(Arr.map(headings, (heading) => heading.properties.id)).toEqual(["same", "same-1"]);
  });
});
