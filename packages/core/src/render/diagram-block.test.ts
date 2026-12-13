// @effect-diagnostics strictEffectProvide:off
import { Array as Arr, Effect, Layer, String as Str } from "effect";
import type { Element, ElementContent } from "hast";
import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import { sentenceFor } from "../diagram/failures.ts";
import type { Block } from "./document.ts";
import { CodeHighlightingBundledLayer } from "./highlight.ts";
import { MentionResolverOfflineLayer } from "../mention/resolver.ts";
import { defaultRenderOptions } from "./options.ts";
import { Renderer, RendererLayer } from "./renderer.ts";
import { RendererTestLayer } from "./test-layer.ts";

const DiagramBlockLayer = Layer.mergeAll(
  RendererLayer.pipe(
    Layer.provide(
      Layer.mergeAll(CodeHighlightingBundledLayer, MentionResolverOfflineLayer, RendererTestLayer),
    ),
  ),
  RendererTestLayer,
);

/** One render on the diagram layer, as a test body yields it. */
const render = Effect.fnUntraced(function* (source: string) {
  const renderer = yield* Renderer;
  return yield* renderer.render(source, defaultRenderOptions);
}, Effect.provide(DiagramBlockLayer));

const walk = (nodes: readonly ElementContent[]): ElementContent[] =>
  Arr.flatMap(nodes, (node) => (node.type === "element" ? [node, ...walk(node.children)] : [node]));

const elementsOf = (nodes: readonly ElementContent[], tagName?: string): Element[] =>
  Arr.filter(
    walk(nodes),
    (node): node is Element =>
      node.type === "element" && (tagName === undefined || node.tagName === tagName),
  );

const textOf = (nodes: readonly ElementContent[]): string =>
  Arr.join(
    Arr.map(nodes, (node) =>
      node.type === "text" ? node.value : node.type === "element" ? textOf(node.children) : "",
    ),
    "",
  );

const only = (blocks: readonly Block[], index = 0): Block => {
  const block = blocks[index];
  if (block === undefined) throw new Error(`expected block ${index}`);
  return block;
};

const rejected = "```mermaid\n%% just a comment\n```\n";

