/**
 * The test doubles the environment takes: a storage that records its writes and
 * a media query that answers one way, so a test can prove what the page reads
 * and what it writes without a browser.
 */
import { Record as Rec } from "effect";

import type { Environment } from "./environment.ts";

export type MemoryStorage = Storage & {
  readonly writes: readonly (readonly [key: string, value: string | null])[];
};

export const memoryStorage = (initial: Readonly<Record<string, string>> = {}): MemoryStorage => {
  const items = new Map(Rec.toEntries(initial));
  const writes: Array<readonly [string, string | null]> = [];
  return {
    writes,
    get length() {
      return items.size;
    },
    clear: () => {
      for (const key of items.keys()) writes.push([key, null] as const);
      items.clear();
    },
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      writes.push([key, null] as const);
      items.delete(key);
    },
    setItem: (key, value) => {
      writes.push([key, value] as const);
      items.set(key, value);
    },
  };
};

/** A dark-preferring query unless the test says otherwise. */
export const environmentStub = (
  options: {
    readonly session?: Readonly<Record<string, string>>;
    readonly local?: Readonly<Record<string, string>>;
    readonly prefersDark?: boolean;
  } = {},
): Environment => ({
  storage: memoryStorage(options.session),
  persistent: memoryStorage(options.local),
  matchMedia: () => ({ matches: options.prefersDark ?? true }),
});
