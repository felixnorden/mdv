import { gzipSync } from "node:zlib";

/**
 * PF-7's initial-chunk guard, as a pure report. The script builds; this module
 * decides. The renderer's weight lives only in chunks fetched after paint.
 *
 * 114.5 KB is the measured initial closure after the mention diagnostics
 * surfaces: the issues card, its count badge, and the hover tooltip. The
 * 111.4 KB figure predates them; before that, 108.8 KB was measured after the
 * page stopped importing the core barrel, and 103.0 KB predated the editor and
 * design surfaces.
 */
export const INITIAL_JS_KB = 114.5;
export const TOLERANCE_KB = 2;

/** A module that belongs to the renderer, its parser, or the diagram sanitiser. */
const RENDERER =
  /node_modules\/(?:pele|parse5|hast-util-from-html|hast-util-sanitize|hast-util-to-html)\//u;

export type Chunk = {
  readonly fileName: string;
  readonly isEntry: boolean;
  /** Static imports only: a dynamic import is its own chunk and not in the closure. */
  readonly imports: readonly string[];
  readonly modules: readonly string[];
};

export type BundleReport = {
  readonly initial: readonly string[];
  readonly chunks: readonly Chunk[];
};

/** The entry and every chunk it imports statically, transitively. */
export const readBundle = (chunks: readonly Chunk[]): BundleReport => {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk] as const));
  const initial = new Set<string>();

  const visit = (name: string): void => {
    if (initial.has(name)) return;
    const chunk = byName.get(name);
    if (chunk === undefined) return;
    initial.add(name);
    for (const imported of chunk.imports) visit(imported);
  };

  for (const chunk of chunks) {
    if (chunk.isEntry) visit(chunk.fileName);
  }

  return { initial: [...initial], chunks };
};

/** A module, not a byte count: the offending chunk and the offending module. */
export const offendersOf = (report: BundleReport): readonly string[] =>
  report.initial.flatMap((name) => {
    const chunk = report.chunks.find((candidate) => candidate.fileName === name);
    return (chunk?.modules ?? [])
      .filter((module) => RENDERER.test(module))
      .map((module) => `${name}: ${module}`);
  });

/** The initial closure, gzipped. The script prints it to one decimal place. */
export const gzipKb = (bytes: Uint8Array): number => gzipSync(bytes).length / 1024;

export type Verdict = { readonly ok: true } | { readonly ok: false; readonly reason: string };

export const budgetVerdict = (input: {
  readonly measuredKb: number;
  readonly recordedKb?: number;
  readonly toleranceKb?: number;
}): Verdict => {
  const recorded = input.recordedKb ?? INITIAL_JS_KB;
  const tolerance = input.toleranceKb ?? TOLERANCE_KB;
  return input.measuredKb <= recorded + tolerance
    ? { ok: true }
    : { ok: false, reason: "initial chunk grew" };
};
