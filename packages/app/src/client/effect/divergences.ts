/**
 * The divergence register's reader and check. An entry may live only if it
 * names what differs, why, and the browser assertion that proves the port still
 * behaves. A missing assertion is the failure the check exists for: without it
 * the entry is an excuse, not a record.
 *
 * The slice author writes entries; the reviewer checks them and never writes
 * one, so the register cannot be widened by the party it protects.
 */

export type Divergence = {
  readonly id: string;
  readonly area: string;
  readonly reason: string;
  readonly assertion: string;
  readonly source: string;
};

export type DivergenceCheck =
  | { readonly ok: true; readonly entries: readonly Divergence[] }
  | {
      readonly ok: false;
      readonly reason: "assertion-missing" | "reason-missing";
      readonly id: string;
    };

const CELLS = 5;

/** One markdown table, read cell by cell. A header or a rule row carries no entry. */
const rowsOf = (markdown: string, cells: number, name: string): readonly (readonly string[])[] =>
  markdown
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim().replaceAll("`", "")),
    )
    .filter((row) => row.every((cell) => !/^-+$/u.test(cell)))
    .filter((row) => row[0] !== "id")
    .map((row) => {
      if (row.length !== cells) {
        throw new Error(`a ${name} row has ${String(row.length)} cells: ${row.join(" | ")}`);
      }
      return row;
    });

/** The register's table, row by row. A header or a rule row carries no entry. */
export const parseDivergences = (markdown: string): readonly Divergence[] =>
  rowsOf(markdown, CELLS, "divergence").map(([id, area, reason, assertion, source]) => ({
    id: id as string,
    area: area as string,
    reason: reason as string,
    assertion: assertion as string,
    source: source as string,
  }));

/** Every entry needs both a reason and an assertion, or the check names it. */
export const divergencesValid = (entries: readonly Divergence[]): DivergenceCheck => {
  for (const entry of entries) {
    if (entry.assertion.length === 0)
      return { ok: false, reason: "assertion-missing", id: entry.id };
    if (entry.reason.length === 0) return { ok: false, reason: "reason-missing", id: entry.id };
  }
  return { ok: true, entries };
};

/** A debt the register cannot price yet: it must name who pays it and how. */
export type DivergenceDebt = {
  readonly id: string;
  readonly differs: string;
  readonly owner: string;
  readonly fixture: string;
  readonly assertion: string;
};

export type DebtsCheck =
  | { readonly ok: true; readonly entries: readonly DivergenceDebt[] }
  | {
      readonly ok: false;
      readonly reason:
        | "owner-missing"
        | "fixture-missing"
        | "assertion-missing"
        | "assertion-not-code";
      readonly id: string;
    };

/** The debts document's table, row by row. */
export const parseDebts = (markdown: string): readonly DivergenceDebt[] =>
  // The scope lines below are a different table with a different shape.
  rowsOf(markdown.split(/^## Scope decisions/mu)[0] ?? "", CELLS, "debt").map(
    ([id, differs, owner, fixture, assertion]) => ({
      id: id as string,
      differs: differs as string,
      owner: owner as string,
      fixture: fixture as string,
      assertion: assertion as string,
    }),
  );

/** A price is a browser assertion, not a sentence about one. */
const PRICE = /^expect\(/u;

/** A debt without an owner, a fixture or a price is an excuse, not a record. */
export const debtsValid = (entries: readonly DivergenceDebt[]): DebtsCheck => {
  for (const entry of entries) {
    if (entry.owner.length === 0) return { ok: false, reason: "owner-missing", id: entry.id };
    if (entry.fixture.length === 0) return { ok: false, reason: "fixture-missing", id: entry.id };
    if (entry.assertion.length === 0)
      return { ok: false, reason: "assertion-missing", id: entry.id };
    if (!PRICE.test(entry.assertion))
      return { ok: false, reason: "assertion-not-code", id: entry.id };
  }
  return { ok: true, entries };
};

/** A scope line: an absence no slice may pay, named with its scope ruling. */
export type ScopeLine = {
  readonly id: string;
  readonly differs: string;
  readonly scope: string;
  readonly assertion: string;
};

/** The scope lines below the debts table, read with their own four columns. */
export const parseScopeLines = (markdown: string): readonly ScopeLine[] => {
  const tail = /^## Scope decisions[\s\S]*$/mu.exec(markdown)?.[0] ?? "";
  return rowsOf(tail, 4, "scope").map(([id, differs, scope, assertion]) => ({
    id: id as string,
    differs: differs as string,
    scope: scope as string,
    assertion: assertion as string,
  }));
};

/** A scope line needs its ruling and a price; the ruling names the plan's line. */
export const scopeLinesValid = (
  entries: readonly ScopeLine[],
):
  | { readonly ok: true; readonly entries: readonly ScopeLine[] }
  | { readonly ok: false; readonly id: string } => {
  for (const entry of entries) {
    if (entry.scope.length === 0) return { ok: false, id: entry.id };
    if (!PRICE.test(entry.assertion)) return { ok: false, id: entry.id };
  }
  return { ok: true, entries };
};
