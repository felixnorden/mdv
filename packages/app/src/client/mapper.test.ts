// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off strictEffectProvide:off
// effect/ui* is @stability unstable API: the mapper's fidelity is the experiment.
/**
 * The mapper against the React arm's own output, recorded before that arm was
 * deleted: each case maps the same hast node and compares the tag, the
 * attributes and the text with the markup React produced for it.
 */
import { it } from "@effect/vitest";
import { MENTION_ATTR_REASON, type BlockId } from "@mdv/core/protocol";
import { Array as Arr, Effect, Record as Rec, Schema, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Locator, TestHost } from "effect/ui/testing";
import { describe, expect } from "vitest";

import type * as View from "effect/ui/View";

import { PlatformTestLayer } from "../test-platform.ts";
import type { HastElement, HastNode } from "./hast-tree.ts";
import { nodeView } from "./mapper.ts";
import { blockView } from "./view/blocks.ts";
import { reactMarkup, tooltipMarkup } from "./mapper-golden.ts";
import { markupTree, testNode, type Tree } from "./markup-token.ts";

const Nothing = UiSchema.TaggedEnum({ Nothing: {} });

/** One case mounts one mapped node on the test host and nothing else. */
const Probe = (view: (h: Html.H<typeof Nothing.Type>) => View.Content<typeof Nothing.Type>) =>
  Html.component({
    name: "MapperProbe",
    props: Schema.Struct({}),
    model: Schema.Null,
    message: Nothing,
  }).make({
    init: () => null,
    update: ($) => $,
    view,
  });

type Shape = {
  readonly tag: string;
  readonly attrs: Record<string, string>;
  readonly text: string;
};

type Mounted = { readonly shape: Shape; readonly text: string; readonly tree: Tree };

const attrsOf = (node: Locator.Node): Record<string, string> =>
  Rec.fromEntries(
    Arr.filter(Rec.toEntries(node.attrs ?? {}), ([, value]) => value !== undefined) as [
      string,
      string,
    ][],
  );

const mountShape = (
  view: (h: Html.H<typeof Nothing.Type>) => View.Content<typeof Nothing.Type>,
): Effect.Effect<Mounted> =>
  Effect.gen(function* () {
    const root = yield* TestHost.mount(Probe(view), {});
    const mounted = root.container.children?.[0];
    if (mounted === undefined) throw new Error("the mapper painted nothing");
    return {
      shape: { tag: mounted.tag ?? "", attrs: attrsOf(mounted), text: root.text() },
      text: root.text(),
      tree: testNode(mounted) as Tree,
    };
  }).pipe(Effect.scoped, Effect.provide(TestHost.layer()));

const portShape = (node: HastNode): Effect.Effect<Shape> =>
  Effect.map(
    mountShape((h) => nodeView(h, node)),
    (mounted) => mounted.shape,
  );

/** The whole ported subtree, as the host paints it. */
const portTree = (node: HastNode): Effect.Effect<Tree> =>
  Effect.map(
    mountShape((h) => nodeView(h, node)),
    (mounted) => mounted.tree,
  );

/** The React arm's own markup, read back as the same shape. */
const reactShape = (node: HastNode): Shape => {
  const markup = reactMarkup(node);
  // The tag comes from React's own markup, so the demotion is compared, not
  // restated here. React 19 hoists an image preload, so a `<link>` is skipped.
  const open = /<([a-z0-9]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/u.exec(
    Str.replace(markup, /^<link[^>]*>/u, ""),
  );
  if (open === null) throw new Error(`no open tag in ${markup}`);
  const tag = open[1];
  const attrs: Record<string, string> = {};
  const pattern = /([a-zA-Z-:]+)="([^"]*)"/gu;
  let match = pattern.exec(open[2] ?? "");
  while (match !== null) {
    attrs[match[1]] = match[2];
    match = pattern.exec(open[2] ?? "");
  }
  return { tag, attrs, text: Str.replace(markup, /<[^>]*>/gu, "") };
};

const element = (
  tagName: string,
  properties: Record<string, unknown> = {},
  children: readonly HastNode[] = [],
): HastElement =>
  children.length === 0
    ? { type: "element", tagName, properties }
    : { type: "element", tagName, properties, children };

const text = (value: string): HastNode => ({ type: "text", value });

