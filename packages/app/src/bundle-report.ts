import { Buffer } from "node:buffer";
import { gzipSync } from "node:zlib";

import { Result } from "effect";

/**
 * PF-7's initial-chunk guard, as a pure report. The script builds; this module
 * decides. The renderer's weight lives only in chunks fetched after paint.
 *
 * The page's own recorded figure lives in `bench/entry-closures.json`, written
 * by `check:bundle --record`; a key that the record does not name has no budget.
 */

/** How far past the recorded figure the page may drift before the guard fails. */
export const TOLERANCE_KB = 2;

/** A module that belongs to the renderer, its parser, or the diagram sanitiser. */
const RENDERER =
  /node_modules\/(?:pele|parse5|hast-util-from-html|hast-util-sanitize|hast-util-to-html)\//u;

/**
 * A test file or its runner. The entry is shipped to a browser, so a test module
 * that reaches its closure is weight the page pays for and a seam the build
 * should have cut.
 */
const TEST_MODULE =
  /(?:^|\/)(?:[^/]+\.(?:test|spec)\.[cm]?[jt]sx?|__snapshots__\/|e2e\/|e2e-a11y\/|e2e\/|e2e-arms\/)|node_modules\/(?:vitest|@effect\/vitest|@playwright\/test|playwright)\//u;

export type Chunk = {
  readonly fileName: string;
  readonly isEntry: boolean;
  /** Rollup's input key, which names the entry and carries no content hash. */
  readonly name?: string | undefined;
  /** Static imports only: a dynamic import is its own chunk and not in the closure. */
  readonly imports: readonly string[];
  readonly modules: readonly string[];
  /** The chunk's code, when the caller measured it. */
  readonly code?: string;
};

export type EntryClosure = {
  /** The entry chunk's file name; vite names it after the html input key. */
  readonly entry: string;
  /** The input key, free of the content hash rollup appends. */
  readonly key: string;
  /** The entry and every chunk it imports statically, transitively. */
  readonly chunks: readonly string[];
  /** Every module in the closure, in chunk order. */
  readonly modules: readonly string[];
};

export type BundleReport = {
  readonly initial: readonly string[];
  readonly entries: readonly EntryClosure[];
  readonly chunks: readonly Chunk[];
};

/**
 * A module id that survives a worktree, a machine and the package manager's
 * layout: repo-relative for our sources, `node_modules/...` for a dependency.
 * Without this the recorded closure is a path on the recorder's disk.
 */
export const normaliseModule = (id: string): string => {
  const dependency = id.lastIndexOf("/node_modules/");
  if (dependency !== -1) return id.slice(dependency + 1);

  const app = id.lastIndexOf("/packages/app/");
  if (app !== -1) return id.slice(app + 1);

  const repo = id.lastIndexOf("/packages/");
  if (repo !== -1) return id.slice(repo + 1);

  return id;
};

export const readBundle = (chunks: readonly Chunk[]): BundleReport => {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk] as const));
  const initial = new Set<string>();

  const closureOf = (root: string): string[] => {
    const reached = new Set<string>();
    const visit = (name: string): void => {
      if (reached.has(name)) return;
      const chunk = byName.get(name);
      if (chunk === undefined) return;
      reached.add(name);
      for (const imported of chunk.imports) visit(imported);
    };
    visit(root);
    return [...reached];
  };

  const entries: EntryClosure[] = [];

  for (const chunk of chunks) {
    if (!chunk.isEntry) continue;
    const closure = closureOf(chunk.fileName);
    for (const name of closure) initial.add(name);
    entries.push({
      entry: chunk.fileName,
      key: chunk.name ?? entryKeyOf(chunk.fileName),
      chunks: closure,
      modules: closure.flatMap((name) => byName.get(name)?.modules ?? []).map(normaliseModule),
    });
  }

  return { initial: [...initial], entries, chunks };
};

/** The modules one entry's closure carries. */
export const modulesOf = (report: BundleReport, entry: string): readonly string[] =>
  report.entries.find((candidate) => candidate.entry === entry)?.modules ?? [];

/** Every `entry: module` line whose module matches `pattern`. */
export const closureMatches = (report: BundleReport, pattern: RegExp): readonly string[] =>
  report.entries.flatMap((entry) =>
    entry.modules
      .filter((module) => pattern.test(module))
      .map((module) => `${entry.entry}: ${module}`),
  );

/** React in the page's closure is a page that has not finished moving. */
export const REACT_MODULE = /node_modules\/(?:react|react-dom)\//u;

