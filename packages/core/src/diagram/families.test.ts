import { Array as Arr, Option, Order } from "effect";
import { describe, expect, it } from "vitest";

import { classifyFence } from "./classify.ts";
import {
  compareFamilies,
  FAMILY_TABLE,
  LANGUAGES,
  LEADING_LINES,
  type Coverage,
  type Family,
} from "./families.ts";

/**
 * One fence per family, built from the table's own keys: the language row first,
 * then the first leading-line marker. A row without a key fails the test.
 */
type GeneratedFence = { readonly info: string; readonly content: string; readonly syntax: string };

const fenceFor = (family: Family): GeneratedFence | undefined => {
  for (const [language, entry] of LANGUAGES) {
    if (entry.family?.name === family.name) {
      return { info: language, content: "body\n", syntax: language };
    }
  }

  const marker = Option.getOrUndefined(
    Arr.findFirst(LEADING_LINES, (row) => row.family.name === family.name),
  );
  if (marker !== undefined) {
    return { info: "mermaid", content: `${marker.marker}\n`, syntax: "mermaid" };
  }
  return undefined;
};

const rowsOf = (coverage: Coverage): readonly Family[] =>
  Arr.filter(FAMILY_TABLE, (row) => row.coverage === coverage);

describe("FAMILY_TABLE", () => {
  it("classifies every covered row as its own family when its key is built from the table", () => {
    const covered = rowsOf("covered");

    expect(covered).toHaveLength(11);
    // The two baseline syntaxes are proved through their language key.
    expect(
      Arr.sort(
        Arr.map(
          Arr.filter(covered, (row) => fenceFor(row)?.info !== "mermaid"),
          (row) => row.name,
        ),
        Order.String,
      ),
    ).toEqual(["flowchart", "sequence"]);

    for (const row of covered) {
      const key = fenceFor(row);
      expect(key, `${row.name} has a key`).toBeDefined();
      expect(classifyFence({ ...key!, marker: null }), row.name).toEqual({
        family: row.name,
        coverage: "covered",
        syntax: key!.syntax,
      });
    }
  });

  it("classifies every undrawn row as undrawn when its own key is built from the table", () => {
    const undrawn = rowsOf("undrawn");

    expect(undrawn).toHaveLength(22);

    for (const row of undrawn) {
      const key = fenceFor(row);
      expect(key, `${row.name} has a key`).toBeDefined();
      const classification = classifyFence({ ...key!, marker: null });
      expect(classification?.family, row.name).toBe(row.name);
      expect(classification?.coverage, row.name).toBe("undrawn");
    }
  });

  it("classifies every uncovered row as uncovered when its own key is built from the table", () => {
    const uncovered = rowsOf("uncovered");

    expect(Arr.map(uncovered, (row) => row.name)).toEqual(["plantuml", "dot", "graphviz", "chart"]);

    for (const row of uncovered) {
      const key = fenceFor(row);
      expect(key, `${row.name} has a key`).toBeDefined();
      expect(classifyFence({ ...key!, marker: null }), row.name).toEqual({
        family: row.name,
        coverage: "uncovered",
        syntax: key!.info,
      });
    }
  });

  it("holds the four coverage classes the drift check compares", () => {
    expect(FAMILY_TABLE).toHaveLength(37);
  });
});

describe("compareFamilies", () => {
  const rows = (...names: readonly [string, Family["coverage"]][]): Family[] =>
    Arr.map(names, ([name, coverage]) => ({ name, coverage }));

  it("reports no findings when the table and the renderer agree", () => {
    const findings = compareFamilies(
      rows(
        ["er", "covered"],
        ["flowchart", "covered"],
        ["gantt", "covered"],
        ["sequence", "covered"],
      ),
      ["sequence", "gantt", "flowchart", "er"],
    );

    expect(findings).toEqual([]);
  });

  it("reports a missing row when the renderer registers a family the table omits", () => {
    const findings = compareFamilies(rows(["er", "covered"]), ["er", "xychart"]);

    expect(findings).toEqual(['"xychart" is registered but has no table row']);
  });

  it("reports an unregistered covered row", () => {
    const findings = compareFamilies(rows(["chart", "covered"]), []);

    expect(findings).toEqual(['"chart" has a covered row but is not registered']);
  });

  it("reports an unregistered undrawn row", () => {
    const findings = compareFamilies(rows(["railroad", "undrawn"]), []);

    expect(findings).toEqual(['"railroad" has an undrawn row but is not registered']);
  });

  it("ignores an uncovered row the renderer does not register", () => {
    const findings = compareFamilies(rows(["plantuml", "uncovered"]), []);

    expect(findings).toEqual([]);
  });
});
