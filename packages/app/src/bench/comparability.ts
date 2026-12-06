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
} from "./mapping.ts";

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
  return {
    fixtureFamily: pair.fixtureFamily,
    metricFamily: pair.metricFamily,
    comparable: scope.kind === "port",
    scope: scope.kind === "port" ? `core + ${scope.surfaces[0]}` : "no-port",
    reason: scope.kind === "port" ? "the register selects a ported surface" : scope.detail,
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
