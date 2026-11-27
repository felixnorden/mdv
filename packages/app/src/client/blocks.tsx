import type { BlockId, WireBlock } from "@mdv/core/protocol";
import { memo, useRef, type ReactNode } from "react";

import { DiagramRegion } from "./diagram/region.tsx";
import { HastNode, readTree, type HastElement, type HastNode as HastNodeType } from "./hast.tsx";
import { IconButton } from "./system/controls.tsx";
import { AlertIcon, CheckIcon, CopyIcon } from "./system/icons.tsx";

const HEADING_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

const textOf = (node: HastNodeType): string =>
  node.type === "text" ? node.value : (node.children ?? []).map(textOf).join("");

/** An icon-only control: no text, so the name comes from `aria-label` alone.
 * The control is a sibling, so the heading element's bytes and id are untouched. */
const withHeadingControl = (node: HastElement, element: ReactNode): ReactNode => {
  const id = node.properties?.id;
  if (!HEADING_TAGS.has(node.tagName) || typeof id !== "string") return element;

  return (
    <>
      {element}
      <IconButton
        label={`Copy link to ${textOf(node)}`}
        title={`Copy link to ${textOf(node)}`}
        variant="secondary"
        {...{ "data-mdv-copy-link": id }}
      >
        <CopyIcon data-mdv-icon="copy" />
        <CheckIcon data-mdv-icon="check" />
        <AlertIcon data-mdv-icon="alert" />
      </IconButton>
    </>
  );
};

/** Only headings carry a control; links are plain links. */
const decorate = (node: HastElement, element: ReactNode): ReactNode =>
  HEADING_TAGS.has(node.tagName) ? withHeadingControl(node, element) : element;

/** One cluster per block that has a payload; the overlay owns no document space. */
const ActionCluster = ({
  kind,
  syntax,
}: {
  readonly kind: "code" | "table" | "diagram";
  readonly syntax?: string;
}) => {
  const attribute =
    kind === "code"
      ? "data-mdv-copy-code"
      : kind === "table"
        ? "data-mdv-copy-table"
        : "data-mdv-copy-diagram";
  const label =
    kind === "code"
      ? "Copy code"
      : kind === "table"
        ? "Copy table"
        : `Copy ${syntax ?? "diagram"} fence source`;

  return (
    <div data-mdv-actions="true">
      <IconButton label={label} title={label} variant="secondary" {...{ [attribute]: "true" }}>
        <CopyIcon data-mdv-icon="copy" />
        <CheckIcon data-mdv-icon="check" />
        <AlertIcon data-mdv-icon="alert" />
      </IconButton>
    </div>
  );
};

const Block = memo(
  function Block({ block }: { readonly block: WireBlock }) {
    const container = useRef<HTMLDivElement>(null);
    if (block.kind === "frontMatter") return null;
    const tree = readTree(block.hast);
    return (
      <div data-block-id={block.id} ref={container}>
        {tree?.map((node, index) => (
          <HastNode key={index} node={node} decorate={decorate} />
        ))}
        {block.kind === "code" || block.kind === "table" ? (
          <ActionCluster kind={block.kind} />
        ) : null}
        {block.kind === "diagram" ? (
          <ActionCluster kind="diagram" syntax={block.diagram?.syntax} />
        ) : null}
        {block.kind === "diagram" && block.diagram?.coverage === "covered" ? (
          <DiagramRegion block={block} container={container} />
        ) : null}
      </div>
    );
  },
  (previous, next) =>
    previous.block.id === next.block.id && previous.block.hash === next.block.hash,
);

/** One keyed element per ordered block. Front matter is hidden. */
export const BlockList = ({
  order,
  blocks,
}: {
  readonly order: readonly BlockId[];
  readonly blocks: ReadonlyMap<BlockId, WireBlock>;
}) => (
  <>
    {order.map((id) => {
      const block = blocks.get(id);
      return block === undefined ? null : <Block key={id} block={block} />;
    })}
  </>
);
