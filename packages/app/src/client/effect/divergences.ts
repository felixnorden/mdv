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

/** The register's table, row by row. A header or a rule row carries no entry. */
export const parseDivergences = (markdown: string): readonly Divergence[] =>
  markdown
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim().replaceAll("`", "")),
    )
    .filter((cells) => cells.every((cell) => !/^-+$/u.test(cell)))
    .filter((cells) => cells[0] !== "id")
    .map((cells) => {
      if (cells.length !== CELLS) {
        throw new Error(`a divergence row has ${String(cells.length)} cells: ${cells.join(" | ")}`);
      }
      const [id, area, reason, assertion, source] = cells as [
        string,
        string,
        string,
        string,
        string,
      ];
      return { id, area, reason, assertion, source };
    });

/** Every entry needs both a reason and an assertion, or the check names it. */
export const divergencesValid = (entries: readonly Divergence[]): DivergenceCheck => {
  for (const entry of entries) {
    if (entry.assertion.length === 0)
      return { ok: false, reason: "assertion-missing", id: entry.id };
    if (entry.reason.length === 0) return { ok: false, reason: "reason-missing", id: entry.id };
  }
  return { ok: true, entries };
};
