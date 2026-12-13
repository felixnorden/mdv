// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import {
  Array as Arr,
  Effect,
  Layer,
  Order,
  Path,
  Result,
  Record as Rec,
  Schema,
  String as Str,
} from "effect";
import * as FileSystem from "effect/FileSystem";
import type { Element, ElementContent, Properties } from "hast";
import { describe, expect } from "vitest";

import {
  AUTHORED_SOURCE_PROPERTY,
  PLACEHOLDER_MARKER,
  RESOLVED_PATH_PROPERTY,
  classifyImageSource,
  resolveImageSources,
} from "./assets.ts";
import type { DocumentModel } from "./document.ts";
import { CodeHighlightingLayer, type HighlighterPort } from "./highlight.ts";
import { MentionResolverOfflineLayer } from "../mention/resolver.ts";
import { defaultRenderOptions, type RenderOptions } from "./options.ts";
import { RenderStageSchema, Renderer, RendererLayer } from "./renderer.ts";
import { jsonValueOf } from "../json-text.ts";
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

type PlaceholderContract = {
  readonly marker: { readonly property: string; readonly attribute: string };
  readonly authoredSource: { readonly property: string; readonly attribute: string };
  readonly resolvedPath: { readonly property: string; readonly attribute: string };
  readonly accessibleName: { readonly property: string; readonly attribute: string };
  readonly box: { readonly property: string };
  readonly cases: readonly {
    readonly producer: string;
    readonly source: string;
    readonly resolved: string;
    readonly alt: string;
    readonly width: string;
    readonly height: string;
    readonly expect: { readonly width: string; readonly height: string };
  }[];
};

/** The committed placeholder contract, four directories above this file. */
const contractOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  PlaceholderContract,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem
    .readFileString(`${import.meta.dirname}/../../../../fixtures/placeholder-cases.json`)
    .pipe(Effect.orDie);
  return jsonValueOf(text) as PlaceholderContract;
});

const preWithText = (code: string): Element => ({
  type: "element",
  tagName: "pre",
  properties: { className: ["shiki"] },
  children: [
    { type: "element", tagName: "code", properties: {}, children: [{ type: "text", value: code }] },
  ],
});

const stubPort: HighlighterPort = {
  codeToHast: (code) => Promise.resolve({ type: "root", children: [preWithText(code)] }),
  getLoadedLanguages: () => ["text"],
  loadLanguage: () => Promise.resolve(),
};

