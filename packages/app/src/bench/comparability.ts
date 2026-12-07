// The one bridge between the committed register and the readings a run may
// judge. A path is comparable when the register selects a surface for that
// fixture and metric; the scope is named with the judgement, so the summary
// says which paths compete and which were never in the contest.
import {
  scopeFor,
  type FixtureFamily,
  type Hotspot,
  type MetricFamily,
  type Register,
  type Surface,
} from "./mapping.ts";

/**
 * The surfaces the ported arm actually paints. It is a record, not a guess: a
 * surface enters here in the slice that lands it, with that slice's verdict.
 *
 *   block-list    slice 13, `docs/effect-ui/rollout.md`
 *   chrome        slice 15c-15e, `docs/effect-ui/rollout.md`
 *   outline-rail  slice 16, `docs/effect-ui/slice-16-outline-rail.md`
 *   export-sheet  slice 17, `docs/effect-ui/slice-17-export-sheet.md`
 *
 * The order is the register's, so the record reads as a subset of it. A surface
 * leaves only with its region, which is the deletion slice's business.
 */
export const LANDED_SURFACES: readonly Surface[] = [
  "block-list",
  "chrome",
  "outline-rail",
  "export-sheet",
];

/** The register row's own scope text; a port judgement always has a row. */
const rowScope = (pair: Hotspot, register: Register): string => {
  const row = register.rows.find(
    (candidate) =>
      candidate.fixtureFamily === pair.fixtureFamily &&
      candidate.metricFamily === pair.metricFamily,
  );
  if (row === undefined)
    throw new Error(`no register row for ${pair.fixtureFamily}/${pair.metricFamily}`);
  return row.scope;
};

export type PathJudgement = {
  readonly fixtureFamily: FixtureFamily;
  readonly metricFamily: MetricFamily;
  /** True when only a port row can be judged on this path. */
  readonly comparable: boolean;
  /** The register's own scope spelling, or `no-port`. */
  readonly scope: string;
  readonly reason: string;
};

/** One pair, judged by the register and nothing else. */
export const judgePath = (pair: Hotspot, register: Register): PathJudgement => {
  const scope = scopeFor(pair, register);
  if (scope.kind !== "port") {
    return {
      fixtureFamily: pair.fixtureFamily,
      metricFamily: pair.metricFamily,
      comparable: false,
      scope: "no-port",
      reason: scope.detail,
    };
  }
  const surface = scope.surfaces[0];
  if (surface === undefined)
    throw new Error(`row ${pair.fixtureFamily}/${pair.metricFamily} names no surface`);
  const landed = LANDED_SURFACES.includes(surface);
  return {
    fixtureFamily: pair.fixtureFamily,
    metricFamily: pair.metricFamily,
    comparable: landed,
    // The register's own spelling, not a second projection of it.
    scope: rowScope(pair, register),
    reason: landed
      ? `the register selects ${surface} and that surface has landed`
      : `the register selects ${surface}, which has not landed`,
  };
};

/**
 * Every pair the register names, split into what competes and what does not.
 * A pair absent from the register is not listed: the register fails closed on
 * it, so there is nothing to judge and nothing to compare.
 */
export const judgeRegister = (
  register: Register,
): { readonly judged: readonly PathJudgement[]; readonly skipped: readonly PathJudgement[] } => {
  const all = register.rows.map((row) => judgePath(row, register));
  return {
    judged: all.filter((entry) => entry.comparable),
    skipped: all.filter((entry) => !entry.comparable),
  };
};

/** The engine's `portable` predicate, derived from the same judgement. */
export const portableByRegister =
  (register: Register) =>
  (pair: Hotspot): boolean =>
    judgePath(pair, register).comparable;
