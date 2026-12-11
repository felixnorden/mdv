/**
 * The patch anchor's arithmetic, apart from the effects that drive it. The
 * ported arm imports these functions and no React module.
 */
import { BlockIdSchema, type BlockId } from "@mdv/core/model";
import { Option, Schema } from "effect";

export type ScrollAnchor = { readonly blockId: BlockId; readonly offset: number };

/**
 * Tops are viewport-relative; the document stays the scroll container. The
 * anchor is the last block at or above the viewport top — the block the reader
 * is looking at.
 */
export const captureAnchor = (input: {
  readonly order: readonly BlockId[];
  readonly offsets: ReadonlyMap<BlockId, number>;
}): ScrollAnchor | null => {
  let anchor: ScrollAnchor | null = null;

  for (const blockId of input.order) {
    const offset = input.offsets.get(blockId);
    if (offset === undefined) continue;
    if (offset <= 0) anchor = { blockId, offset };
  }

  return anchor;
};

/** The scroll correction for a captured anchor, or null when the block is gone. */
export const restoreDelta = (
  anchor: ScrollAnchor,
  offsetsAfter: ReadonlyMap<BlockId, number>,
): number | null => {
  const offset = offsetsAfter.get(anchor.blockId);
  return offset === undefined ? null : offset - anchor.offset;
};

const BLOCK_SELECTOR = "[data-block-id]";
/** A `data-block-id` the page did not brand is skipped, not thrown over. */
const blockIdOf = Schema.decodeOption(BlockIdSchema);

export const offsetsOf = (container: HTMLElement): Map<BlockId, number> => {
  const offsets = new Map<BlockId, number>();

  for (const element of container.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)) {
    const blockId = element.dataset.blockId;
    if (blockId === undefined) continue;
    const id = blockIdOf(blockId);
    if (Option.isNone(id)) continue;
    offsets.set(id.value, element.getBoundingClientRect().top);
  }

  return offsets;
};
