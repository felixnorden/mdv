import type { CursorMessage, SessionMessage } from "@mdv/core/protocol";
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { captureAnchor, offsetsOf, restoreDelta, type ScrollAnchor } from "./scroll-anchor.ts";
import {
  handScroll,
  idleSync,
  isRestore,
  noteCursor,
  placement,
  shouldPlace,
} from "./sync-scroll.ts";

// The anchor's arithmetic lives beside this file, React-free; existing callers
// keep importing these names from here.
export { captureAnchor, restoreDelta } from "./scroll-anchor.ts";
export type { ScrollAnchor } from "./scroll-anchor.ts";

/**
 * Capture before a patch and restore after the commit. Native anchoring is
 * disabled in CSS so the browser cannot compete with this correction.
 */
export const useScrollAnchor = (
  container: RefObject<HTMLElement | null>,
  lastSeq: number,
): (() => void) => {
  const pending = useRef<ScrollAnchor | null>(null);
  const firstRender = useRef(true);

  const beginPatch = useCallback(() => {
    const element = container.current;
    if (element === null) return;
    const offsets = offsetsOf(element);
    pending.current = captureAnchor({ order: [...offsets.keys()], offsets });
  }, [container]);

  useLayoutEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }

    const anchor = pending.current;
    pending.current = null;
    const element = container.current;
    if (anchor === null || element === null) return;

    const delta = restoreDelta(anchor, offsetsOf(element));
    if (delta === null || delta === 0) return;
    window.scrollBy(0, delta);
  }, [lastSeq, container]);

  return beginPatch;
};

/**
 * One cursor-driven effect beside the patch anchor. A hand scroll pauses it
 * until the next cursor; the first cursor after a swap restores in one step.
 */
export const useCursorPlacement = (
  container: RefObject<HTMLElement | null>,
  cursor: CursorMessage | null,
  session: SessionMessage | null,
  appliedSeq: number,
): void => {
  const sync = useRef(idleSync);
  const quietUntil = useRef(0);

  useEffect(() => {
    const onScroll = (): void => {
      if (Date.now() < quietUntil.current) return;
      sync.current = handScroll(sync.current);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useLayoutEffect(() => {
    const element = container.current;
    if (element === null || cursor === null || session === null) return;
    if (!shouldPlace(sync.current)) return;

    const target = element.querySelector<HTMLElement>(`[data-block-id="${cursor.blockId}"]`);
    if (target === null) return;

    const rect = target.getBoundingClientRect();
    const result = placement({
      mode: session.scrollMode,
      blockTop: rect.top + window.scrollY,
      blockHeight: rect.height,
      viewportHeight: window.innerHeight,
      fraction: cursor.fraction,
      smooth: session.smoothScroll,
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      seq: cursor.seq,
      appliedSeq,
      restore: isRestore(sync.current, cursor.seq),
    });
    sync.current = noteCursor(sync.current, cursor.seq);
    if (result === null) return;

    // Our own scroll events must not look like a hand scroll.
    quietUntil.current = Date.now() + 600;
    window.scrollTo({ top: result.top, behavior: result.behavior });
  }, [container, cursor, session, appliedSeq]);
};
