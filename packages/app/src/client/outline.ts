import { useEffect, useState } from "react";

import type { OutlineEntry } from "./outline-derive.ts";
import { watchOutline } from "./outline-live.ts";

// The derivation lives beside this file, React-free; existing callers keep
// importing these names from here.
export { activeOutlineId, outlineOf } from "./outline-derive.ts";
export type { OutlineEntry, OutlinePosition } from "./outline-derive.ts";
// The live-layout half lives in `outline-live.ts`; a rail click is its scroll.
export { scrollToHeading } from "./outline-live.ts";

/**
 * The hook over the shared watcher: the measurement still happens on the live
 * layout, and React only holds its latest answer. The initial value matches the
 * watcher's immediate reading, so an outline that never renders a second frame
 * still names its first row.
 */
export const useOutlineActive = (entries: readonly OutlineEntry[]): string | null => {
  const [active, setActive] = useState<string | null>(entries[0]?.id ?? null);

  useEffect(() => watchOutline(entries, setActive), [entries]);

  return active;
};
