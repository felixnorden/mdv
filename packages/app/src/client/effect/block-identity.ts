/**
 * The block list's identity rule, the same three facts the React comparator
 * reads: the block's id, its hash and the diagnostics level the page paints
 * with. A patch that changes none of them keeps the block's subtree; anything
 * else rebuilds it.
 */
import type { BlockId, DiagnosticsLevel, WireBlock } from "@mdv/core/protocol";

export type BlockIdentity = {
  readonly id: BlockId;
  readonly hash: string;
  readonly level: DiagnosticsLevel;
};

/** The three facts, read from one wire block and the page's level. */
export const identityOfBlock = (block: WireBlock, level: DiagnosticsLevel): BlockIdentity => ({
  id: block.id,
  hash: block.hash,
  level,
});

export type IdentityDecision = "keep" | "rebuild";

/**
 * The comparator's decision, stated once. A level change repaints every block
 * because the mention tooltips depend on it; a hash change repaints one.
 */
export const blockIdentity = (previous: BlockIdentity, next: BlockIdentity): IdentityDecision =>
  previous.id === next.id && previous.hash === next.hash && previous.level === next.level
    ? "keep"
    : "rebuild";

/** Whether the two blocks paint the same subtree under this level. */
export const sameBlock = (
  previous: { readonly block: WireBlock; readonly level: DiagnosticsLevel },
  next: { readonly block: WireBlock; readonly level: DiagnosticsLevel },
): boolean =>
  blockIdentity(
    identityOfBlock(previous.block, previous.level),
    identityOfBlock(next.block, next.level),
  ) === "keep";
