import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { configClassOf, configKeys, type ConfigKey } from "./declaration.ts";

const requirementsPath = fileURLToPath(
  new URL("../../../../docs/requirements.md", import.meta.url),
);

type KeyRow = {
  readonly key: string;
  readonly default: unknown;
  readonly container: boolean;
  readonly vimName: string;
};

const sectionOf = (text: string, heading: string, next: string): string => {
  const start = text.indexOf(heading);
  const end = text.indexOf(next);
  if (start < 0 || end <= start) throw new Error(`missing section ${heading}`);
  return text.slice(start, end);
};

const tableRows = (section: string): readonly (readonly string[])[] => {
  const lines = section
    .split("\n")
    .filter((line) => line.trimStart().startsWith("|"))
    .slice(2);
  return lines.map((line) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim()),
  );
};

/** A §5 cell is readable only when it is one code span. */
const codeOf = (cell: string): string => {
  const match = /^`(.*)`$/.exec(cell);
  if (match === null) throw new Error(`unreadable documentation cell: ${cell}`);
  return match[1] ?? "";
};

const unquote = (value: string): string => {
  const match = /^"(.*)"$/s.exec(value);
  return match === null ? value : (match[1] ?? "");
};

const parseDefaultCell = (cell: string): unknown => {
  const inner = codeOf(cell);
  if (inner === "nil" || inner === "null") return null;
  if (inner === "true") return true;
  if (inner === "false") return false;
  if (inner === "{}") return {};
  if (inner === "[]") return [];
  if (/^-?\d+(\.\d+)?$/.test(inner)) return Number(inner);
  if (inner.startsWith("{")) {
    const body = inner.slice(1, -1).trim();
    if (body === "") return [];
    return body
      .split(",")
      .map((value) => unquote(value.trim()))
      .filter((value) => value !== "");
  }
  if (inner.startsWith('"')) return JSON.parse(inner) as unknown;
  return inner;
};

const parseKeyRows = (text: string): readonly KeyRow[] => {
  const topLevel = tableRows(sectionOf(text, "### 5.1 Top-level options", "### 5.2"));
  const preview = tableRows(sectionOf(text, "### 5.2 `g:mkdp_preview_options` keys", "### 5.3"));
  const added = tableRows(sectionOf(text, "### 5.3 New settings", "### 5.4"));
  const vim = tableRows(sectionOf(text, "### 5.4 Vim variable names", "## 6."));

  const documented = [
    ...topLevel.map((cells) => ({
      key: codeOf(cells[1] ?? ""),
      default: parseDefaultCell(cells[2] ?? ""),
    })),
    ...preview.map((cells) => ({
      key: codeOf(cells[1] ?? ""),
      default: parseDefaultCell(cells[2] ?? ""),
    })),
    ...added.map((cells) => ({
      key: codeOf(cells[0] ?? ""),
      default: parseDefaultCell(cells[1] ?? ""),
    })),
  ];
  const vimNames = new Map(
    vim.map((cells) => [codeOf(cells[0] ?? ""), codeOf(cells[1] ?? "")] as const),
  );

  return documented.map((row) => {
    const vimName = vimNames.get(row.key);
    if (vimName === undefined) throw new Error(`no Vim name documented for ${row.key}`);
    return {
      key: row.key,
      default: row.default,
      container: row.key === "preview.options",
      vimName,
    };
  });
};

const sameValue = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

const compareKeyTables = (rows: readonly KeyRow[], declared: readonly ConfigKey[]): string[] => {
  const failures: string[] = [];
  const byName = new Map(declared.map((entry) => [entry.name, entry]));
  const seen = new Set<string>();

  for (const row of rows) {
    seen.add(row.key);
    const entry = byName.get(row.key);

    if (entry === undefined) {
      failures.push(`documented and not declared: ${row.key}`);
      continue;
    }

    if (entry.container) {
      if (!sameValue(row.default, {})) {
        failures.push(
          `container ${row.key} is documented with a value ${JSON.stringify(row.default)}`,
        );
      }
    } else if (!sameValue(row.default, entry.default)) {
      failures.push(
        `default for ${row.key}: declared ${JSON.stringify(entry.default)}, documented ${JSON.stringify(row.default)}`,
      );
    }

    if (row.vimName !== entry.vimName) {
      failures.push(
        `Vim name for ${row.key}: declared ${entry.vimName}, documented ${row.vimName}`,
      );
    }
  }

  for (const entry of declared) {
    if (!seen.has(entry.name)) failures.push(`declared and not documented: ${entry.name}`);
  }

  return failures;
};

