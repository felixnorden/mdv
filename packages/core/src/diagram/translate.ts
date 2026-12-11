import { Array as Arr, Option, Result, String as Str } from "effect";

/** The text the fence becomes, with the source line behind each translated line. */
export type TranslationSuccess = {
  readonly text: string;
  /** Source line of each translated line, 1-based and in order. Absent for identity. */
  readonly lines?: readonly number[];
};

/**
 * The published minimal subset per baseline syntax (D26). Pure text over the
 * source: the translator never learns a model, and a refusal is a failure value
 * so the block assembler can render the source instead.
 */
export type Translation = Result.Result<TranslationSuccess, TranslationFailure>;

/** One construct outside that subset, at the fence line that holds it. */
export type TranslationFailure = { readonly failure: "untranslatable"; readonly line: number };

/** The translated text, or the source when the fence is outside the subset. */
export const translatedOrSource = (translation: Translation, source: string): string =>
  Result.isSuccess(translation) ? translation.success.text : source;

export const SEQUENCE_HEADER = "sequenceDiagram";
export const FLOWCHART_TARGET = "flowchart TD";

/** Everything outside these forms is rejected to the one error line. */
const SEQUENCE_KEYWORD = /^(?:title|participant|actor|note)\b/u;
const SEQUENCE_MESSAGE = /^([A-Za-z0-9_]+)\s*(-{1,2}>{1,2})\s*([A-Za-z0-9_]*)\s*:\s*(.*)$/u;

const FLOWCHART_NODE = /^([A-Za-z0-9_]+)=>\s*([A-Za-z]+)\s*:?\s*(.*)$/u;
const FLOWCHART_EDGE = /^[A-Za-z0-9_]+(?:->[A-Za-z0-9_]+)+$/u;

/** The one refusal this module produces, built where the line is known. */
const refused = (line: number): Translation => Result.fail({ failure: "untranslatable", line });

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
const widenArrow = (arrow: string): string => `${Str.startsWith(arrow, "--") ? "--" : "-"}>>`;

/** One statement, or `null` when the line is outside the published subset. */
const sequenceStatement = (line: string): string | null => {
  if (SEQUENCE_KEYWORD.test(line)) return `  ${line}`;
  const match = SEQUENCE_MESSAGE.exec(line);
  if (match === null) return null;
  const [, from = "", arrow = "", to = "", message = ""] = match;
  return `  ${from}${widenArrow(arrow)}${to}: ${message}`;
};

/** Trailing newlines follow the source, so a translated twin stays byte-equal. */
const joinPreservingNewline = (lines: readonly string[], trailing: boolean): string => {
  const joined = Arr.join(lines, "\n");
  return trailing ? `${joined}\n` : joined;
};

const translateSequence = (source: string): Translation => {
  const trailing = Str.endsWith(source, "\n");
  const statements: { readonly text: string; readonly line: number }[] = [];

  for (const [index, raw] of Str.split(source, "\n").entries()) {
    const line = Str.trim(raw);
    if (line === "") continue;
    const statement = sequenceStatement(line);
    if (statement === null) return refused(index + 1);
    statements.push({ text: statement, line: index + 1 });
  }

  const header = statements[0]?.line ?? 1;
  return Result.succeed({
    text: joinPreservingNewline(
      [SEQUENCE_HEADER, ...Arr.map(statements, (statement) => statement.text)],
      trailing,
    ),
    lines: [header, ...Arr.map(statements, (statement) => statement.line)],
  });
};

const translateFlowchart = (source: string): Translation => {
  const trailing = Str.endsWith(source, "\n");
  const declarations: { readonly text: string; readonly line: number }[] = [];
  const nodeTypes = new Map<string, string>();
  const edges: { readonly text: string; readonly line: number }[] = [];

  for (const [index, raw] of Str.split(source, "\n").entries()) {
    const line = Str.trim(raw);
    if (line === "") continue;
    const node = FLOWCHART_NODE.exec(line);
    if (node !== null) {
      const [, id = "", kind = "", label = ""] = node;
      const wrap = FLOWCHART_KINDS[kind];
      if (wrap === undefined) return refused(index + 1);
      nodeTypes.set(id, kind);
      declarations.push({ text: `  ${id}${wrap(Str.trim(label))}`, line: index + 1 });
      continue;
    }

    if (FLOWCHART_EDGE.test(line)) {
      const names = Str.split(line, "->");
      const unknown = Option.getOrUndefined(
        Arr.findFirst(names, (name) => !nodeTypes.has(name) && name !== IMPLICIT_END),
      );
      if (unknown !== undefined) return refused(index + 1);
      for (let position = 0; position + 1 < names.length; position += 1) {
        edges.push({
          text: `  ${names[position]} --> ${names[position + 1]}`,
          line: index + 1,
        });
      }
      continue;
    }

    return refused(index + 1);
  }

  const header = declarations[0]?.line ?? edges[0]?.line ?? 1;
  return Result.succeed({
    text: joinPreservingNewline(
      [
        FLOWCHART_TARGET,
        ...Arr.map(declarations, (declaration) => declaration.text),
        ...Arr.map(edges, (edge) => edge.text),
      ],
      trailing,
    ),
    lines: [
      header,
      ...Arr.map(declarations, (declaration) => declaration.line),
      ...Arr.map(edges, (edge) => edge.line),
    ],
  });
};

export const translateFence = (input: {
  readonly syntax: string;
  readonly source: string;
}): Translation => {
  if (input.syntax === "sequence-diagrams") return translateSequence(input.source);
  if (input.syntax === "flowchart") return translateFlowchart(input.source);
  return Result.succeed({ text: input.source });
};