/** A module, not a byte count: the offending chunk and the offending module. */
export const offendersOf = (report: BundleReport): readonly string[] =>
  report.initial.flatMap((name) => {
    const chunk = report.chunks.find((candidate) => candidate.fileName === name);
    return (chunk?.modules ?? [])
      .filter((module) => RENDERER.test(module))
      .map((module) => `${name}: ${module}`);
  });

/** Every test module an entry ships, as `entry: module`. */
export const testModulesOf = (report: BundleReport): readonly string[] =>
  report.entries.flatMap((entry) =>
    entry.modules
      .filter((module) => TEST_MODULE.test(module))
      .map((module) => `${entry.entry}: ${module}`),
  );

/** The initial closure, gzipped. The script prints it to one decimal place. */
export const gzipKb = (bytes: Uint8Array): number => gzipSync(bytes).length / 1024;

/** Within the budget, or the one sentence that says it is not. */
export type Verdict = Result.Result<true, string>;

export const budgetVerdict = (input: {
  readonly measuredKb: number;
  readonly recordedKb: number;
  readonly toleranceKb?: number;
}): Verdict => {
  const tolerance = input.toleranceKb ?? TOLERANCE_KB;
  return input.measuredKb <= input.recordedKb + tolerance
    ? Result.succeed(true)
    : Result.fail("the entry grew past its budget");
};

/** A recorded budget for the page entry, keyed by the vite html input name. */
export type RecordedEntry = {
  /** The figure measured when the entry was recorded. */
  readonly recordedKb: number;
  /** How far past that figure the guard tolerates. */
  readonly toleranceKb?: number;
  /** The closure recorded with the figure; a changed set fails before a re-record. */
  readonly modules?: readonly string[];
};

export type RecordedEntries = Readonly<Record<string, RecordedEntry>>;

export type EntryFigure = {
  readonly key: string;
  readonly entry: string;
  readonly measuredKb: number;
  readonly limitKb: number;
  readonly within: boolean;
  readonly modules: readonly string[];
};

export type EntryVerdict = {
  readonly ok: boolean;
  readonly figures: readonly EntryFigure[];
  readonly reason: string | null;
};

export const entryKeyOf = (fileName: string): string =>
  fileName.replace(/^.*\//u, "").replace(/-[^-]+\.js$/u, "");

/** The gzipped bytes of one entry's closure, as the script measures it. */
export const closureKb = (report: BundleReport, entry: EntryClosure): number => {
  const byName = new Map(report.chunks.map((chunk) => [chunk.fileName, chunk] as const));
  const code = entry.chunks.map((name) => byName.get(name)?.code ?? "").join("\n");
  return gzipKb(Buffer.from(code));
};

/**
 * Each recorded entry is budgeted on its own: the measured closure against the
 * recorded figure plus the tolerance. A missing entry fails rather than passing
 * by omission.
 */
export const perEntryVerdict = (report: BundleReport, recorded: RecordedEntries): EntryVerdict => {
  const figures: EntryFigure[] = [];
  let reason: string | null = null;

  for (const [key, budget] of Object.entries(recorded)) {
    const closure = report.entries.find((candidate) => candidate.key === key);
    if (closure === undefined) {
      if (reason === null) reason = `${key}: entry missing from the build`;
      continue;
    }

    const measuredKb = closureKb(report, closure);
    const limitKb = budget.recordedKb + (budget.toleranceKb ?? TOLERANCE_KB);
    const within = measuredKb <= limitKb;
    if (!within && reason === null) reason = `${key}: grew past ${limitKb.toFixed(1)} KB`;

    figures.push({
      key,
      entry: closure.entry,
      measuredKb,
      limitKb,
      within,
      modules: closure.modules,
    });
  }

  return { ok: reason === null, figures, reason };
};

export type ClosureChange = {
  readonly changed: boolean;
  readonly added: readonly string[];
  readonly removed: readonly string[];
};

/** A changed closure is a decision, not a tolerance: name what moved. */
export const closureChanged = (report: BundleReport, recorded: RecordedEntries): ClosureChange => {
  const [key, budget] = Object.entries(recorded)[0] ?? [];
  if (key === undefined || budget?.modules === undefined) {
    return { changed: false, added: [], removed: [] };
  }

  const closure = report.entries.find((candidate) => candidate.key === key);
  const recordedSet = new Set(budget.modules);
  const measuredSet = new Set(closure?.modules ?? []);
  const added = [...measuredSet].filter((module) => !recordedSet.has(module)).toSorted();
  const removed = [...recordedSet].filter((module) => !measuredSet.has(module)).toSorted();

  return { changed: added.length > 0 || removed.length > 0, added, removed };
};
