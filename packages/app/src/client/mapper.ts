// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui* is @stability unstable API: the ported block list is the experiment.
/**
 * The ported HAST mapper. It reads the same sanitised tree the React arm reads
 * and paints it with the same rules, taken from the shared React-free module:
 * the allow-list, the reference mapping, the heading demotion and the void
 * elements are one table, so a fidelity gap is a data diff.
 *
 * It never parses Markdown: the tree arrives decoded on the wire.
 */
import { Array as Arr } from "effect";
import type { Html } from "effect/ui/html";
import type * as View from "effect/ui/View";

import type { HastElement, HastNode } from "./hast-tree.ts";
import { VOID_ELEMENTS, domAttributes, renderedTag, withMappedReferences } from "./hast-props.ts";

/**
 * A wrapper a caller puts around one element: the mention tooltip, or the
 * heading's copy-link control. A control that sits *beside* its element returns
 * two nodes, which is why the decoration may hand back a list — a heading and
 * its button are siblings in today's DOM, not a wrapper and a child.
 */
export type Decoration<Msg> = (
  node: HastElement,
  element: View.Content<Msg>,
) => View.Content<Msg> | readonly View.Content<Msg>[];

/**
 * One element: the demoted tag, its allow-listed attributes, and its children
 * unless the tag is void. `decorate` runs last, so a wrapper sees the element
 * the DOM will hold.
 */
export const elementView = <Msg>(
  h: Html.H<Msg>,
  node: HastElement,
  decorate?: Decoration<Msg>,
): View.Content<Msg> | readonly View.Content<Msg>[] => {
  const builder = h
    .el(renderedTag(node.tagName))
    .attrs(domAttributes(withMappedReferences(node.tagName, node.properties ?? {})));
  const element: View.Content<Msg> = VOID_ELEMENTS.has(node.tagName)
    ? builder
    : builder.children(
        ...Arr.flatMap(node.children ?? [], (child) => nodeParts(h, child, decorate)),
      );
  return decorate === undefined ? element : decorate(node, element);
};

/** `Array.isArray` does not narrow a readonly array, so the test is a predicate. */
export const isParts = <Msg>(
  value: View.Content<Msg> | readonly View.Content<Msg>[],
): value is readonly View.Content<Msg>[] => Arr.isArray(value);

/** One node, as the parts it paints: one element, or a control beside it. */
export const nodeParts = <Msg>(
  h: Html.H<Msg>,
  node: HastNode,
  decorate?: Decoration<Msg>,
): readonly View.Content<Msg>[] => {
  if (node.type === "text") return [h.text(node.value)];
  const painted: View.Content<Msg> | readonly View.Content<Msg>[] = elementView(h, node, decorate);
  return isParts(painted) ? painted : [painted];
};

/**
 * One node as a single piece, for a caller that paints a lone element. A
 * decoration that returns siblings is not a single piece, so the first one is
 * what this reads: `nodeParts` is the honest call for a list of children.
 */
export const nodeView = <Msg>(
  h: Html.H<Msg>,
  node: HastNode,
  decorate?: Decoration<Msg>,
): View.Content<Msg> => {
  const [first] = nodeParts(h, node, decorate);
  if (first === undefined) throw new Error("a node painted nothing");
  return first;
};
