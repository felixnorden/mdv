// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui/testing is @stability unstable API: this module reads the test host's tree.
/**
 * The comparison shape both fidelity tests read: React's static markup and the
 * ported tree are flattened to the same tags, attributes and text, so a
 * difference is a difference a reader could see. Test support only — no ported
 * source imports this module.
 */
import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";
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
    return Str.trim(node.text) === ""
      ? null
      : { tag: "#text", attrs: { text: node.text }, children: [] };
  return {
    tag: node.tag,
    attrs: Rec.fromEntries(
      Arr.filter(Rec.toEntries(node.attrs), ([, value]) => value !== undefined),
    ),
    children: Arr.filter(
      Arr.map(node.children, testNode),
      (child): child is Tree => child !== null,
    ),
  };
};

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

/**
 * React's markup, read back as the same shape. A small tokenizer: the fixtures
 * carry no escaped `&`, `<` or `"`, so no entity decoding is needed.
 */
export const markupTree = (markup: string): Tree => {
  let index = 0;

  const readNode = (): Tree => {
    if (Str.startsWith(markup, "<!--", index)) {
      index = Option.getOrElse(Str.indexOf(markup, "-->", index), () => -1) + 3;
      return readNode();
    }
    if (markup[index] !== "<") {
      const end = Option.getOrElse(Str.indexOf(markup, "<", index), () => -1);
      const value = Str.slice(markup, index, end === -1 ? undefined : end);
      index = end === -1 ? markup.length : end;
      return { tag: "#text", attrs: { text: value }, children: [] };
    }
    const close = Option.getOrElse(Str.indexOf(markup, ">", index), () => -1);
    const open = Str.slice(markup, index + 1, close);
    index = close + 1;
    const selfClosing = Str.endsWith(open, "/");
    const space = Option.getOrElse(Str.search(open, /\s/u), () => -1);
    const tag = Str.replace(space === -1 ? open : Str.slice(open, 0, space), /\/$/u, "");
    const attrs = readAttrs(space === -1 ? "" : Str.slice(open, space));
    // React 19's image preload is not part of the element under test.
    if (tag === "link") return readNode();
    const children: Tree[] = [];
    if (!selfClosing) {
      while (index < markup.length && !Str.startsWith(markup, `</${tag}>`, index)) {
        children.push(readNode());
      }
      index += `</${tag}>`.length;
    }
    return {
      tag,
      attrs,
      children: Arr.filter(
        children,
        (child) => child.tag !== "#text" || Str.trim(child.attrs.text) !== "",
      ),
    };
  };

  return readNode();
};

/** The attributes that carry an element id, by reference or by name. */
const ID_ATTRS = [
  "id",
  "aria-labelledby",
  "aria-controls",
  "aria-describedby",
  "aria-activedescendant",
] as const;

/**
 * Ids differ between the arms — React generates one per `useId()`, the port
 * names its own — and an id is not something a reader sees. Each distinct value
 * becomes `#<order>`, numbered in document order from the `id` attributes, so a
 * broken relation still shows: a reference to an id no element carries stays
 * unmatched in one arm and matched in the other.
 */
export const normalizeIds = (node: Tree): Tree => {
  const order = new Map<string, string>();
  const collect = (current: Tree): void => {
    const id = current.attrs["id"];
    if (id !== undefined && !order.has(id)) order.set(id, `#${String(order.size + 1)}`);
    Arr.forEach(current.children, collect);
  };
  collect(node);
  const rename = (value: string): string =>
    pipe(
      value,
      Str.split(" "),
      Arr.map((part) => order.get(part) ?? part),
      Arr.join(" "),
    );
  const rewrite = (current: Tree): Tree => ({
    tag: current.tag,
    attrs: Rec.fromEntries(
      Arr.map(Rec.toEntries(current.attrs), ([name, value]): readonly [string, string] =>
        (ID_ATTRS as readonly string[]).includes(name) ? [name, rename(value)] : [name, value],
      ),
    ),
    children: Arr.map(current.children, rewrite),
  });
  return rewrite(node);
};
