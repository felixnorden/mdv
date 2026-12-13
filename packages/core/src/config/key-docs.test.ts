// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Order, pipe, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { jsonTextOf, jsonValueOf } from "../json-text.ts";
import { PlatformTestLayer } from "../test-platform.ts";
import { configClassOf, configKeys, type ConfigKey } from "./declaration.ts";

/** The requirements document, four directories above this file. */
const requirementsPath = `${import.meta.dirname}/../../../../docs/requirements.md`;

type KeyRow = {
  readonly key: string;
  readonly default: unknown;
  readonly container: boolean;
  readonly vimName: string;
};

const sectionOf = (text: string, heading: string, next: string): string => {
  const start = Option.getOrElse(Str.indexOf(text, heading), () => -1);
  const end = Option.getOrElse(Str.indexOf(text, next), () => -1);
  if (start < 0 || end <= start) throw new Error(`missing section ${heading}`);
  return Str.slice(text, start, end);
};

const tableRows = (section: string): readonly (readonly string[])[] => {
  const lines = Arr.filter(Str.split(section, "\n"), (line) =>
    Str.startsWith(Str.trimStart(line), "|"),
  ).slice(2);
  return Arr.map(lines, (line) =>
    Arr.map(
      pipe(line, Str.trim, Str.replace(/^\|/, ""), Str.replace(/\|$/, ""), Str.split("|")),
      (cell) => Str.trim(cell),
    ),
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
  if (Str.startsWith(inner, "{")) {
    const body = Str.trim(Str.slice(inner, 1, -1));
    if (body === "") return [];
    return Arr.filter(
      Arr.map(Str.split(body, ","), (value) => unquote(Str.trim(value))),
      (value) => value !== "",
    );
  }
  if (Str.startsWith(inner, '"')) return jsonValueOf(inner);
  return inner;
};

const parseKeyRows = (text: string): readonly KeyRow[] => {
  const topLevel = tableRows(sectionOf(text, "### 5.1 Top-level options", "### 5.2"));
  const preview = tableRows(sectionOf(text, "### 5.2 `g:mkdp_preview_options` keys", "### 5.3"));
  const added = tableRows(sectionOf(text, "### 5.3 New settings", "### 5.4"));
  const vim = tableRows(sectionOf(text, "### 5.4 Vim variable names", "## 6."));

  const documented = [
    ...Arr.map(topLevel, (cells) => ({
      key: codeOf(cells[1] ?? ""),
      default: parseDefaultCell(cells[2] ?? ""),
    })),
    ...Arr.map(preview, (cells) => ({
      key: codeOf(cells[1] ?? ""),
      default: parseDefaultCell(cells[2] ?? ""),
    })),
    ...Arr.map(added, (cells) => ({
      key: codeOf(cells[0] ?? ""),
      default: parseDefaultCell(cells[1] ?? ""),
    })),
  ];
  const vimNames = new Map(
    Arr.map(vim, (cells) => [codeOf(cells[0] ?? ""), codeOf(cells[1] ?? "")] as const),
  );

  return Arr.map(documented, (row) => {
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
  jsonTextOf(left) === jsonTextOf(right);

const compareKeyTables = (rows: readonly KeyRow[], declared: readonly ConfigKey[]): string[] => {
  const failures: string[] = [];
  const byName = new Map(Arr.map(declared, (entry) => [entry.name, entry]));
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
          `container ${row.key} is documented with a value ${jsonTextOf(row.default) ?? "undefined"}`,
        );
      }
    } else if (!sameValue(row.default, entry.default)) {
      failures.push(
        `default for ${row.key}: declared ${jsonTextOf(entry.default) ?? "undefined"}, documented ${jsonTextOf(row.default) ?? "undefined"}`,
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

/** The requirements document as text, read through the platform layer. */
const requirementsOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  string,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(requirementsPath).pipe(Effect.orDie);
});

const realRowsOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly KeyRow[],
  never,
  FileSystem.FileSystem
> {
  const text = yield* requirementsOf();
  return parseKeyRows(text);
});

/** The six §1.1 status tables, each ending where the next section starts. */
const STATUS_SECTIONS = [
  ["### Done", "### Configuration keys"],
  ["### Narrowed", "### Measured"],
  ["### Measured", "### Miss"],
  ["### Miss", "### Partial"],
  ["### Partial", "### Not started"],
  ["### Not started", "## 2. Baseline analysis"],
] as const;

/** A §1.1 status entry names its requirement id first, in two shapes. */
const STATUS_ROW_ID = /^\|\s*([A-Z]{2,3}-\d+)\s*\|/u;
const STATUS_BULLET_ID = /^-\s+`([A-Z]{2,3}-\d+)`/u;
const ID_TOKEN = /\b([A-Z]{2,3}-\d+)\b/gu;

/**
 * The id a §1.1 status entry implements: the first cell of a status table row,
 * or the first code span of a Done bullet.
 */
const statusIds = (text: string): ReadonlySet<string> => {
  const ids = new Set<string>();
  for (const [heading, next] of STATUS_SECTIONS) {
    for (const line of Str.split(sectionOf(text, heading, next), "\n")) {
      const trimmed = Str.trim(line);
      const found = STATUS_ROW_ID.exec(trimmed) ?? STATUS_BULLET_ID.exec(trimmed);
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
    for (const line of Str.split(section, "\n")) {
      if (!Str.startsWith(Str.trimStart(line), "|")) continue;
      for (const match of Str.matchAll(line, ID_TOKEN)) ids.add(match[1] ?? "");
    }
  }
  return ids;
};

/** A cited id without a §1.1 status entry is a claim with no record. */
const missingStatusEntries = (text: string): readonly string[] => {
  const documented = statusIds(text);
  return Arr.sort(
    Arr.filter([...citedIds(text)], (id) => !documented.has(id)),
    Order.String,
  );
};

const replaced = (
  rows: readonly KeyRow[],
  key: string,
  patch: Partial<KeyRow>,
): readonly KeyRow[] => Arr.map(rows, (row) => (row.key === key ? { ...row, ...patch } : row));

/** EVERY §5 key is in the class table, and its class cell is the declaration's. */
type ClassRow = {
  readonly key: string;
  readonly class: string;
  readonly disposition: string;
};

const classRows = (text: string): readonly ClassRow[] =>
  Arr.map(tableRows(sectionOf(text, "### Configuration keys", "### Narrowed")), (cells) => ({
    key: codeOf(cells[0] ?? ""),
    class: cells[1] ?? "",
    disposition: cells[2] ?? "",
  }));

describe("§1.1 configuration class table", () => {
  it.effect("states every key's class as the declaration does", () =>
    Effect.gen(function* () {
      const text = yield* requirementsOf();
      const rows = classRows(text);

      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.class, row.key).toBe(configClassOf(row.key) ?? "container");
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("states each appearance row's disposition from its class", () =>
    Effect.gen(function* () {
      const text = yield* requirementsOf();
      const rows = classRows(text);
      const appearance = Arr.filter(rows, (row) =>
        /^theme\.(?:page|code)_(?:light|dark)$/u.test(row.key),
      );

      expect(Arr.map(appearance, (row) => row.key)).toEqual([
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
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});

describe("§5 configuration documentation", () => {
  it.effect("cites only requirement ids that have a §1.1 status entry", () =>
    Effect.gen(function* () {
      const text = yield* requirementsOf();

      expect(missingStatusEntries(text)).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("cites TH-11 on the page keys and TH-3 on the code keys", () =>
    Effect.gen(function* () {
      const text = yield* requirementsOf();
      const rows = tableRows(sectionOf(text, "### 5.3 New settings", "### 5.4"));
      const requirementOf = new Map(
        Arr.map(rows, (cells) => [codeOf(cells[0] ?? ""), cells[2] ?? ""] as const),
      );

      expect(requirementOf.get("theme.page_light")).toBe("TH-11");
      expect(requirementOf.get("theme.page_dark")).toBe("TH-11");
      expect(requirementOf.get("theme.code_light")).toBe("TH-3");
      expect(requirementOf.get("theme.code_dark")).toBe("TH-3");
      expect(requirementOf.get("theme.print")).toBe("TH-7");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("does not count a class table's disposition as a status entry", () =>
    Effect.gen(function* () {
      const text = yield* requirementsOf();
      // The §1.1 Done bullet is TH-11's only status entry. The class table names it
      // in a Disposition cell, which must not stand in for one.
      const doctored = Str.replace(text, /^- `TH-11`.*$/mu, "");

      expect(doctored).not.toBe(text);
      // §5.3 still cites TH-11 and the class table still names it in a Disposition.
      expect(missingStatusEntries(doctored)).toEqual(["TH-11"]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("compares documented keys, defaults and Vim names with the declaration", () =>
    Effect.gen(function* () {
      const rows = yield* realRowsOf();
      const declared = configKeys();

      expect(compareKeyTables(rows, declared)).toEqual([]);
      expect(rows).toHaveLength(declared.length);
      expect(Arr.filter(rows, (row) => row.key === "preview.options")).toHaveLength(1);
      expect(Arr.filter(rows, (row) => row.default !== null)).not.toHaveLength(0);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("documents the twelve nested preview option children", () =>
    Effect.gen(function* () {
      const text = yield* requirementsOf();
      const rows = tableRows(sectionOf(text, "### 5.2 `g:mkdp_preview_options` keys", "### 5.3"));

      expect(Arr.map(rows, (cells) => codeOf(cells[1] ?? ""))).toEqual([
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
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("fails on a Vim name that disagrees, naming the key and both names", () =>
    Effect.gen(function* () {
      const declared = configKeys();
      const rows = yield* realRowsOf();
      const doctored = replaced(rows, "preview.width", {
        vimName: "g:markdown_viewer_width",
      });

      const failures = compareKeyTables(doctored, declared);

      expect(failures).toHaveLength(1);
      expect(failures[0]).toContain("preview.width");
      expect(failures[0]).toContain("g:markdown_viewer_preview_width");
      expect(failures[0]).toContain("g:markdown_viewer_width");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("fails on a default that disagrees, naming the key and both values", () =>
    Effect.gen(function* () {
      const declared = configKeys();
      const rows = yield* realRowsOf();
      const doctored = replaced(rows, "preview.width", { default: "800px" });

      const failures = compareKeyTables(doctored, declared);

      expect(failures).toHaveLength(1);
      expect(failures[0]).toContain("preview.width");
      expect(failures[0]).toContain("1024px");
      expect(failures[0]).toContain("800px");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("fails on a key documented and not declared", () =>
    Effect.gen(function* () {
      const declared = configKeys();
      const rows = yield* realRowsOf();
      const doctored = [
        ...rows,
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
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("throws on a default cell the parser cannot read", () =>
    Effect.gen(function* () {
      const text = yield* requirementsOf();
      const doctored = Str.replace(text, /(?<=\| `preview\.width`\s*\| )`"1024px"`/, "1024px");

      expect(doctored).not.toBe(text);
      expect(() => parseKeyRows(doctored)).toThrow(/unreadable documentation cell/);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