const AssetsTestLayer = Layer.mergeAll(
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
  renderIn(source, options).pipe(Effect.provide(AssetsTestLayer));

const elementsOf = (document: DocumentModel, tagName: string): Element[] => {
  const found: Element[] = [];
  const walk = (nodes: readonly ElementContent[]): void => {
    for (const node of nodes) {
      if (node.type !== "element") continue;
      if (node.tagName === tagName) found.push(node);
      walk(node.children);
    }
  };
  for (const block of document.blocks) walk(block.hast);
  return found;
};

const placeholdersOf = (document: DocumentModel): Element[] =>
  Arr.filter(
    elementsOf(document, "span"),
    (element) => element.properties[PLACEHOLDER_MARKER] !== undefined,
  );

const textOf = (element: Element): string =>
  Arr.join(
    Arr.map(element.children, (child) => (child.type === "text" ? child.value : "")),
    "",
  );

/** The POSIX path service as a value: classification is a pure function of it. */
const paths = Effect.runSync(Path.Path.pipe(Effect.provide(Path.layer)));

const stage = (
  nodes: readonly ElementContent[],
  options: Partial<RenderOptions> = {},
): ElementContent[] => resolveImageSources(nodes, { ...defaultRenderOptions, ...options }, paths);

const imageNode = (properties: Properties): Element => ({
  type: "element",
  tagName: "img",
  properties,
  children: [],
});

describe("image classification", () => {
  it("classifies each source form into exactly one outcome", () => {
    const table: readonly {
      readonly source: string;
      readonly options: Partial<RenderOptions>;
      readonly outcome: string;
      readonly reference: string | null;
    }[] = [
      { source: "data:image/png;base64,AAAA", options: {}, outcome: "data", reference: null },
      { source: "images/pixel.png", options: {}, outcome: "relative", reference: null },
      {
        source: "https://example.com/pixel.png",
        options: {},
        outcome: "remote",
        reference: null,
      },
      { source: "//example.com/pixel.png", options: {}, outcome: "remote", reference: null },
      {
        source: "https://example.com/pixel.png",
        options: { allowRemote: false },
        outcome: "placeholder",
        reference: null,
      },
      {
        source: "/tmp/assets/a.png",
        options: { imageRoot: "/tmp/assets" },
        outcome: "rootReference",
        reference: "/image-root/a.png",
      },
      {
        source: "/tmp/other/a.png",
        options: { imageRoot: "/tmp/assets" },
        outcome: "placeholder",
        reference: null,
      },
      {
        source: "/no/such/root/a.png",
        options: { imageRoot: null },
        outcome: "placeholder",
        reference: null,
      },
    ];

    for (const row of table) {
      const classification = classifyImageSource(
        row.source,
        { ...defaultRenderOptions, ...row.options },
        paths,
      );
      expect({ source: row.source, ...classification }).toEqual({
        source: row.source,
        outcome: row.outcome,
        reference: row.reference,
      });
    }
  });

  it.effect("stamps every image with the source the author wrote", () =>
    Effect.gen(function* () {
      for (const name of [
        "images-data",
        "nested/images-relative",
        "images-remote",
        "images-raw-img",
      ]) {
        const source = yield* fixtureOf(name);
        const document = yield* render(source);
        const stamped = [...elementsOf(document, "img"), ...placeholdersOf(document)];
        expect(stamped.length).toBeGreaterThan(0);
        for (const element of stamped) {
          expect(typeof element.properties[AUTHORED_SOURCE_PROPERTY]).toBe("string");
        }
      }

      const rawSource = yield* fixtureOf("images-raw-img");
      const raw = yield* render(rawSource);
      const sources = Arr.map([...elementsOf(raw, "img"), ...placeholdersOf(raw)], (element) =>
        String(element.properties[AUTHORED_SOURCE_PROPERTY]),
      );
      const sorted = (values: readonly string[]): string[] => Arr.sort(values, Order.String);
      expect(sorted(sources)).toEqual(
        sorted([
          "../../images/pixel.png",
          "/tmp/assets/pixel.png",
          "https://example.com/pixel.png",
        ]),
      );
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("rewrites a source inside the configured root and placeholders one outside it", () =>
    Effect.gen(function* () {
      const inside = yield* render("![a](/tmp/assets/a.png)", {
        ...defaultRenderOptions,
        imageRoot: "/tmp/assets",
      });
      const outside = yield* render("![a](/tmp/other/a.png)", {
        ...defaultRenderOptions,
        imageRoot: "/tmp/assets",
      });
      const unset = yield* render("![a](/tmp/assets/a.png)\n\n![b](/tmp/other/a.png)");

      expect(elementsOf(inside, "img")[0]?.properties.src).toBe("/image-root/a.png");
      expect(placeholdersOf(outside)).toHaveLength(1);
      expect(elementsOf(outside, "img")).toHaveLength(0);
      expect(placeholdersOf(unset)).toHaveLength(2);
    }),
  );

  it.effect("turns an unresolvable absolute source into a placeholder with the path", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("images-unresolvable");
      const document = yield* render(source);
      const [placeholder] = placeholdersOf(document);

      expect(placeholdersOf(document)).toHaveLength(2);
      expect(placeholder?.properties.role).toBe("img");
      expect(placeholder?.properties.ariaLabel).toBe("diagram");
      expect(placeholder?.properties[PLACEHOLDER_MARKER]).toBe("");
      expect(placeholder?.properties[AUTHORED_SOURCE_PROPERTY]).toBe("/no/such/root/a.png");
      expect(placeholder?.properties[RESOLVED_PATH_PROPERTY]).toBe("/no/such/root/a.png");
      expect(placeholder === undefined ? null : textOf(placeholder)).toBe("/no/such/root/a.png");
      expect(placeholder?.properties.style).toBe("width:120px;height:80px");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps a percentage box verbatim", () =>
    Effect.gen(function* () {
      const document = yield* render('<img src="/no/such/root/b.png" width="50%" height="auto">');
      const [placeholder] = placeholdersOf(document);

      expect(placeholder?.properties.style).toBe("width:50%;height:auto");
      expect(placeholder?.properties.ariaLabel).toBeUndefined();
    }),
  );

  it.effect("blocks a remote source when the policy is off and passes it when on", () =>
    Effect.gen(function* () {
      const blockedSource = yield* fixtureOf("images-blocked");
      const blocked = yield* render(blockedSource, {
        ...defaultRenderOptions,
        allowRemote: false,
      });
      const allowed = yield* render(blockedSource);

      expect(elementsOf(blocked, "img")).toHaveLength(0);
      const [placeholder] = placeholdersOf(blocked);
      expect(placeholder === undefined ? null : textOf(placeholder)).toBe(
        "https://example.com/blocked.png",
      );

      const [image] = elementsOf(allowed, "img");
      expect(image?.properties.src).toBe("https://example.com/blocked.png");
      expect(image?.properties[AUTHORED_SOURCE_PROPERTY]).toBe("https://example.com/blocked.png");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("passes a data URL through untouched under both policies", () =>
    Effect.gen(function* () {
      const source = yield* fixtureOf("images-data");
      const allowed = yield* render(source);
      const blocked = yield* render(source, { ...defaultRenderOptions, allowRemote: false });

      expect(documentToHtml(blocked)).toBe(documentToHtml(allowed));
      expect(elementsOf(blocked, "img")[0]?.properties.src).toBe(
        elementsOf(allowed, "img")[0]?.properties.src,
      );
      // `allowRemote` stays in the salt, so the block hashes differ by design.
      expect(blocked.blocks[1]?.hash).not.toBe(allowed.blocks[1]?.hash);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("renders the same picture identically as raw HTML and as Markdown", () =>
    Effect.gen(function* () {
      const markdown = yield* render("A picture ![pixel](images/pixel.png) inline");
      const raw = yield* render('A picture <img src="images/pixel.png" alt="pixel"> inline');

      expect(documentToHtml(raw)).toBe(documentToHtml(markdown));
      expect(raw.blocks[0]?.hash).toBe(markdown.blocks[0]?.hash);
    }),
  );

  it.effect("gives a placeholder no request-bearing attribute", () =>
    Effect.gen(function* () {
      const contract = yield* contractOf();
      const requestBearing = new Set([
        "src",
        "srcset",
        "href",
        "poster",
        "data",
        "action",
        "srcDoc",
        "formAction",
      ]);
      const declared = new Set([
        contract.marker.property,
        contract.authoredSource.property,
        contract.resolvedPath.property,
        contract.accessibleName.property,
        "role",
        contract.box.property,
      ]);

      for (const example of Arr.filter(contract.cases, (entry) => entry.producer === "core")) {
        const [placeholder] = stage([
          imageNode({
            src: example.source,
            alt: example.alt,
            width: example.width,
            height: example.height,
          }),
        ]);
        if (placeholder === undefined || placeholder.type !== "element") throw new Error("no node");
        for (const [name, value] of Rec.toEntries(placeholder.properties)) {
          expect(declared.has(name)).toBe(true);
          expect(requestBearing.has(name)).toBe(false);
          expect(Str.startsWith(String(value), "http:")).toBe(false);
          expect(Str.startsWith(String(value), "//")).toBe(false);
        }
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("cannot resurrect a source the gate dropped", () =>
    Effect.gen(function* () {
      const document = yield* render(
        '<img src="javascript:alert(1)">\n\n<img src="data:text/html,x">',
      );
      const html = documentToHtml(document);

      expect(elementsOf(document, "img")).toHaveLength(0);
      expect(placeholdersOf(document)).toHaveLength(0);
      expect(html).not.toContain("data-mdv-source");
      expect(html).not.toContain("javascript:");
      expect(html).not.toContain("data:text/html");
    }),
  );
});

describe("asset stage failure", () => {
  it("rejects an image source that is not a string", () => {
    const malformed = [imageNode({ src: 42 as unknown as string })];

    expect(() => stage(malformed)).toThrow(/image source is not a string/u);
  });

  it("drops an image the gate emptied and names the stage", () => {
    expect(stage([imageNode({})])).toEqual([]);
    expect(Result.getOrThrow(Schema.decodeResult(RenderStageSchema)("assets"))).toBe("assets");
  });
});
