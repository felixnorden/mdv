import {
  DIAGNOSTIC_REASONS,
  MENTION_ATTR_KIND,
  MENTION_ATTR_KNOWN,
  MENTION_ATTR_REASON,
  MENTION_ATTR_SOURCE,
  type BlockId,
  type DiagnosticReason,
  type DiagnosticsLevel,
  type WireBlock,
  reasonScope,
} from "@mdv/core/protocol";
import { Array as Arr, String as Str } from "effect";

import { readTree, type HastChildren, type HastElement } from "./hast-tree.ts";

/** One reason line: every occurrence of that reason in the document. */
export type DiagnosticsLine = {
  readonly reason: DiagnosticReason;
  readonly count: number;
};

export type DiagnosticsIdentityLine = {
  readonly raw: string;
  readonly kind: string;
  readonly reason: DiagnosticReason;
};

export type DiagnosticsDocumentLine = {
  readonly reason: DiagnosticReason;
  readonly known: readonly string[];
};

export type DiagnosticsView = {
  readonly total: number;
  readonly lines: readonly DiagnosticsLine[];
  /** Populated at `full` only; the summary card carries magnitude alone. */
  readonly identityLines: readonly DiagnosticsIdentityLine[];
  /** One line per document-level cause, ordered before the reason lines. */
  readonly documentLines: readonly DiagnosticsDocumentLine[];
};

const EMPTY: DiagnosticsView = {
  total: 0,
  lines: [],
  identityLines: [],
  documentLines: [],
};

const isReason = (value: unknown): value is DiagnosticReason =>
  typeof value === "string" && (DIAGNOSTIC_REASONS as readonly string[]).includes(value);

const rankOf = (reason: DiagnosticReason): number => DIAGNOSTIC_REASONS.indexOf(reason);

const knownOf = (value: unknown): readonly string[] =>
  typeof value === "string" ? Arr.filter(Str.split(value, ","), (name) => name !== "") : [];

const walk = (nodes: HastChildren, visit: (node: HastElement) => void): void => {
  for (const node of nodes) {
    if (node.type !== "element") continue;
    visit(node);
    walk(node.children ?? [], visit);
  }
};

/**
 * One pure reducer: every occurrence the blocks carry, plus the front-matter
 * block's causes. It invents no reason and no phrase, and `off` yields nothing.
 */
export const diagnosticsView = (state: {
  readonly order: readonly BlockId[];
  readonly blocks: ReadonlyMap<BlockId, WireBlock>;
  readonly level: DiagnosticsLevel;
}): DiagnosticsView => {
  if (state.level === "off") return EMPTY;

  const counts = new Map<DiagnosticReason, number>();
  const documentLines: DiagnosticsDocumentLine[] = [];
  const identities: DiagnosticsIdentityLine[] = [];
  const seen = new Set<string>();
  let total = 0;

  for (const id of state.order) {
    const block = state.blocks.get(id);
    if (block === undefined) continue;
    const tree = readTree(block.hast);
    if (tree === null) continue;

    walk(tree, (node) => {
      const properties = node.properties ?? {};
      const reason = properties[MENTION_ATTR_REASON];
      if (!isReason(reason)) return;

      total += 1;
      counts.set(reason, (counts.get(reason) ?? 0) + 1);

      if (reasonScope(reason) === "document") {
        if (!Arr.some(documentLines, (line) => line.reason === reason)) {
          documentLines.push({ reason, known: knownOf(properties[MENTION_ATTR_KNOWN]) });
        }
        return;
      }

      // `full` is the only level that names an identity; counts stay per occurrence.
      if (state.level !== "full") return;
      const raw = properties[MENTION_ATTR_SOURCE];
      const kind = properties[MENTION_ATTR_KIND];
      if (typeof raw !== "string" || typeof kind !== "string") return;
      const key = Arr.join([raw, kind, reason], "\u0000");
      if (seen.has(key)) return;
      seen.add(key);
      identities.push({ raw, kind, reason });
    });
  }

  const lines = Arr.flatMap([...counts.entries()], ([reason, count]) =>
    count === 0 || reasonScope(reason) === "document" ? [] : [{ reason, count }],
  );

  documentLines.sort((left, right) => rankOf(left.reason) - rankOf(right.reason));
  identities.sort((left, right) => rankOf(left.reason) - rankOf(right.reason));

  return { total, lines, identityLines: identities, documentLines };
};
