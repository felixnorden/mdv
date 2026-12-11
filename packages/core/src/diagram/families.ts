/**
 * One declarative statement of what is a diagram, keyed by fence language,
 * leading body line, and body marker. The classifier is a projection of this
 * file, never a second opinion.
 */

import { Array as Arr, Record as Rec } from "effect";

export type Coverage = "covered" | "undrawn" | "uncovered";

export type Family = {
  /** The renderer's own type string, so `registered(type)` compares exactly. */
  readonly name: string;
  readonly coverage: Coverage;
};

export type LeadingLineRow = {
  readonly marker: string;
  readonly family: Family;
};

export type BodyMarkerRow = {
  readonly open: string;
  readonly family: Family;
};

/** How a declared baseline syntax reaches the renderer's Mermaid input. */
export type TranslationMode = "identity" | "sequence-diagrams" | "flowchart";

export type LanguageEntry = {
  /** Read the leading body line when set. */
  readonly resolve?: "leading-line";
  readonly translate?: TranslationMode;
  readonly family?: Family;
};

/** These languages carry prose, so their first line may name a family. */
export const PLAIN_LANGUAGES: ReadonlySet<string> = new Set(["text", "plain", "plaintext"]);

/** Fence languages with no renderer here at all. */
export const UNCOVERED_LANGUAGES = ["plantuml", "dot", "graphviz", "chart"] as const;

/** Registered families with their own fence language that this plan does not draw. */
export const UNDRAWN_LANGUAGES = [
  "agentflow",
  "eventmodeling",
  "railroad",
  "treeView",
  "usecase",
  "wardley",
  "cynefin",
  "ishikawa",
] as const;

/** Registered Mermaid markers this plan does not draw; the family is the type. */
const UNDRAWN_MARKER_FAMILIES: Readonly<Record<string, string>> = {
  "architecture-beta": "architecture",
  "block-beta": "block",
  C4Context: "c4",
  kanban: "kanban",
  packet: "packet",
  quadrantChart: "quadrantChart",
  "radar-beta": "radar",
  requirementDiagram: "requirement",
  "sankey-beta": "sankey",
  "swimlane-beta": "swimlane",
  treemap: "treemap",
  "venn-beta": "venn",
  "xychart-beta": "xychart",
  info: "info",
};

export const UNDRAWN_MARKERS = Rec.keys(UNDRAWN_MARKER_FAMILIES);

const covered = (name: string): Family => ({ name, coverage: "covered" });
const undrawn = (name: string): Family => ({ name, coverage: "undrawn" });
const uncovered = (name: string): Family => ({ name, coverage: "uncovered" });

export const LEADING_LINES: readonly LeadingLineRow[] = [
  { marker: "flowchart", family: covered("flowchart") },
  { marker: "flowchart-elk", family: covered("flowchart") },
  { marker: "graph", family: covered("flowchart") },
  { marker: "sequenceDiagram", family: covered("sequence") },
  { marker: "classDiagram", family: covered("class") },
  { marker: "stateDiagram", family: covered("state") },
  { marker: "stateDiagram-v2", family: covered("state") },
  { marker: "erDiagram", family: covered("er") },
  { marker: "gantt", family: covered("gantt") },
  { marker: "journey", family: covered("journey") },
  { marker: "pie", family: covered("pie") },
  { marker: "mindmap", family: covered("mindmap") },
  { marker: "timeline", family: covered("timeline") },
  { marker: "gitGraph", family: covered("gitGraph") },
  ...Arr.map(Rec.toEntries(UNDRAWN_MARKER_FAMILIES), ([marker, name]) => ({
    marker,
    family: undrawn(name),
  })),
];

/** `C4` matches the prefix, because one family owns five Mermaid markers. */
export const LEADING_PREFIXES: readonly { readonly prefix: string; readonly family: Family }[] = [
  { prefix: "C4", family: undrawn("c4") },
];

/** A language the table names; `resolve` means "read the leading line". */
const LANGUAGE_ROWS: readonly (readonly [string, LanguageEntry])[] = [
  ["mermaid", { resolve: "leading-line", translate: "identity" }],
  ["sequence-diagrams", { translate: "sequence-diagrams", family: covered("sequence") }],
  ["flowchart", { translate: "flowchart", family: covered("flowchart") }],
  ...Arr.map(UNCOVERED_LANGUAGES, (name): readonly [string, LanguageEntry] => [
    name,
    { family: uncovered(name) },
  ]),
  ...Arr.map(UNDRAWN_LANGUAGES, (name): readonly [string, LanguageEntry] => [
    name,
    { family: undrawn(name) },
  ]),
];

export const LANGUAGES: ReadonlyMap<string, LanguageEntry> = new Map(LANGUAGE_ROWS);

/** The only body markers the table reads. */
export const BODY_MARKERS: readonly BodyMarkerRow[] = [
  { open: "@startuml", family: uncovered("plantuml") },
];

/** One row per family the table knows, in the order the clauses name them. */
export const FAMILY_TABLE: readonly Family[] = (() => {
  const rows = new Map<string, Family>();
  const add = (family: Family): void => {
    if (!rows.has(family.name)) rows.set(family.name, family);
  };

  for (const row of LEADING_LINES) add(row.family);
  for (const row of LEADING_PREFIXES) add(row.family);
  for (const entry of LANGUAGES.values()) {
    if (entry.family !== undefined) add(entry.family);
  }
  for (const row of BODY_MARKERS) add(row.family);

  return [...rows.values()];
})();

/**
 * The table against the installed renderer, as findings. Order is irrelevant:
 * the sets are what matter, and an uncovered row is a fallback, not a claim to
 * draw, so the renderer need not register it.
 */
export const compareFamilies = (
  table: readonly Family[],
  registered: readonly string[],
): readonly string[] => {
  const installed = new Set(registered);
  const rows = new Map(Arr.map(table, (row) => [row.name, row] as const));
  const findings: string[] = [];

  for (const name of installed) {
    if (!rows.has(name)) findings.push(`"${name}" is registered but has no table row`);
  }
  for (const row of table) {
    if (row.coverage === "uncovered") continue;
    if (!installed.has(row.name)) {
      const article = row.coverage === "undrawn" ? "an" : "a";
      findings.push(`"${row.name}" has ${article} ${row.coverage} row but is not registered`);
    }
  }

  return findings;
};
