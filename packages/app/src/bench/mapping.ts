// The register is the only place a scope is decided. It is committed before any
// calibration number exists, it fails closed on anything unlisted, and the
// human table and the machine block are asserted equal so they cannot drift.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const SURFACES = ["block-list", "chrome", "outline-rail", "export-sheet"] as const;
export type Surface = (typeof SURFACES)[number];

export const FIXTURE_FAMILIES = [
  "render-1mb",
  "render-100kb",
  "kitchen-sink",
  "pinned-document",
] as const;
export type FixtureFamily = (typeof FIXTURE_FAMILIES)[number];

export const METRIC_FAMILIES = [
  "first-block-paint",
  "gesture-latency",
  "patch-latency",
  "scroll-p95",
  "heap",
] as const;
export type MetricFamily = (typeof METRIC_FAMILIES)[number];

export type Hotspot = {
  readonly fixtureFamily: FixtureFamily;
  readonly metricFamily: MetricFamily;
};

export type RegisterRow =
  | {
      readonly fixtureFamily: FixtureFamily;
      readonly metricFamily: MetricFamily;
      readonly scope: `core + ${Surface}`;
      readonly reason: string;
    }
  | {
      readonly fixtureFamily: FixtureFamily;
      readonly metricFamily: MetricFamily;
      readonly scope: "no-port";
      readonly detail: string;
    };

export type Register = {
  readonly surfaces: readonly Surface[];
  readonly default: { readonly scope: "no-port"; readonly detail: string };
  readonly rows: readonly RegisterRow[];
};

export type Scope =
  | { readonly kind: "port"; readonly core: true; readonly surfaces: readonly [Surface] }
  | {
      readonly kind: "no-port";
      readonly reason: "row-no-port" | "unlisted";
      readonly detail: string;
    };

export class RegisterInvalid extends Error {
  constructor(detail: string) {
    super(`mapping register is invalid: ${detail}`);
    this.name = "RegisterInvalid";
  }
}

const isFixture = (value: unknown): value is FixtureFamily =>
  typeof value === "string" && (FIXTURE_FAMILIES as readonly string[]).includes(value);

const isMetric = (value: unknown): value is MetricFamily =>
  typeof value === "string" && (METRIC_FAMILIES as readonly string[]).includes(value);

const isSurface = (value: unknown): value is Surface =>
  typeof value === "string" && (SURFACES as readonly string[]).includes(value);

const surfaceOf = (scope: string): Surface | null => {
  const match = /^core \+ (\S+)$/u.exec(scope);
  const name = match?.[1];
  return name !== undefined && isSurface(name) ? name : null;
};

const key = (hotspot: Hotspot): string => `${hotspot.fixtureFamily}/${hotspot.metricFamily}`;

/** Parse the fenced machine block out of the register document. */
export const parseRegister = (source: string): Register => {
  const block = /```json\r?\n([\s\S]*?)\r?\n```/u.exec(source);
  if (block?.[1] === undefined) throw new RegisterInvalid("no fenced json block");
  let parsed: unknown;
  try {
    parsed = JSON.parse(block[1]);
  } catch (cause) {
    throw new RegisterInvalid(`json block does not parse: ${String(cause)}`);
  }
  const raw = parsed as {
    surfaces?: unknown;
    default?: { scope?: unknown; detail?: unknown };
    rows?: unknown;
  };
  if (!Array.isArray(raw.surfaces) || !raw.surfaces.every(isSurface)) {
    throw new RegisterInvalid(`surfaces must be a subset of ${SURFACES.join(", ")}`);
  }
  if (raw.default?.scope !== "no-port" || typeof raw.default.detail !== "string") {
    throw new RegisterInvalid("default must be a no-port row with a detail");
  }
  if (!Array.isArray(raw.rows)) throw new RegisterInvalid("rows must be an array");

  const seen = new Set<string>();
  const rows: RegisterRow[] = [];
  for (const entry of raw.rows as readonly Record<string, unknown>[]) {
    const fixtureFamily = entry.fixtureFamily;
    const metricFamily = entry.metricFamily;
    const scope = entry.scope;
    if (!isFixture(fixtureFamily)) {
      throw new RegisterInvalid(`unknown fixture family: ${String(fixtureFamily)}`);
    }
    if (!isMetric(metricFamily)) {
      throw new RegisterInvalid(`unknown metric family: ${String(metricFamily)}`);
    }
    const pair = key({ fixtureFamily, metricFamily });
    if (seen.has(pair)) throw new RegisterInvalid(`duplicate row: ${pair}`);
    seen.add(pair);
    if (typeof scope !== "string") throw new RegisterInvalid(`row ${pair} has no scope`);
    if (scope === "no-port") {
      if (typeof entry.detail !== "string" || entry.detail === "") {
        throw new RegisterInvalid(`row ${pair} is no-port without a detail`);
      }
      rows.push({ fixtureFamily, metricFamily, scope: "no-port", detail: entry.detail });
      continue;
    }
    const surface = surfaceOf(scope);
    if (surface === null) {
      if (scope.startsWith("core + ")) {
        throw new RegisterInvalid(
          `row ${pair} names an unknown surface: ${scope.replace("core + ", "")}; legal: ${SURFACES.join(", ")}`,
        );
      }
      throw new RegisterInvalid(`row ${pair} must be "core + <surface>" or no-port`);
    }
    if (typeof entry.reason !== "string" || entry.reason === "") {
      throw new RegisterInvalid(`row ${pair} is a port without a reason`);
    }
    rows.push({ fixtureFamily, metricFamily, scope: `core + ${surface}`, reason: entry.reason });
  }
  if (rows.length === 0) throw new RegisterInvalid("at least one row is required");

  const register: Register = {
    surfaces: raw.surfaces as readonly Surface[],
    default: { scope: "no-port", detail: raw.default.detail },
    rows,
  };
  assertTableMatches(source, register);
  return register;
};

