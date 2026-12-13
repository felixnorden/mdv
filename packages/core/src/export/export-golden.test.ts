// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Layer, Option, Record as Rec, Result, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import type { DocumentModel } from "../render/document.ts";
import { CodeHighlightingBundledLayer } from "../render/highlight.ts";
import { MentionResolverOfflineLayer } from "../mention/resolver.ts";
import { defaultRenderOptions } from "../render/options.ts";
import { Renderer, RendererLayer, type RenderError } from "../render/renderer.ts";
import { RendererTestLayer } from "../render/test-layer.ts";
import { blockBodyHtml, documentToHtml } from "../render/to-html.ts";
import { buildExportDocument, type ExportBlock } from "./document.ts";
import type { ExportOptions } from "./options.ts";
import { printSurface } from "./print-surface.ts";
import { jsonTextOf, jsonTextPrettyOf } from "../json-text.ts";
import { PlatformTestLayer } from "../test-platform.ts";
import { survivingAddresses } from "./self-contained.ts";

const options: ExportOptions = {
  pageSize: { name: "A4", orientation: null },
  margins: "20mm",
  header: true,
  footer: false,
  toc: false,
  printTheme: "light",
  codeSheets: { light: null, dark: null },
};

const FIXTURES = ["plain", "print-surface"] as const;

const parts = {
  clientCss: "/*client*/",
  tokenCss: "/*tokens*/",
  userCss: [],
  printCss: printSurface(options),
  scripts: {},
};

/** One committed export fixture, four directories above this file. */
const fixtureOf = Effect.fnUntraced(function* (
  name: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .readFileString(`${import.meta.dirname}/../../../../fixtures/export/${name}.md`)
    .pipe(Effect.orDie);
});

const ExportGoldenLayer = Layer.mergeAll(
  RendererLayer.pipe(
    Layer.provide(
      Layer.mergeAll(CodeHighlightingBundledLayer, MentionResolverOfflineLayer, RendererTestLayer),
    ),
  ),
  RendererTestLayer,
);

const render = Effect.fnUntraced(function* (source: string) {
  const renderer = yield* Renderer;
  return yield* renderer.render(source, defaultRenderOptions);
}, Effect.provide(ExportGoldenLayer));

const ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#x27;": "'",
  "&#39;": "'",
};

const withoutTags = Str.replace(/<[^>]*>/gu, " ");
const collapseSpaces = Str.replace(/\s+/gu, " ");

/** The five entities CommonMark emits, in one pass, so `&amp;lt;` decodes once. */
const decodeEntities = (text: string): string =>
  // oxlint-disable-next-line effecttsgo/prefer-effect-string -- the replacer reads the matched entity; Str.replace takes a string replacement
  text.replace(/&(?:amp|lt|gt|quot|#x27|#39);/gu, (entity) => ENTITIES[entity] ?? entity);

/** The readable text of one fragment, whitespace normalised. */
const textOf = (html: string): string =>
  Str.trim(collapseSpaces(decodeEntities(withoutTags(html))));

/** The index a slice starts at, or `-1` when the search text is absent. */
const indexOrMinusOne = Option.getOrElse((): number => -1);

const mainOf = (html: string): string => {
  const opened = /<main\b[^>]*>/u.exec(html);
  const end = indexOrMinusOne(Str.indexOf(html, "</main>"));
  if (opened === null || end < 0) throw new Error("the document has no main landmark");
  return Str.slice(html, opened.index + opened[0].length, end);
};

const BLOCK_TAGS = /<(h[1-6]|p|pre|table|figure|ul|ol|blockquote|nav)\b/gu;

const orderOf = (html: string): readonly string[] =>
  Arr.map([...Str.matchAll(html, BLOCK_TAGS)], (match) => match[1] ?? "");

const pageBoxOf = (css: string): string => /@page \{[^}]*\}/u.exec(css)?.[0] ?? "";

const breakRulesOf = (css: string): readonly string[] =>
  Arr.map(
    [...Str.matchAll(css, / {2}([a-z]+) \{ break-inside: avoid; \}/gu)],
    (match) => match[1] ?? "",
  );

type Clauses = {
  readonly text: string;
  readonly order: readonly string[];
  readonly pageBox: string;
  readonly breakRules: readonly string[];
  readonly addressCount: number;
};

const clausesOf = (html: string): Clauses => ({
  text: textOf(mainOf(html)),
  order: orderOf(mainOf(html)),
  pageBox: pageBoxOf(html),
  breakRules: breakRulesOf(html),
  addressCount: survivingAddresses(html).length,
});

/** The first word that differs, or `null` when the texts agree. */
const firstDifference = (expected: string, actual: string): string | null => {
  if (expected === actual) return null;
  const left = Str.split(expected, " ");
  const right = Str.split(actual, " ");
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    if (left[index] !== right[index]) {
      return `word ${index + 1}: expected ${jsonTextOf(left[index] ?? "") ?? "undefined"}, received ${jsonTextOf(right[index] ?? "") ?? "undefined"}`;
    }
  }
  return "the texts differ";
};

const build = Effect.fnUntraced(function* (): Effect.fn.Return<
  Record<(typeof FIXTURES)[number], { html: string; model: DocumentModel }>,
  RenderError,
  FileSystem.FileSystem
> {
  const built = {} as Record<(typeof FIXTURES)[number], { html: string; model: DocumentModel }>;

  for (const name of FIXTURES) {
    const source = yield* fixtureOf(name);
    const model = yield* render(source);
    const blocks: readonly ExportBlock[] = Arr.filter(
      Arr.map(model.blocks, (entry) => ({ id: entry.hash, html: blockBodyHtml(entry) })),
      (entry) => entry.html !== "",
    );
    const document = buildExportDocument({ model, options, blocks, parts });
    if (Result.isFailure(document))
      throw new Error(`the ${name} fixture was refused: ${document.failure.reason}`);
    built[name] = { html: document.success, model };
  }

  return built;
});

describe("export document golden", () => {
  it.effect("pins the plain document when the model and stub parts are fixed", () =>
    Effect.gen(function* () {
      const built = yield* build();

      yield* Effect.promise(() =>
        expect(built.plain.html).toMatchFileSnapshot("__snapshots__/export-document-plain.html"),
      );
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("pins the four clauses of the print-surface fixture", () =>
    Effect.gen(function* () {
      const built = yield* build();
      const clauses = Rec.fromEntries(
        Arr.map(FIXTURES, (name) => [name, clausesOf(built[name].html)] as const),
      );

      yield* Effect.promise(() =>
        expect(jsonTextPrettyOf(clauses) ?? "").toMatchFileSnapshot(
          "__snapshots__/export-clauses.json",
        ),
      );
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps the preview's own serialisation equal to the clauses' text and order", () =>
    Effect.gen(function* () {
      const built = yield* build();

      for (const name of FIXTURES) {
        const preview = documentToHtml(built[name].model);
        const clauses = clausesOf(built[name].html);

        expect(firstDifference(textOf(preview), clauses.text), `${name} text`).toBeNull();
        expect(orderOf(preview), `${name} order`).toEqual(clauses.order);
        expect(clauses.addressCount).toBe(0);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("fails when the preview's serialisation no longer matches the golden text", () =>
    Effect.gen(function* () {
      const built = yield* build();
      const clauses = clausesOf(built["print-surface"].html);
      const changed = Str.replace(clauses.text, "Print surface", "Print surfacf");

      expect(changed).not.toBe(clauses.text);
      expect(firstDifference(clauses.text, changed)).toContain("surfacf");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
