// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the ported block list is the experiment.
/**
 * The ported HAST mapper. It reads the same sanitised tree the React arm reads
 * and paints it with the same rules, taken from the shared React-free module:
 * the allow-list, the reference mapping, the heading demotion and the void
 * elements are one table, so a fidelity gap is a data diff.
 *
 * It never parses Markdown: the tree arrives decoded on the wire.
 */
import type { Html } from "effect/ui/html";
import type * as View from "effect/ui/View";

import type { HastElement, HastNode } from "../hast-tree.ts";
import { VOID_ELEMENTS, domAttributes, renderedTag, withMappedReferences } from "../hast-props.ts";

/** A wrapper a caller puts around one element: the mention tooltip, a heading control. */
export type Decoration<Msg> = (node: HastElement, element: View.Content<Msg>) => View.Content<Msg>;

/**
 * One element: the demoted tag, its allow-listed attributes, and its children
 * unless the tag is void. `decorate` runs last, so a wrapper sees the element
 * the DOM will hold.
 */
export const elementView = <Msg>(
  h: Html.H<Msg>,
  node: HastElement,
  decorate?: Decoration<Msg>,
): View.Content<Msg> => {
  const builder = h
    .el(renderedTag(node.tagName))
    .attrs(domAttributes(withMappedReferences(node.tagName, node.properties ?? {})));
  const element: View.Content<Msg> = VOID_ELEMENTS.has(node.tagName)
    ? builder
    : builder.children(...(node.children ?? []).map((child) => nodeView(h, child, decorate)));
  return decorate === undefined ? element : decorate(node, element);
};

/** One node: a text child is a text node, so no element wrapper is invented. */
export const nodeView = <Msg>(
  h: Html.H<Msg>,
  node: HastNode,
  decorate?: Decoration<Msg>,
): View.Content<Msg> =>
  node.type === "text" ? h.text(node.value) : elementView(h, node, decorate);
