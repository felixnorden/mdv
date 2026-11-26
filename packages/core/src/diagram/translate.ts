/**
 * The published minimal subset per baseline syntax (D26). Pure text over the
 * source: the translator never learns a model, and a failure is a value so the
 * block assembler can render the source instead.
 */
export type Translation =
  | {
      readonly ok: true;
      readonly text: string;
      /** Source line of each translated line, 1-based and in order. Absent for identity. */
      readonly lines?: readonly number[];
    }
  | { readonly ok: false; readonly failure: "untranslatable"; readonly line: number };

export const SEQUENCE_HEADER = "sequenceDiagram";
export const FLOWCHART_TARGET = "flowchart TD";

/** Everything outside these forms is rejected to the one error line. */
const SEQUENCE_KEYWORD = /^(?:title|participant|actor|note)\b/u;
const SEQUENCE_MESSAGE = /^([A-Za-z0-9_]+)\s*(-{1,2}>{1,2})\s*([A-Za-z0-9_]*)\s*:\s*(.*)$/u;

const FLOWCHART_NODE = /^([A-Za-z0-9_]+)=>\s*([A-Za-z]+)\s*:?\s*(.*)$/u;
const FLOWCHART_EDGE = /^[A-Za-z0-9_]+(?:->[A-Za-z0-9_]+)+$/u;

/** flowchart.js wraps a label by node kind; nothing else is accepted. */
const FLOWCHART_KINDS: Record<string, (label: string) => string> = {
  start: (label) => `([${label}])`,
  end: (label) => `([${label}])`,
  operation: (label) => `[${label}]`,
  condition: (label) => `{${label}}`,
  inputoutput: (label) => `[/${label}/]`,
  subroutine: (label) => `[[${label}]]`,
};

/** flowchart.js's implicit end node; a bare `e` needs no declaration. */
const IMPLICIT_END = "e";

/** The published subsets, as data, so the tests can name them. */
export const SEQUENCE_STATEMENTS: readonly RegExp[] = [SEQUENCE_KEYWORD, SEQUENCE_MESSAGE];
export const FLOWCHART_STATEMENTS: readonly RegExp[] = [FLOWCHART_NODE, FLOWCHART_EDGE];

/** Mermaid's `->>`/`-->>` forms, derived from the author's dash count. */
const widenArrow = (arrow: string): string => `${arrow.startsWith("--") ? "--" : "-"}>>`;

/** One statement, or `null` when the line is outside the published subset. */
const sequenceStatement = (line: string): string | null => {
  if (SEQUENCE_KEYWORD.test(line)) return `  ${line}`;
  const match = SEQUENCE_MESSAGE.exec(line);
  if (match === null) return null;
  const [, from = "", arrow = "", to = "", message = ""] = match;
  return `  ${from}${widenArrow(arrow)}${to}: ${message}`;
};

/** Trailing newlines follow the source, so a translated twin stays byte-equal. */
const joinPreservingNewline = (lines: readonly string[], trailing: boolean): string =>
  trailing ? `${lines.join("\n")}\n` : lines.join("\n");

const translateSequence = (source: string): Translation => {
  const trailing = source.endsWith("\n");
  const statements: { readonly text: string; readonly line: number }[] = [];

  for (const [index, raw] of source.split("\n").entries()) {
    const line = raw.trim();
    if (line === "") continue;
    const statement = sequenceStatement(line);
    if (statement === null) return { ok: false, failure: "untranslatable", line: index + 1 };
    statements.push({ text: statement, line: index + 1 });
  }

  const header = statements[0]?.line ?? 1;
  return {
    ok: true,
    text: joinPreservingNewline(
      [SEQUENCE_HEADER, ...statements.map((statement) => statement.text)],
      trailing,
    ),
    lines: [header, ...statements.map((statement) => statement.line)],
  };
};

const translateFlowchart = (source: string): Translation => {
  const trailing = source.endsWith("\n");
  const declarations: { readonly text: string; readonly line: number }[] = [];
  const nodeTypes = new Map<string, string>();
  const edges: { readonly text: string; readonly line: number }[] = [];

  for (const [index, raw] of source.split("\n").entries()) {
    const line = raw.trim();
    if (line === "") continue;
    const node = FLOWCHART_NODE.exec(line);
    if (node !== null) {
      const [, id = "", kind = "", label = ""] = node;
      const wrap = FLOWCHART_KINDS[kind];
      if (wrap === undefined) return { ok: false, failure: "untranslatable", line: index + 1 };
      nodeTypes.set(id, kind);
      declarations.push({ text: `  ${id}${wrap(label.trim())}`, line: index + 1 });
      continue;
    }

    if (FLOWCHART_EDGE.test(line)) {
      const names = line.split("->");
      const unknown = names.find((name) => !nodeTypes.has(name) && name !== IMPLICIT_END);
      if (unknown !== undefined) return { ok: false, failure: "untranslatable", line: index + 1 };
      for (let position = 0; position + 1 < names.length; position += 1) {
        edges.push({
          text: `  ${names[position]} --> ${names[position + 1]}`,
          line: index + 1,
        });
      }
      continue;
    }

    return { ok: false, failure: "untranslatable", line: index + 1 };
  }

  const header = declarations[0]?.line ?? edges[0]?.line ?? 1;
  return {
    ok: true,
    text: joinPreservingNewline(
      [
        FLOWCHART_TARGET,
        ...declarations.map((declaration) => declaration.text),
        ...edges.map((edge) => edge.text),
      ],
      trailing,
    ),
    lines: [
      header,
      ...declarations.map((declaration) => declaration.line),
      ...edges.map((edge) => edge.line),
    ],
  };
};

export const translateFence = (input: {
  readonly syntax: string;
  readonly source: string;
}): Translation => {
  if (input.syntax === "sequence-diagrams") return translateSequence(input.source);
  if (input.syntax === "flowchart") return translateFlowchart(input.source);
  return { ok: true, text: input.source };
};
