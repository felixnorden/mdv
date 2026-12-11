/**
 * The divergence register's reader and check. An entry may live only if it
 * names what differs, why, and the browser assertion that proves the port still
 * behaves. A missing assertion is the failure the check exists for: without it
 * the entry is an excuse, not a record.
 *
 * The slice author writes entries; the reviewer checks them and never writes
 * one, so the register cannot be widened by the party it protects.
 */
import { Array as Arr, Result, String as Str, pipe } from "effect";

export type Divergence = {
  readonly id: string;
  readonly area: string;
  readonly reason: string;
  readonly assertion: string;
  readonly source: string;
};

/** The entry the check refused, and the field it is missing. */
export type DivergenceRefusal = {
  readonly reason: "assertion-missing" | "reason-missing";
  readonly id: string;
};

export type DivergenceCheck = Result.Result<readonly Divergence[], DivergenceRefusal>;

const CELLS = 5;

/** One markdown table, read cell by cell. A header or a rule row carries no entry. */
const rowsOf = (markdown: string, cells: number, name: string): readonly (readonly string[])[] =>
  pipe(
    markdown,
    Str.split("\n"),
    Arr.filter((line) => Str.startsWith(line, "|")),
    Arr.map((line) =>
      pipe(
        line,
        Str.slice(1, -1),
        Str.split("|"),
        Arr.map((cell) => Str.replaceAll(Str.trim(cell), "`", "")),
      ),
    ),
    Arr.filter((row) => Arr.every(row, (cell) => !/^-+$/u.test(cell))),
    Arr.filter((row) => row[0] !== "id"),
    Arr.map((row) => {
      if (row.length !== cells) {
        throw new Error(`a ${name} row has ${String(row.length)} cells: ${Arr.join(row, " | ")}`);
      }
      return row;
    }),
  );

/** The register's table, row by row. A header or a rule row carries no entry. */
export const parseDivergences = (markdown: string): readonly Divergence[] =>
  Arr.map(rowsOf(markdown, CELLS, "divergence"), ([id, area, reason, assertion, source]) => ({
    id: id,
    area: area,
    reason: reason,
    assertion: assertion,
    source: source,
  }));

/** Every entry needs both a reason and an assertion, or the check names it. */
export const divergencesValid = (entries: readonly Divergence[]): DivergenceCheck => {
  for (const entry of entries) {
    if (entry.assertion.length === 0)
      return Result.fail({ reason: "assertion-missing", id: entry.id });
    if (entry.reason.length === 0) return Result.fail({ reason: "reason-missing", id: entry.id });
  }
  return Result.succeed(entries);
};

/** A debt the register cannot price yet: it must name who pays it and how. */
export type DivergenceDebt = {
  readonly id: string;
  readonly differs: string;
  readonly owner: string;
  readonly fixture: string;
  readonly assertion: string;
};

/** The debt the check refused, and the field it is missing. */
export type DebtRefusal = {
  readonly reason: "owner-missing" | "fixture-missing" | "assertion-missing" | "assertion-not-code";
  readonly id: string;
};

export type DebtsCheck = Result.Result<readonly DivergenceDebt[], DebtRefusal>;

/** The debts document's table, row by row. */
export const parseDebts = (markdown: string): readonly DivergenceDebt[] =>
  // The scope lines below are a different table with a different shape.
  Arr.map(
    rowsOf(Str.split(markdown, /^## Scope decisions/mu)[0], CELLS, "debt"),
    ([id, differs, owner, fixture, assertion]) => ({
      id: id,
      differs: differs,
      owner: owner,
      fixture: fixture,
      assertion: assertion,
    }),
  );

/** A price is a browser assertion, not a sentence about one. */
const PRICE = /^expect\(/u;

/** A debt without an owner, a fixture or a price is an excuse, not a record. */
export const debtsValid = (entries: readonly DivergenceDebt[]): DebtsCheck => {
  for (const entry of entries) {
    if (entry.owner.length === 0) return Result.fail({ reason: "owner-missing", id: entry.id });
    if (entry.fixture.length === 0) return Result.fail({ reason: "fixture-missing", id: entry.id });
    if (entry.assertion.length === 0)
      return Result.fail({ reason: "assertion-missing", id: entry.id });
    if (!PRICE.test(entry.assertion))
      return Result.fail({ reason: "assertion-not-code", id: entry.id });
  }
  return Result.succeed(entries);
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
  return Arr.map(rowsOf(tail, 4, "scope"), ([id, differs, scope, assertion]) => ({
    id: id,
    differs: differs,
    scope: scope,
    assertion: assertion,
  }));
};

/** The scope line the check refused: it carries no ruling or no price. */
export type ScopeRefusal = { readonly id: string };

/** The scope lines that hold, or the first one that does not. */
export type ScopeCheck = Result.Result<readonly ScopeLine[], ScopeRefusal>;

/** A scope line needs its ruling and a price; the ruling names the plan's line. */
export const scopeLinesValid = (entries: readonly ScopeLine[]): ScopeCheck => {
  for (const entry of entries) {
    if (entry.scope.length === 0) return Result.fail({ id: entry.id });
    if (!PRICE.test(entry.assertion)) return Result.fail({ id: entry.id });
  }
  return Result.succeed(entries);
};
