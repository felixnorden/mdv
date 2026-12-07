// @effect-diagnostics unstableApiUsage:off
// effect/ui/testing is @stability unstable API: this module reads the test host's tree.
/**
 * The comparison shape both fidelity tests read: React's static markup and the
 * ported tree are flattened to the same tags, attributes and text, so a
 * difference is a difference a reader could see. Test support only — no ported
 * source imports this module.
 */
import type { TestHost } from "effect/ui/testing";

/** One node of either arm, flattened for comparison. */
export type Tree = {
  readonly tag: string;
  readonly attrs: Record<string, string>;
  readonly children: readonly Tree[];
};

/** The ported arm's own tree, as the test host paints it. */
export const testNode = (node: TestHost.TestNode): Tree | null => {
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

const readAttrs = (source: string): Record<string, string> => {
  const attrs: Record<string, string> = {};
  const pattern = /([a-zA-Z-:]+)="([^"]*)"/gu;
  let match = pattern.exec(source);
  while (match !== null) {
    attrs[match[1] as string] = match[2] as string;
    match = pattern.exec(source);
  }
  return attrs;
};

/**
 * React's markup, read back as the same shape. A small tokenizer: the fixtures
 * carry no escaped `&`, `<` or `"`, so no entity decoding is needed.
 */
export const markupTree = (markup: string): Tree => {
  let index = 0;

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
