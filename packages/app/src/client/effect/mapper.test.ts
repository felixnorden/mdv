// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the mapper's fidelity is the experiment.
/**
 * The ported mapper against the React arm's own output. React is imported here
 * as a fixture, never by the ported sources: each case renders the same hast
 * node both ways and compares the tag, the attributes and the text.
 */
import { MENTION_ATTR_REASON, type BlockId } from "@mdv/core/protocol";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Locator, TestHost } from "effect/ui/testing";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import type * as View from "effect/ui/View";

import type { HastElement, HastNode } from "../hast-tree.ts";
import { nodeView } from "./mapper.ts";
import { blockView } from "./view/blocks.ts";
import { reactMarkup, tooltipMarkup } from "./mapper-cases.tsx";

const here = path.dirname(new URL(import.meta.url).pathname);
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

const attrsOf = (node: Locator.Node): Record<string, string> =>
  Object.fromEntries(
    Object.entries(node.attrs ?? {}).filter(([, value]) => value !== undefined) as [
      string,
      string,
    ][],
  );

const mountShape = (
  view: (h: Html.H<typeof Nothing.Type>) => View.Content<typeof Nothing.Type>,
): Promise<{ readonly shape: Shape; readonly text: string; readonly tree: Tree }> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* TestHost.mount(Probe(view), {});
      const mounted = root.container.children?.[0];
      if (mounted === undefined) throw new Error("the mapper painted nothing");
      return {
        shape: { tag: mounted.tag ?? "", attrs: attrsOf(mounted), text: root.text() },
        text: root.text(),
        tree: testNode(mounted) as Tree,
      };
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())) as Effect.Effect<{
      readonly shape: Shape;
      readonly text: string;
      readonly tree: Tree;
    }>,
  );

const portShape = async (node: HastNode): Promise<Shape> =>
  (await mountShape((h) => nodeView(h, node))).shape;

/** One node of either arm, flattened to the same shape for comparison. */
type Tree = {
  readonly tag: string;
  readonly attrs: Record<string, string>;
  readonly children: readonly Tree[];
};

const testNode = (node: TestHost.TestNode): Tree | null => {
  if (node._tag === "Text")
    return node.text.trim() === ""
      ? null
      : { tag: "#text", attrs: { text: node.text }, children: [] };
  return {
    tag: node.tag,
    attrs: Object.fromEntries(
      Object.entries(node.attrs).filter(([, value]) => value !== undefined) as [string, string][],
    ),
    children: node.children.map(testNode).filter((child): child is Tree => child !== null),
  };
};

/** The whole ported subtree, as the host paints it. */
const portTree = (node: HastNode): Promise<Tree> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* TestHost.mount(
        Probe((h) => nodeView(h, node)),
        {},
      );
      const mounted = root.container.children?.[0];
      if (mounted === undefined) throw new Error("the mapper painted nothing");
      return testNode(mounted) as Tree;
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())) as Effect.Effect<Tree>,
  );

/** The same subtree, read from React's own markup with a small tokenizer. */
const reactTree = (node: HastNode): Tree => {
  const markup = reactMarkup(node);
  let index = 0;

  // No entity decoding: the cases below carry no escaped `&`, `<` or `"`.
  const readAttrs = (source: string): Record<string, string> => {
    const attrs: Record<string, string> = {};
    const pattern = /([a-zA-Z-:]+)="([^"]*)"/gu;
    let match = pattern.exec(source);
    while (match !== null) {
      attrs[match[1]] = match[2];
      match = pattern.exec(source);
    }
    return attrs;
  };

  const readNode = (): Tree => {
    if (markup.startsWith("<!--", index)) {
      index = markup.indexOf("-->", index) + 3;
      return readNode();
    }
    if (markup[index] !== "<") {
      const end = markup.indexOf("<", index);
      const value = markup.slice(index, end === -1 ? undefined : end);
      index = end === -1 ? markup.length : end;
      return { tag: "#text", attrs: { text: value }, children: [] };
    }
    const close = markup.indexOf(">", index);
    const open = markup.slice(index + 1, close);
    index = close + 1;
    const selfClosing = open.endsWith("/");
    const space = open.search(/\s/u);
    const tag = (space === -1 ? open : open.slice(0, space)).replace(/\/$/u, "");
    const attrs = readAttrs(space === -1 ? "" : open.slice(space));
    // React 19's image preload is not part of the element under test.
    if (tag === "link") return readNode();
    const children: Tree[] = [];
    if (!selfClosing) {
      while (index < markup.length && !markup.startsWith(`</${tag}>`, index)) {
        children.push(readNode());
      }
      index += `</${tag}>`.length;
    }
    return {
      tag,
      attrs,
      children: children.filter((child) => child.tag !== "#text" || child.attrs.text.trim() !== ""),
    };
  };

  return readNode();
};