type TableRow = { readonly fixture: string; readonly metric: string; readonly scope: string };

const tableRows = (source: string): readonly TableRow[] => {
  const rows: TableRow[] = [];
  for (const line of source.split(/\r?\n/u)) {
    if (!line.startsWith("|")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length !== 3) continue;
    const [fixture, metric, scope] = cells as [string, string, string];
    if (fixture === "fixture family" || /^-+$/u.test(fixture.replaceAll(" ", ""))) continue;
    rows.push({ fixture, metric, scope });
  }
  return rows;
};

/** The human table and the machine block must say the same thing. */
const assertTableMatches = (source: string, register: Register): void => {
  const fromTable = new Set<string>();
  let tableDefault = false;
  for (const row of tableRows(source)) {
    if (row.fixture === "(any unlisted pair)") {
      if (row.scope !== "no-port")
        throw new RegisterInvalid("the unlisted default must be no-port");
      tableDefault = true;
      continue;
    }
    fromTable.add(`${row.fixture}/${row.metric}=${row.scope}`);
  }
  const fromJson = new Set(
    register.rows.map((row) => `${key(row)} = ${row.scope}`.replace(" = ", "=")),
  );
  const drift = [
    ...[...fromTable].filter((entry) => !fromJson.has(entry)),
    ...[...fromJson].filter((entry) => !fromTable.has(entry)),
  ];
  if (drift.length > 0) {
    throw new RegisterInvalid(`table and json disagree: ${drift.join("; ")}`);
  }
  if (!tableDefault) throw new RegisterInvalid("the table has no unlisted default row");
};

/** Load the committed register document from the repository. */
export const registerPath = (repo: string): string => resolve(repo, "docs/effect-ui/mapping-v2.md");

export const loadRegister = (repo: string): Register =>
  parseRegister(readFileSync(registerPath(repo), "utf8"));

/** The mechanical selector. A hotspot is a lookup, never a judgement. */
export const scopeFor = (hotspot: Hotspot, register: Register): Scope => {
  const row = register.rows.find(
    (candidate) =>
      candidate.fixtureFamily === hotspot.fixtureFamily &&
      candidate.metricFamily === hotspot.metricFamily,
  );
  if (row === undefined) {
    return { kind: "no-port", reason: "unlisted", detail: register.default.detail };
  }
  if (row.scope === "no-port") {
    return { kind: "no-port", reason: "row-no-port", detail: row.detail };
  }
  const surface = surfaceOf(row.scope);
  if (surface === null) throw new RegisterInvalid(`row ${key(hotspot)} has no surface`);
  return { kind: "port", core: true, surfaces: [surface] };
};

/** Every row of the register resolves, and an unlisted pair resolves to no-port. */
export const resolveEveryRow = (register: Register): readonly string[] => {
  const lines: string[] = [];
  for (const row of register.rows) {
    const scope = scopeFor(
      { fixtureFamily: row.fixtureFamily, metricFamily: row.metricFamily },
      register,
    );
    lines.push(
      `${row.fixtureFamily}/${row.metricFamily} -> ${scope.kind === "port" ? `core + ${scope.surfaces[0]}` : `no-port (${scope.reason})`}`,
    );
  }
  // A pair with no row keeps the fail-closed path on every call. The chrome
  // toggle is listed, so the probe names a pair the register never lists.
  const unlisted = scopeFor({ fixtureFamily: "render-100kb", metricFamily: "heap" }, register);
  if (unlisted.kind !== "no-port" || unlisted.reason !== "unlisted") {
    throw new RegisterInvalid("an unlisted pair did not resolve to no-port");
  }
  lines.push("render-100kb/heap -> no-port (unlisted)");
  return lines;
};
