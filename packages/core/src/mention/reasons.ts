import { Array as Arr, Match, Option, Record as Rec } from "effect";

import type { MentionDiagnostics } from "./diagnostics.ts";

/**
 * The closed reason vocabulary. Every surface names a reason from this list and
 * no surface invents one.
 */
export const DIAGNOSTIC_REASONS = [
  "unknown_provider",
  "invalid_profile",
  "scope_missing",
  "credentials_missing",
  "credentials_rejected",
  "lookup_failed",
  "rate_limited",
  "offline_export",
] as const;

export type DiagnosticReason = (typeof DIAGNOSTIC_REASONS)[number];

export type ReasonScope = "document" | "identity";

/** The two profile causes settle the document; every other reason names one key. */
export const reasonScope = (reason: DiagnosticReason): ReasonScope =>
  Match.value(reason).pipe(
    Match.whenOr("unknown_provider", "invalid_profile", () => "document" as const),
    Match.whenOr(
      "scope_missing",
      "credentials_missing",
      "credentials_rejected",
      "lookup_failed",
      "rate_limited",
      "offline_export",
      () => "identity" as const,
    ),
    Match.exhaustive,
  );

/** The reader's one verbosity setting; the page and the editor read it. */
export type DiagnosticsLevel = "off" | "summary" | "full";

/**
 * The generated-origin attributes a mention diagnostic carries. The raw origin
 * admits none of them, so authored markup cannot forge one.
 */
export const MENTION_ATTR_REASON = "dataMdvMentionReason";
export const MENTION_ATTR_KIND = "dataMdvMentionKind";
export const MENTION_ATTR_SOURCE = "dataMdvMentionSource";
export const MENTION_ATTR_KNOWN = "dataMdvMentionKnown";

const CLAUSES: Record<DiagnosticReason, (known: readonly string[]) => string> = {
  unknown_provider: (known) =>
    `the mention profile names an unknown provider (known: ${Arr.join(known, ", ")})`,
  invalid_profile: () => "the mention profile is malformed",
  scope_missing: () => "the mention profile has no scope for role lookups",
  credentials_missing: () => "DISCORD_TOKEN is not set",
  credentials_rejected: () => "DISCORD_TOKEN was rejected",
  lookup_failed: () => "the provider did not answer",
  rate_limited: () => "the provider rate-limited the request",
  offline_export: () => "this surface renders offline",
};

/** One clause per reason; each surface adds its own framing. */
export const reasonPhrase = (reason: DiagnosticReason, known: readonly string[] = []): string =>
  CLAUSES[reason](known);

const knownFor = (record: MentionDiagnostics, reason: DiagnosticReason): readonly string[] =>
  Option.getOrUndefined(Arr.findFirst(record.documentLevel, (cause) => cause.reason === reason))
    ?.known ?? [];

const isReason = (value: string): value is DiagnosticReason =>
  (DIAGNOSTIC_REASONS as readonly string[]).includes(value);

/**
 * The one reduction from a record to printed lines. The CLI always calls it with
 * `summary`; the editor and the page pass their configured level.
 */
export const diagnosticLines = (
  record: MentionDiagnostics,
  level: DiagnosticsLevel,
): readonly string[] => {
  if (level === "off") return [];

  const counts: Readonly<Record<string, number | undefined>> = record.counts;
  const counted = Arr.flatMap(Rec.toEntries(counts), ([reason, count]) =>
    count === undefined || count === 0 || !isReason(reason)
      ? []
      : [`${reasonPhrase(reason, knownFor(record, reason))} (${String(count)})`],
  );
  if (counted.length === 0) return [];

  const total = Arr.reduce(Rec.values(counts), 0, (sum, count) => sum + (count ?? 0));
  const summary = `${String(total)} mention${total === 1 ? "" : "s"} not expanded: ${Arr.join(counted, ", ")}.`;
  if (level === "summary") return [summary];

  return [
    summary,
    ...Arr.map(record.documentLevel, (cause) => `${reasonPhrase(cause.reason, cause.known)}.`),
    ...Arr.map(
      record.identities,
      (identity) => `${identity.raw} (${identity.kind}): ${reasonPhrase(identity.reason)}.`,
    ),
  ];
};