const realRows = (): readonly KeyRow[] => parseKeyRows(readFileSync(requirementsPath, "utf8"));

/** The six §1.1 status tables, each ending where the next section starts. */
const STATUS_SECTIONS = [
  ["### Done", "### Configuration keys"],
  ["### Narrowed", "### Measured"],
  ["### Measured", "### Miss"],
  ["### Miss", "### Partial"],
  ["### Partial", "### Not started"],
  ["### Not started", "## 2. Baseline analysis"],
] as const;

const REQUIREMENT_ID = /^\|\s*([A-Z]{2,3}-\d+)\s*\|/u;
const ID_TOKEN = /\b([A-Z]{2,3}-\d+)\b/gu;

/** A §1.1 status row's first cell is the id the row implements. */
const statusIds = (text: string): ReadonlySet<string> => {
  const ids = new Set<string>();
  for (const [heading, next] of STATUS_SECTIONS) {
    for (const line of sectionOf(text, heading, next).split("\n")) {
      const found = REQUIREMENT_ID.exec(line.trim());
      if (found?.[1] !== undefined) ids.add(found[1]);
    }
  }
  return ids;
};

/** Every requirement id §5.3 or §5.4 names, in any cell of a table row. */
const citedIds = (text: string): ReadonlySet<string> => {
  const ids = new Set<string>();
  for (const section of [
    sectionOf(text, "### 5.3 New settings", "### 5.4"),
    sectionOf(text, "### 5.4 Vim variable names", "## 6."),
  ]) {
    for (const line of section.split("\n")) {
      if (!line.trimStart().startsWith("|")) continue;
      for (const match of line.matchAll(ID_TOKEN)) ids.add(match[1] ?? "");
    }
  }
  return ids;
};

/** A cited id without a §1.1 status row is a claim with no record. */
const missingRequirementRows = (text: string): readonly string[] => {
  const documented = statusIds(text);
  return [...citedIds(text)].filter((id) => !documented.has(id)).toSorted();
};

const replaced = (
  rows: readonly KeyRow[],
  key: string,
  patch: Partial<KeyRow>,
): readonly KeyRow[] => rows.map((row) => (row.key === key ? { ...row, ...patch } : row));

/** EVERY §5 key is in the class table, and its class cell is the declaration's. */
type ClassRow = {
  readonly key: string;
  readonly class: string;
  readonly disposition: string;
};

const classRows = (text: string): readonly ClassRow[] =>
  tableRows(sectionOf(text, "### Configuration keys", "### Narrowed")).map((cells) => ({
    key: codeOf(cells[0] ?? ""),
    class: cells[1] ?? "",
    disposition: cells[2] ?? "",
  }));

describe("§1.1 configuration class table", () => {
  it("states every key's class as the declaration does", () => {
    const rows = classRows(readFileSync(requirementsPath, "utf8"));

    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.class, row.key).toBe(configClassOf(row.key) ?? "container");
    }
  });

  it("states each appearance row's disposition from its class", () => {
    const rows = classRows(readFileSync(requirementsPath, "utf8"));
    const appearance = rows.filter((row) => /^theme\.(?:page|code)_(?:light|dark)$/u.test(row.key));

    expect(appearance.map((row) => row.key)).toEqual([
      "theme.code_dark",
      "theme.code_light",
      "theme.page_dark",
      "theme.page_light",
    ]);

    for (const row of appearance) {
      if (configClassOf(row.key) === "page-display") {
        expect(row.disposition, row.key).toBe("behaviour: TH-11");
      } else {
        expect(row.disposition, row.key).toMatch(/^accept-and-validate: /u);
      }
    }
  });
});

