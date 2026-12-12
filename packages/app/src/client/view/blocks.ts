// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui* is @stability unstable API: the ported block list is the experiment.
/**
 * The ported block list: one wrapper per ordered block, the sanitised tree
 * inside it, and the mention reason React already prints. It reads the wire's
 * own blocks, so it never parses source text.
 *
 * A block that the wire marks as front matter paints nothing, as today; the
 * order, not the map, decides what a reader sees.
 */
import {
  MENTION_ATTR_REASON,
  reasonPhrase,
  type DiagnosticsLevel,
  type WireBlock,
} from "@mdv/core/protocol";
import { Array as Arr } from "effect";
import type { Html } from "effect/ui/html";
import type * as View from "effect/ui/View";

import { readTree } from "../hast-tree.ts";
import { reasonOf } from "../mention-reason.ts";
import type { HastElement } from "../hast-tree.ts";
import type { PreviewState } from "../store.ts";
import { identityOfBlock } from "../block-identity.ts";
import { isParts, nodeParts, type Decoration } from "../mapper.ts";
import { actionCluster, copyLinkControl } from "./actions.ts";
import type { HastNode } from "../hast-tree.ts";

/** The words inside one heading: the name its copy-link control announces. */
const textOf = (node: HastNode): string =>
  node.type === "text" ? node.value : Arr.join(Arr.map(node.children ?? [], textOf), "");

const HEADING_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/**
 * A heading with its own id gains the copy-link control beside it, never inside:
 * the heading's bytes and id stay untouched, and the control is a sibling in the
 * same parent, as today's page paints it.
 */
const withHeadingControl = <Msg>(
  h: Html.H<Msg>,
  node: HastElement,
  element: View.Content<Msg>,
): View.Content<Msg> | readonly View.Content<Msg>[] => {
  const id = node.properties?.["id"];
  if (!HEADING_TAGS.has(node.tagName) || typeof id !== "string") return element;
  return [element, copyLinkControl(h, id, textOf(node))];
};

/**
 * The mention's tooltip anchor, with today's hidden node beside the occurrence.
 * The reveal needs a message and a pointer edge, so the node starts hidden and
 * stays hidden: `docs/effect-ui/divergence-debts.md` records that absence, with
 * the assertion that will price it.
 */
const withMentionReason = <Msg>(
  h: Html.H<Msg>,
  node: HastElement,
  element: View.Content<Msg>,
  level: DiagnosticsLevel,
): View.Content<Msg> => {
  if (level === "off") return element;
  const reason = reasonOf(node.properties?.[MENTION_ATTR_REASON]);
  if (reason === null) return element;
  return h.span.attr("class", "mdv-tooltip-anchor").children(
    element,
    h.span
      .attr("class", "mdv-tooltip")
      .attr("aria-hidden", "true")
      .children(`Not expanded: ${reasonPhrase(reason)}.`),
  );
};

/**
 * One block: its wrapper and its tree. The caller filters front matter, so this
 * function paints what it is handed and has no empty case.
 */
export const blockView = <Msg>(
  h: Html.H<Msg>,
  block: WireBlock,
  level: DiagnosticsLevel,
): View.Content<Msg> => {
  const tree = readTree(block.hast);
  const identity = identityOfBlock(block, level);
  const decorate: Decoration<Msg> = (node, element) => {
    const withControl = withHeadingControl(h, node, element);
    // A heading and its control are two siblings; the mention wrapper only ever
    // wraps one element, and a heading is never a mention occurrence.
    return isParts(withControl) ? withControl : withMentionReason(h, node, withControl, level);
  };
  return (
    h.div
      // The key is the block's identity, read once from the module that states
      // the rule, so a reorder moves this subtree and a patch with the same
      // id, hash and level keeps it.
      .key(`${identity.id}:${identity.hash}:${identity.level}`)
      .attr("data-block-id", identity.id)
      .children(
        ...Arr.flatMap(tree ?? [], (node) => nodeParts(h, node, decorate)),
        // The cluster follows the payload it copies, as today: one chip for a
        // code or table block, and the diagram's own fence name for its source.
        block.kind === "code" || block.kind === "table"
          ? actionCluster(h, block.kind)
          : block.kind === "diagram"
            ? actionCluster(h, "diagram", block.diagram?.syntax)
            : null,
      )
  );
};

/** How one block becomes a node; the list is the only caller in production. */
export type BlockRenderer = <Msg>(
  h: Html.H<Msg>,
  block: WireBlock,
  level: DiagnosticsLevel,
) => View.Content<Msg>;

/**
 * The order decides the list; a block the wire dropped is not painted. Each
 * entry is keyed by the block's id and built lazily, so a one-block patch
 * rebuilds one block and a reorder moves the same subtrees.
 */
export const blocksView = <Msg>(
  h: Html.H<Msg>,
  document: {
    readonly order: PreviewState["order"];
    readonly blocks: PreviewState["blocks"];
    readonly diagnostics: DiagnosticsLevel;
  },
  render: BlockRenderer = blockView,
): readonly View.Content<Msg>[] => {
  const level = document.diagnostics;
  const painted: View.Content<Msg>[] = [];
  for (const id of document.order) {
    const block = document.blocks.get(id);
    if (block === undefined) continue;
    if (block.kind === "frontMatter") continue;
    // `h.lazy` compares these arguments with `===`, and the wire keeps an
    // untouched block's object across a patch, so `sameBlock`'s rule and this
    // cache agree: one changed block, one rebuilt view.
    painted.push(h.lazy(render, block, level));
  }
  return painted;
};