/** The React arm's own markup, read back as the same shape. */
const reactShape = (node: HastNode): Shape => {
  const markup = reactMarkup(node);
  // The tag comes from React's own markup, so the demotion is compared, not
  // restated here. React 19 hoists an image preload, so a `<link>` is skipped.
  const open = /<([a-z0-9]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/u.exec(
    markup.replace(/^<link[^>]*>/u, ""),
  );
  if (open === null) throw new Error(`no open tag in ${markup}`);
  const tag = open[1] as string;
  const attrs: Record<string, string> = {};
  const pattern = /([a-zA-Z-:]+)="([^"]*)"/gu;
  let match = pattern.exec(open[2] ?? "");
  while (match !== null) {
    attrs[match[1]] = match[2];
    match = pattern.exec(open[2] ?? "");
  }
  return { tag, attrs, text: markup.replace(/<[^>]*>/gu, "") };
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
  it("maps a paragraph with inline markup to the same tags, attributes and text", async () => {
    const node = element("p", {}, [
      text("Use "),
      element("strong", {}, [text("bold")]),
      text(" and "),
      element("em", {}, [text("italic")]),
      text(", "),
      element("code", {}, [text("spans")]),
      text("."),
    ]);

    const port = await portTree(node);
    const react = reactTree(node);
    expect(port).toEqual(react);
    expect(port.tag).toBe("p");
    expect(port.children.map((child) => child.tag)).toEqual([
      "#text",
      "strong",
      "#text",
      "em",
      "#text",
      "code",
      "#text",
    ]);

    const shape = await portShape(node);
    expect(shape.text).toBe("Use bold and italic, spans.");
  });

  it("drops an event handler and keeps an allow-listed property", async () => {
    const node = element("p", { onclick: "alert(1)", "data-extra": "x", title: "t" }, [text("t")]);

    const port = await portShape(node);
    const react = reactShape(node);

    expect(port.attrs).toEqual(react.attrs);
    expect(port.attrs["onclick"]).toBeUndefined();
    expect(port.attrs["title"]).toBe("t");
  });

  it("demotes a heading and maps a reference the same way", async () => {
    const heading = element("h1", { id: "top" }, [text("Title")]);
    const link = element("a", { href: "notes/other.md", rel: "noreferrer" }, [text("other")]);

    const headingPort = await portTree(heading);
    const headingReact = reactTree(heading);
    expect(headingReact.tag).toBe("h2");
    expect(headingPort).toEqual(headingReact);

    const linkPort = await portShape(link);
    const linkReact = reactShape(link);
    expect(linkPort.attrs["href"]).toBe("/local/notes/other.md");
    expect(linkPort.attrs).toEqual(linkReact.attrs);
  });

  it("keeps Shiki's inline styles and class tokens", async () => {
    const node = element("pre", { class: ["shiki", "mdv-code"], tabindex: "0" }, [
      element("code", {}, [
        element("span", { style: "color:#e06c75;font-style:italic" }, [text("const")]),
      ]),
    ]);

    const port = await portTree(node);
    const react = reactTree(node);
    expect(port).toEqual(react);
    expect(port.attrs["class"]).toBe("shiki mdv-code");
    expect(port.attrs["class"]).toBe(react.attrs["class"]);
    expect(port.attrs["tabindex"]).toBe(react.attrs["tabindex"]);
    // The style sits on the nested span; the whole subtree is compared, so a
    // dropped or re-spelled declaration fails here.
    const span = port.children[0]?.children[0];
    expect(span?.attrs["style"]).toBe("color:#e06c75;font-style:italic");
    expect(span?.attrs["style"]).toBe(react.children[0]?.children[0]?.attrs["style"]);
  });

  it("keeps KaTeX markup, and a void element has no closing tag", async () => {
    const math = element("span", { class: "katex", "aria-hidden": "true" }, [
      element("span", { class: "katex-html" }, [text("x2")]),
    ]);
    const image = element("img", { src: "images/pixel.png", alt: "a pixel" });

    expect(await portTree(math)).toEqual(reactTree(math));
    const mathPort = await portTree(math);
    expect(mathPort.attrs["aria-hidden"]).toBe("true");

    expect(await portTree(image)).toEqual(reactTree(image));
    const imagePort = await portTree(image);
    expect(imagePort.attrs["src"]).toBe("/local/images/pixel.png");
  });

  it("prints a mention's reason in the same tooltip anchor today's page prints", async () => {
    const node = element("span", { [MENTION_ATTR_REASON]: "lookup_failed" }, [text("@nobody")]);

    const block = {
      id: "b1" as BlockId,
      hash: "h1",
      kind: "paragraph" as const,
      range: { startLine: 1, endLine: 1 },
      hast: [node],
    };
    const mounted = await mountShape((h) => blockView(h, block, "summary"));
    const react = tooltipMarkup("lookup_failed", "@nobody");

    expect(react).toContain('class="mdv-tooltip-anchor"');
    expect(react).toContain("Not expanded: ");
    expect(mounted.shape.tag).toBe("div");
    expect(mounted.shape.attrs["data-block-id"]).toBe("b1");
    expect(mounted.text).toContain("@nobody");
    expect(mounted.text).toContain("Not expanded: ");

    // The anchor and the hidden tooltip carry today's own recipe, not just
    // today's sentences.
    expect(mounted.tree.children.map((child) => child.tag)).toEqual(["span"]);
    const anchor = mounted.tree.children[0];
    expect(anchor?.attrs["class"]).toBe("mdv-tooltip-anchor");
    expect(react).toContain('class="mdv-tooltip-anchor"');
    const tooltip = anchor?.children[1];
    expect(tooltip?.attrs["class"]).toBe("mdv-tooltip");
    expect(tooltip?.attrs["aria-hidden"]).toBe("true");
    expect(react).toContain('aria-hidden="true"');
  });
});

describe("the mapper reads a tree, not Markdown", () => {
  const source = readFileSync(path.join(here, "mapper.ts"), "utf8");

  it("imports no parser and no renderer", () => {
    // The view that guards the tree is covered too: it is the module that calls
    // `readTree`, so a second parser would arrive there first.
    for (const file of ["mapper.ts", "view/blocks.ts"]) {
      const text = readFileSync(path.join(here, file), "utf8");
      for (const forbidden of ["@mdv/core/render", "markdown-it", "MarkdownParser"]) {
        expect(text, `${forbidden} in ${file}`).not.toContain(forbidden);
      }
    }
  });

  it("takes its rules from the shared React-free module", () => {
    expect(source).toContain('from "../hast-props.ts"');
    expect(source).toContain('from "../hast-tree.ts"');
  });
});
