/**
 * The bundle figures a verdict is judged on, read from the record
 * `check-bundle --record` writes. The record holds one entry per build; the
 * verdict needs the React entry's size and the ported entry's size, and only two
 * real measurements are a figure.
 */
export type BundleFigures = { readonly reactKb: number; readonly effectKb: number };

type Entry = { readonly recordedKb?: unknown };

/** `null`, a string or a zero is no measurement; only a finite positive number is. */
const sizeOf = (entry: Entry | undefined): number | undefined => {
  const value = entry?.recordedKb;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
};

export const bundleFigures = (recorded: unknown): BundleFigures | undefined => {
  if (typeof recorded !== "object" || recorded === null) return undefined;
  const entries = recorded as { readonly index?: Entry; readonly effect?: Entry };
  const reactKb = sizeOf(entries.index);
  const effectKb = sizeOf(entries.effect);
  if (reactKb === undefined || effectKb === undefined) return undefined;
  return { reactKb, effectKb };
};