describe("§5 configuration documentation", () => {
  it("cites only requirement ids that have a §1.1 status row", () => {
    expect(missingRequirementRows(readFileSync(requirementsPath, "utf8"))).toEqual([]);
  });

  it("cites TH-11 on the page keys and TH-3 on the code keys", () => {
    const text = readFileSync(requirementsPath, "utf8");
    const rows = tableRows(sectionOf(text, "### 5.3 New settings", "### 5.4"));
    const requirementOf = new Map(
      rows.map((cells) => [codeOf(cells[0] ?? ""), cells[2] ?? ""] as const),
    );

    expect(requirementOf.get("theme.page_light")).toBe("TH-11");
    expect(requirementOf.get("theme.page_dark")).toBe("TH-11");
    expect(requirementOf.get("theme.code_light")).toBe("TH-3");
    expect(requirementOf.get("theme.code_dark")).toBe("TH-3");
    expect(requirementOf.get("theme.print")).toBe("TH-7");
  });

  it("does not count a class table's disposition as a status row", () => {
    const text = readFileSync(requirementsPath, "utf8");
    const doctored = text.replace(/^\| TH-11 \|.*$/mu, "");

    expect(doctored).not.toBe(text);
    // §5.3 still cites TH-11 and the class table still names it in a Disposition.
    expect(missingRequirementRows(doctored)).toEqual(["TH-11"]);
  });

  it("compares documented keys, defaults and Vim names with the declaration", () => {
    const rows = realRows();
    const declared = configKeys();

    expect(compareKeyTables(rows, declared)).toEqual([]);
    expect(rows).toHaveLength(declared.length);
    expect(rows.filter((row) => row.key === "preview.options")).toHaveLength(1);
    expect(rows.filter((row) => row.default !== null)).not.toHaveLength(0);
  });

  it("documents the twelve nested preview option children", () => {
    const text = readFileSync(requirementsPath, "utf8");
    const rows = tableRows(sectionOf(text, "### 5.2 `g:mkdp_preview_options` keys", "### 5.3"));

    expect(rows.map((cells) => codeOf(cells[1] ?? ""))).toEqual([
      "render.markdown_it",
      "render.katex",
      "render.plantuml",
      "render.mermaid",
      "render.toc",
      "render.hide_front_matter",
      "scroll.enabled",
      "scroll.mode",
      "render.sequence_diagrams",
      "render.flowchart",
      "preview.content_editable",
      "preview.show_filename",
    ]);
  });

  it("fails on a Vim name that disagrees, naming the key and both names", () => {
    const declared = configKeys();
    const doctored = replaced(realRows(), "preview.width", {
      vimName: "g:markdown_viewer_width",
    });

    const failures = compareKeyTables(doctored, declared);

    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("preview.width");
    expect(failures[0]).toContain("g:markdown_viewer_preview_width");
    expect(failures[0]).toContain("g:markdown_viewer_width");
  });

  it("fails on a default that disagrees, naming the key and both values", () => {
    const declared = configKeys();
    const doctored = replaced(realRows(), "preview.width", { default: "800px" });

    const failures = compareKeyTables(doctored, declared);

    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("preview.width");
    expect(failures[0]).toContain("1024px");
    expect(failures[0]).toContain("800px");
  });

  it("fails on a key documented and not declared", () => {
    const declared = configKeys();
    const doctored = [
      ...realRows(),
      {
        key: "preview.invented",
        default: "x",
        container: false,
        vimName: "g:markdown_viewer_preview_invented",
      },
    ];

    const failures = compareKeyTables(doctored, declared);

    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("preview.invented");
  });

  it("throws on a default cell the parser cannot read", () => {
    const text = readFileSync(requirementsPath, "utf8");
    const doctored = text.replace(
      /(\| `preview\.width`\s*\| )`"1024px"`/,
      (_match, prefix: string) => `${prefix}1024px`,
    );

    expect(doctored).not.toBe(text);
    expect(() => parseKeyRows(doctored)).toThrow(/unreadable documentation cell/);
  });
});