describe("the mapper against the React arm", () => {
  it.effect("maps a paragraph with inline markup to the same tags, attributes and text", () =>
    Effect.gen(function* () {
      const node = element("p", {}, [
        text("Use "),
        element("strong", {}, [text("bold")]),
        text(" and "),
        element("em", {}, [text("italic")]),
        text(", "),
        element("code", {}, [text("spans")]),
        text("."),
      ]);

      const port = yield* portTree(node);
      const react = markupTree(reactMarkup(node));
      expect(port).toEqual(react);
      expect(port.tag).toBe("p");
      expect(Arr.map(port.children, (child) => child.tag)).toEqual([
        "#text",
        "strong",
        "#text",
        "em",
        "#text",
        "code",
        "#text",
      ]);

      const shape = yield* portShape(node);
      expect(shape.text).toBe("Use bold and italic, spans.");
    }),
  );

  it.effect("drops an event handler and keeps an allow-listed property", () =>
    Effect.gen(function* () {
      const node = element("p", { onclick: "alert(1)", "data-extra": "x", title: "t" }, [
        text("t"),
      ]);

      const port = yield* portShape(node);
      const react = reactShape(node);

      expect(port.attrs).toEqual(react.attrs);
      expect(port.attrs["onclick"]).toBeUndefined();
      expect(port.attrs["title"]).toBe("t");
    }),
  );

  it.effect("demotes a heading and maps a reference the same way", () =>
    Effect.gen(function* () {
      const heading = element("h1", { id: "top" }, [text("Title")]);
      const link = element("a", { href: "notes/other.md", rel: "noreferrer" }, [text("other")]);

      const headingPort = yield* portTree(heading);
      const headingReact = markupTree(reactMarkup(heading));
      expect(headingReact.tag).toBe("h2");
      expect(headingPort).toEqual(headingReact);

      const linkPort = yield* portShape(link);
      const linkReact = reactShape(link);
      expect(linkPort.attrs["href"]).toBe("/local/notes/other.md");
      expect(linkPort.attrs).toEqual(linkReact.attrs);
    }),
  );

  it.effect("keeps Shiki's inline styles and class tokens", () =>
    Effect.gen(function* () {
      const node = element("pre", { class: ["shiki", "mdv-code"], tabindex: "0" }, [
        element("code", {}, [
          element("span", { style: "color:#e06c75;font-style:italic" }, [text("const")]),
        ]),
      ]);

      const port = yield* portTree(node);
      const react = markupTree(reactMarkup(node));
      expect(port).toEqual(react);
      expect(port.attrs["class"]).toBe("shiki mdv-code");
      expect(port.attrs["class"]).toBe(react.attrs["class"]);
      expect(port.attrs["tabindex"]).toBe(react.attrs["tabindex"]);
      // The style sits on the nested span; the whole subtree is compared, so a
      // dropped or re-spelled declaration fails here.
      const span = port.children[0]?.children[0];
      expect(span?.attrs["style"]).toBe("color:#e06c75;font-style:italic");
      expect(span?.attrs["style"]).toBe(react.children[0]?.children[0]?.attrs["style"]);
    }),
  );

  it.effect("keeps KaTeX markup, and a void element has no closing tag", () =>
    Effect.gen(function* () {
      const math = element("span", { class: "katex", "aria-hidden": "true" }, [
        element("span", { class: "katex-html" }, [text("x2")]),
      ]);
      const image = element("img", { src: "images/pixel.png", alt: "a pixel" });

      const mathPort = yield* portTree(math);
      expect(mathPort).toEqual(markupTree(reactMarkup(math)));
      expect(mathPort.attrs["aria-hidden"]).toBe("true");

      const imagePort = yield* portTree(image);
      expect(imagePort).toEqual(markupTree(reactMarkup(image)));
      expect(imagePort.attrs["src"]).toBe("/local/images/pixel.png");
    }),
  );

  it.effect("prints a mention's reason in the same tooltip anchor today's page prints", () =>
    Effect.gen(function* () {
      const node = element("span", { [MENTION_ATTR_REASON]: "lookup_failed" }, [text("@nobody")]);

      const block = {
        id: "b1" as BlockId,
        hash: "h1",
        kind: "paragraph" as const,
        range: { startLine: 1, endLine: 1 },
        hast: [node],
      };
      const mounted = yield* mountShape((h) => blockView(h, block, "summary"));
      const react = tooltipMarkup("lookup_failed", "@nobody");

      expect(react).toContain('class="mdv-tooltip-anchor"');
      expect(react).toContain("Not expanded: ");
      expect(mounted.shape.tag).toBe("div");
      expect(mounted.shape.attrs["data-block-id"]).toBe("b1");
      expect(mounted.text).toContain("@nobody");
      expect(mounted.text).toContain("Not expanded: ");

      // The anchor and the hidden tooltip carry today's own recipe, not just
      // today's sentences.
      expect(Arr.map(mounted.tree.children, (child) => child.tag)).toEqual(["span"]);
      const anchor = mounted.tree.children[0];
      expect(anchor?.attrs["class"]).toBe("mdv-tooltip-anchor");
      expect(react).toContain('class="mdv-tooltip-anchor"');
      const tooltip = anchor?.children[1];
      expect(tooltip?.attrs["class"]).toBe("mdv-tooltip");
      expect(tooltip?.attrs["aria-hidden"]).toBe("true");
      expect(react).toContain('aria-hidden="true"');
    }),
  );
});

describe("the mapper reads a tree, not Markdown", () => {
  it.effect("imports no parser and no renderer", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      // The view that guards the tree is covered too: it is the module that calls
      // `readTree`, so a second parser would arrive there first.
      for (const file of ["mapper.ts", "view/blocks.ts"]) {
        const fileText = yield* fileSystem
          .readFileString(`${import.meta.dirname}/${file}`)
          .pipe(Effect.orDie);
        for (const forbidden of ["@mdv/core/render", "markdown-it", "MarkdownParser"]) {
          expect(fileText, `${forbidden} in ${file}`).not.toContain(forbidden);
        }
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("takes its rules from the shared React-free module", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const source = yield* fileSystem
        .readFileString(`${import.meta.dirname}/mapper.ts`)
        .pipe(Effect.orDie);

      expect(source).toContain('from "./hast-props.ts"');
      expect(source).toContain('from "./hast-tree.ts"');
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
