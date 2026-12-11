import { Array as Arr, Match, Option, Order, Struct } from "effect";

import type { MentionKind } from "./adapters.ts";
import type { MentionBatchEntry } from "./collect.ts";
import type { MentionProfileProblem } from "./profile.ts";
import { DIAGNOSTIC_REASONS, reasonScope, type DiagnosticReason } from "./reasons.ts";
import type { MentionOutcome } from "./resolver.ts";

/** One identity that did not expand; deduplicated by `(raw, kind, reason)`. */
export type MentionDiagnosticIdentity = {
  readonly raw: string;
  readonly kind: MentionKind;
  readonly reason: DiagnosticReason;
};

/** One document-level cause; only `unknown_provider` carries a `known` list. */
export type MentionDiagnosticCause = {
  readonly reason: DiagnosticReason;
  readonly known: readonly string[];
};

/**
 * The level-neutral record every surface agrees on. It rides beside the model,
 * never inside a block, and no block hash moves because of it.
 */
export type MentionDiagnostics = {
  /** Per occurrence, so the CLI and the page count the same thing. */
  readonly counts: Readonly<Partial<Record<DiagnosticReason, number>>>;
  readonly identities: readonly MentionDiagnosticIdentity[];
  readonly documentLevel: readonly MentionDiagnosticCause[];
};

export const EMPTY_MENTION_DIAGNOSTICS: MentionDiagnostics = {
  counts: {},
  identities: [],
  documentLevel: [],
};

export const isMentionDiagnosticsEmpty = (record: MentionDiagnostics): boolean =>
  Struct.keys(record.counts).length === 0;

const addCount = (
  counts: Partial<Record<DiagnosticReason, number>>,
  reason: DiagnosticReason,
  amount: number,
): void => {
  counts[reason] = (counts[reason] ?? 0) + amount;
};

const reasonRank = (reason: DiagnosticReason): number => DIAGNOSTIC_REASONS.indexOf(reason);

const byReasonRank = Order.mapInput(Order.Number, (entry: { readonly reason: DiagnosticReason }) =>
  reasonRank(entry.reason),
);

/** Only an unresolved answer is a diagnostic; the fast pass and successes are not. */
const unresolvedReasonOf = (outcome: MentionOutcome | undefined): Option.Option<DiagnosticReason> =>
  Match.value(outcome).pipe(
    Match.when(undefined, () => Option.none()),
    Match.tag("resolved", () => Option.none()),
    Match.tag("pending", () => Option.none()),
    Match.tag("unresolved", (unresolved) => Option.some(unresolved.reason)),
    Match.exhaustive,
  );

/**
 * One aggregation point: counts stay per occurrence, identity lines deduplicate,
 * and document-level causes keep the closed set's order.
 */
export const buildMentionDiagnostics = (input: {
  /** One entry per distinct key, in batch order, with its occurrence count. */
  readonly batch: readonly MentionBatchEntry[];
  /** One outcome per batch entry, in the same order. */
  readonly outcomes: readonly MentionOutcome[];
  readonly problems: readonly MentionProfileProblem[];
}): MentionDiagnostics => {
  const counts: Partial<Record<DiagnosticReason, number>> = {};
  const identities: MentionDiagnosticIdentity[] = [];
  const seen = new Set<string>();

  const documentLevel = Arr.map(Arr.sort([...input.problems], byReasonRank), (problem) => ({
    reason: problem.reason,
    known: problem.known,
  }));
  for (const problem of documentLevel) addCount(counts, problem.reason, 1);

  for (const [index, entry] of input.batch.entries()) {
    const reason = unresolvedReasonOf(input.outcomes[index]);
    if (Option.isNone(reason)) continue;

    addCount(counts, reason.value, entry.occurrences);
    if (reasonScope(reason.value) !== "identity") continue;

    for (const raw of entry.raws) {
      const id = Arr.join([raw, entry.key.kind, reason.value], "\u0000");
      if (seen.has(id)) continue;
      seen.add(id);
      identities.push({ raw, kind: entry.key.kind, reason: reason.value });
    }
  }

  return {
    counts,
    identities: Arr.sort(identities, byReasonRank),
    documentLevel,
  };
};
