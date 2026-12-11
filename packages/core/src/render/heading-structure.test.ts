// @effect-diagnostics asyncFunction:off
import type { Element, ElementContent } from "hast";
import { Array as Arr, Effect, Layer } from "effect";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { collectBlocks, createMarkdownIt } from "./blocks.ts";
import { readFrontMatter } from "./front-matter.ts";
import { CodeHighlighting } from "./highlight.ts";
import { MentionResolver } from "../mention/resolver.ts";
import { defaultRenderOptions } from "./options.ts";
import { Renderer } from "./renderer.ts";
import { rendererTestLayer } from "./test-layer.ts";

const fixture = readFileSync(
  new URL("../../../../fixtures/render-fidelity/heading-structure.md", import.meta.url),
  "utf8",
);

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
  it("the model carries one heading entry per rendered heading with the same ids", async () => {
    const source = "## Same\n\n### Child\n\n## Same\n";
    const document = await Effect.runPromise(
      Effect.gen(function* () {
        const renderer = yield* Renderer;
        return yield* renderer.render(source, defaultRenderOptions);
      }).pipe(
        Effect.provide([
          Renderer.layer.pipe(
            Layer.provide(
              Layer.mergeAll(CodeHighlighting.layer, MentionResolver.layer, rendererTestLayer),
            ),
          ),
          rendererTestLayer,
        ]),
      ),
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
      expect(Arr.filter(rendered, (heading) => heading.properties.id === entry.id)).toHaveLength(1);
    }
  });
  it("demotes the fixture's source h1 to h2 and keeps its slug id", () => {
    const headings = headingsOf(fixture);

    expect(headings[0]?.tagName).toBe("h2");
    expect(headings[0]?.properties.id).toBe("document-head");
  });

  it("does not synthesise the fixture's skipped level", () => {
    const headings = headingsOfBlock(fixture, 2);

    expect(headings).toHaveLength(1);
    expect(headings[0]?.tagName).toBe("h4");
    expect(headings[0]?.properties.id).toBe("skipped-level");
  });

  it("leaves the fixture's h6 at h6 and produces no h7", () => {
    const headings = headingsOfBlock(fixture, 4);

    expect(headings).toHaveLength(1);
    expect(headings[0]?.tagName).toBe("h6");
    expect(headings[0]?.properties.id).toBe("deepest-level");
  });

  it("starts a document without front matter with a heading", () => {
    const blocks = collectBlocks(markdownIt, fixture, defaultRenderOptions);

    expect(readFrontMatter(fixture)).toBeNull();
    expect(blocks[0]?.kind).toBe("heading");
  });

  it("keeps duplicate ids stable across the demotion", () => {
    const headings = headingsOf("## Same\n\n## Same");

    expect(Arr.map(headings, (heading) => heading.tagName)).toEqual(["h3", "h3"]);
    expect(Arr.map(headings, (heading) => heading.properties.id)).toEqual(["same", "same-1"]);
  });
});