describe("diagram blocks", () => {
  it.effect("emits a diagram block when the fence declares mermaid", () =>
    Effect.gen(function* () {
      const source = "```mermaid\nflowchart TD\n  A[Start] --> B[Done]\n```\n";
      const body = "flowchart TD\n  A[Start] --> B[Done]\n";

      const block = only((yield* render(source)).blocks);

      expect(block.kind).toBe("diagram");
      expect(block.range).toEqual({ startLine: 1, endLine: 4 });
      expect(block.diagram).toEqual({
        family: "flowchart",
        syntax: "mermaid",
        coverage: "covered",
        source: body,
        translated: body,
      });

      const [region] = elementsOf(block.hast, "div");
      expect(region?.properties).toMatchObject({
        dataMdvDiagram: "flowchart",
        dataMdvDiagramSyntax: "mermaid",
        dataMdvDiagramCoverage: "covered",
      });
      expect(String(region?.properties?.style)).toContain("min-height:");
      expect(region?.children).toHaveLength(2);

      const [skeleton, sourcePre] = region?.children ?? [];
      expect(skeleton).toMatchObject({
        type: "element",
        tagName: "div",
        properties: { dataMdvDiagramState: "pending" },
        children: [],
      });
      expect(sourcePre).toMatchObject({
        type: "element",
        tagName: "pre",
        properties: { hidden: true },
      });
      expect(textOf([sourcePre])).toBe(body);
      expect(Arr.filter(region?.children ?? [], (child) => child.type === "text")).toEqual([]);
    }),
  );

  it.effect("keeps the diagram hash when only an unrelated paragraph changes", () =>
    Effect.gen(function* () {
      const first = "```mermaid\nflowchart TD\n  A --> B\n```\n\nfirst\n";
      const second = "```mermaid\nflowchart TD\n  A --> B\n```\n\nsecond\n";

      const left = yield* render(first);
      const right = yield* render(second);

      expect(only(left.blocks).hash).toBe(only(right.blocks).hash);
      expect(only(left.blocks, 1).hash).not.toBe(only(right.blocks, 1).hash);
    }),
  );

  it.effect("changes the diagram hash when only the fence body changes", () =>
    Effect.gen(function* () {
      const first = "```mermaid\nflowchart TD\n  A --> B\n```\n";
      const second = "```mermaid\nflowchart TD\n  A --> C\n```\n";

      const left = only((yield* render(first)).blocks);
      const right = only((yield* render(second)).blocks);

      expect(left.hash).not.toBe(right.hash);
      expect(left.diagram?.family).toBe(right.diagram?.family);
      expect(left.range).toEqual(right.range);
    }),
  );

  it.effect('emits a diagram block when an unlabelled fence\'s first line is "gantt"', () =>
    Effect.gen(function* () {
      const body = "gantt\n  title A\n  section S\n  T :a, 2024-01-01, 3d\n";
      const source = "```\n" + body + "```\n";

      const block = only((yield* render(source)).blocks);

      expect(block.kind).toBe("diagram");
      expect(block.diagram?.family).toBe("gantt");
      expect(block.diagram?.syntax).toBe("gantt");
      expect(block.diagram?.source).toBe(body);
      expect(block.diagram?.translated).toBe(block.diagram?.source);
    }),
  );

  it.effect("emits a covered diagram block when the fence declares sequence-diagrams", () =>
    Effect.gen(function* () {
      const body = "title T\nA->B: hello\nB-->A: ok\n";
      const block = only((yield* render("```sequence-diagrams\n" + body + "```\n")).blocks);

      expect(block.diagram?.family).toBe("sequence");
      expect(block.diagram?.syntax).toBe("sequence-diagrams");
      expect(Str.startsWith(block.diagram?.translated ?? "", "sequenceDiagram")).toBe(true);
      expect(block.diagram?.source).toBe(body);
      // The header and the three statements map back to fence lines 1, 1, 2, 3.
      expect(block.diagram?.lines).toEqual([1, 1, 2, 3]);
    }),
  );

  it.effect("changes only the diagram's syntax attribute when the picture does not change", () =>
    Effect.gen(function* () {
      const deprecated = "```sequence-diagrams\ntitle T\nA->B: hello\nB-->A: ok\n```\n";
      const twin = "```mermaid\nsequenceDiagram\n  title T\n  A->>B: hello\n  B-->>A: ok\n```\n";

      const left = only((yield* render(deprecated)).blocks);
      const right = only((yield* render(twin)).blocks);

      expect(left.diagram?.translated).toBe(right.diagram?.translated);
      expect(left.hash).not.toBe(right.hash);
    }),
  );

  it.effect("emits a covered flowchart diagram when the fence declares flowchart", () =>
    Effect.gen(function* () {
      const body = "st=>start: Start\nop=>operation: Do\nst->op->e\n";

      const block = only((yield* render("```flowchart\n" + body + "```\n")).blocks);

      expect(block.diagram?.family).toBe("flowchart");
      expect(block.diagram?.syntax).toBe("flowchart");
      expect(Str.startsWith(block.diagram?.translated ?? "", "flowchart TD")).toBe(true);
      expect(block.diagram?.source).toBe(body);
    }),
  );

  it.effect("renders the untranslatable fallback when a statement is outside the subset", () =>
    Effect.gen(function* () {
      const rejectedSource = "```sequence-diagrams\nA->B: hi\nnonsense ::= (((\n```\n";
      const twinSource = "```sequence-diagrams\nA->B: hi\nB-->A: ok\n```\n";

      const block = only((yield* render(rejectedSource)).blocks);
      const twin = only((yield* render(twinSource)).blocks);

      expect(block.diagram?.coverage).toBe("covered");
      const [fallback] = elementsOf(block.hast, "div");
      expect(fallback?.properties).toMatchObject({ dataMdvDiagramFallback: "untranslatable" });
      const line = elementsOf(block.hast, "p")[0];
      expect(textOf([line as ElementContent])).toBe(sentenceFor("untranslatable", 2));
      expect(block.hash).not.toBe(twin.hash);
    }),
  );

  it.effect("renders the fallback body when the fence's family is uncovered", () =>
    Effect.gen(function* () {
      const body = "A -> B\n";
      const block = only((yield* render("```plantuml\n" + body + "```\n")).blocks);

      expect(block.kind).toBe("diagram");
      expect(block.diagram?.coverage).toBe("uncovered");

      const [fallback] = elementsOf(block.hast, "div");
      expect(fallback?.properties).toMatchObject({ dataMdvDiagramFallback: "uncovered" });
      expect(fallback?.properties).not.toHaveProperty("dataMdvReservation");
      expect(fallback?.children).toHaveLength(2);

      const [pre, error] = fallback?.children ?? [];
      expect(pre).toMatchObject({ type: "element", tagName: "pre" });
      expect(String((pre as Element).properties?.class)).toContain("shiki");
      expect(String((pre as Element).properties?.class)).toContain("mdv-roles");
      expect(textOf([pre])).toBe(body);
      expect(textOf([error])).toBe(sentenceFor("uncovered"));
    }),
  );

  it.effect("renders the undrawn sentence when a mermaid body names an undrawn family", () =>
    Effect.gen(function* () {
      const block = only((yield* render("```mermaid\nquadrantChart\n  A: 1, 2\n```\n")).blocks);

      expect(block.diagram?.coverage).toBe("undrawn");
      const [fallback] = elementsOf(block.hast, "div");
      expect(fallback?.properties).toMatchObject({ dataMdvDiagramFallback: "undrawn" });
      expect(fallback?.properties).not.toHaveProperty("dataMdvReservation");

      const error = elementsOf(block.hast, "p")[0];
      expect(textOf([error as ElementContent])).toBe(sentenceFor("undrawn"));
    }),
  );

  it.effect("changes the fallback hash when only the declared syntax changes", () =>
    Effect.gen(function* () {
      const left = only((yield* render("```plantuml\nA -> B\n```\n")).blocks);
      const right = only((yield* render("```chart\nA -> B\n```\n")).blocks);

      expect(left.hash).not.toBe(right.hash);
    }),
  );

  it.effect("renders the fallback body when a mermaid body names no family", () =>
    Effect.gen(function* () {
      const block = only((yield* render(rejected)).blocks);

      expect(block.kind).toBe("diagram");
      expect(block.diagram?.coverage).toBe("uncovered");

      const [fallback] = elementsOf(block.hast, "div");
      expect(fallback?.properties).toMatchObject({ dataMdvDiagramFallback: "uncovered" });
      expect(fallback?.children).toHaveLength(2);

      const [pre, error] = fallback?.children ?? [];
      expect(pre).toMatchObject({ type: "element", tagName: "pre" });
      expect(textOf([pre])).toBe("%% just a comment\n");
      expect(error).toMatchObject({
        type: "element",
        tagName: "p",
        properties: { dataMdvDiagramError: "true" },
      });
      expect(textOf([error])).toBe(sentenceFor("uncovered"));
    }),
  );
});
