/**
 * The identity rule the block list must match, stated once: the same three
 * facts the React comparator reads, the block's id, its hash and the diagnostics
 * level the page paints with.
 *
 * The list itself enforces the rule through `h.lazy`, which compares its
 * arguments with `===`, so it keeps a block whose stored object and level are
 * unchanged. `store.ts`'s patch copies the map and only replaces the blocks an
 * upsert names, which is what makes object identity and id + hash + level agree
 * on the wire. A redundant upsert carrying a fresh, equal block is the one case
 * where they differ: the list rebuilds that block. The tests pin both halves.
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
