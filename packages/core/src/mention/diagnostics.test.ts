import { describe, expect, it } from "vitest";

import type { MentionBatchEntry } from "./collect.ts";
import {
  EMPTY_MENTION_DIAGNOSTICS,
  buildMentionDiagnostics,
  isMentionDiagnosticsEmpty,
  type MentionDiagnostics,
} from "./diagnostics.ts";
import {
  DIAGNOSTIC_REASONS,
  diagnosticLines,
  reasonPhrase,
  reasonScope,
  type DiagnosticReason,
} from "./reasons.ts";
import type { MentionKey, MentionOutcome } from "./resolver.ts";

const SCOPE = "123456789012345678";

const keyOf = (kind: MentionKey["kind"], id: string): MentionKey => ({
  provider: "discord",
  kind,
  id,
  scope: SCOPE,
});

const entryOf = (
  kind: MentionKey["kind"],
  id: string,
  occurrences: number,
  raws: readonly string[],
): MentionBatchEntry => ({ key: keyOf(kind, id), occurrences, raws });

const failed = (reason: DiagnosticReason): MentionOutcome => ({ _tag: "unresolved", reason });
const resolved: MentionOutcome = { _tag: "resolved", chip: { _tag: "handle", handle: "ada" } };

const record = (input: {
  readonly counts: MentionDiagnostics["counts"];
  readonly identities?: MentionDiagnostics["identities"];
  readonly documentLevel?: MentionDiagnostics["documentLevel"];
}): MentionDiagnostics => ({
  counts: input.counts,
  identities: input.identities ?? [],
  documentLevel: input.documentLevel ?? [],
});

describe("reasonPhrase", () => {
  it("names one clause for every renderable reason and no no_profile", () => {
    for (const reason of DIAGNOSTIC_REASONS) {
      expect(reasonPhrase(reason, ["discord"]).length).toBeGreaterThan(0);
    }
    expect(DIAGNOSTIC_REASONS).not.toContain("no_profile");
    expect(reasonPhrase("unknown_provider", ["discord"])).toContain("discord");
    expect(reasonPhrase("scope_missing")).toContain("scope");
    expect(reasonPhrase("credentials_missing")).toContain("DISCORD_TOKEN");
    expect(reasonPhrase("credentials_missing")).toContain("not set");
  });
});

describe("reasonScope", () => {
  it("separates the two document causes from every identity cause", () => {
    expect(reasonScope("unknown_provider")).toBe("document");
    expect(reasonScope("invalid_profile")).toBe("document");
    for (const reason of DIAGNOSTIC_REASONS) {
      if (reason === "unknown_provider" || reason === "invalid_profile") continue;
      expect(reasonScope(reason)).toBe("identity");
    }
    expect(reasonScope("scope_missing")).toBe("identity");
  });
});

describe("buildMentionDiagnostics", () => {
  it("ignores a pending outcome", () => {
    const batch = [entryOf("user", "123456789012345678", 1, ["<@123456789012345678>"])];

    const built = buildMentionDiagnostics({
      batch,
      outcomes: [{ _tag: "pending" }],
      problems: [],
    });

    expect(built).toEqual({ counts: {}, identities: [], documentLevel: [] });
    expect(isMentionDiagnosticsEmpty(built)).toBe(true);
  });

  it("counts occurrences and deduplicates identity lines", () => {
    const batch = [
      entryOf("user", "123456789012345678", 3, ["<@123456789012345678>"]),
      entryOf("user", "223456789012345678", 1, ["<@223456789012345678>"]),
      entryOf("channel", "987654321098765432", 2, ["<#987654321098765432>"]),
    ];
    const outcomes = [failed("lookup_failed"), failed("lookup_failed"), failed("rate_limited")];

    const built = buildMentionDiagnostics({
      batch,
      outcomes,
      problems: [{ reason: "unknown_provider", known: ["discord"] }],
    });

    expect(built.counts).toEqual({
      unknown_provider: 1,
      lookup_failed: 4,
      rate_limited: 2,
    });
    expect(built.identities).toEqual([
      { raw: "<@123456789012345678>", kind: "user", reason: "lookup_failed" },
      { raw: "<@223456789012345678>", kind: "user", reason: "lookup_failed" },
      { raw: "<#987654321098765432>", kind: "channel", reason: "rate_limited" },
    ]);
    expect(built.documentLevel).toEqual([{ reason: "unknown_provider", known: ["discord"] }]);
  });

  it("counts a document-level cause as one", () => {
    const built = buildMentionDiagnostics({
      batch: [],
      outcomes: [],
      problems: [{ reason: "invalid_profile", known: [] }],
    });

    expect(built.counts).toEqual({ invalid_profile: 1 });
    expect(isMentionDiagnosticsEmpty(built)).toBe(false);
  });

  it("yields an empty record for a clean profile and for no profile", () => {
    const built = buildMentionDiagnostics({
      batch: [entryOf("user", "123456789012345678", 1, ["<@123456789012345678>"])],
      outcomes: [resolved],
      problems: [],
    });

    expect(built).toEqual(EMPTY_MENTION_DIAGNOSTICS);
    expect(isMentionDiagnosticsEmpty(built)).toBe(true);
    expect(isMentionDiagnosticsEmpty(EMPTY_MENTION_DIAGNOSTICS)).toBe(true);
  });
});

describe("diagnosticLines", () => {
  it("prints one summary line with counts and no identities", () => {
    const lines = diagnosticLines(
      record({ counts: { lookup_failed: 2, credentials_missing: 1 } }),
      "summary",
    );

    expect(lines).toEqual([
      "3 mentions not expanded: the provider did not answer (2), DISCORD_TOKEN is not set (1).",
    ]);
  });

  it("uses the singular mention count", () => {
    expect(diagnosticLines(record({ counts: { lookup_failed: 1 } }), "summary")).toEqual([
      "1 mention not expanded: the provider did not answer (1).",
    ]);
  });

  it("adds one line per cause and one per deduplicated identity at full", () => {
    const lines = diagnosticLines(
      record({
        counts: { lookup_failed: 2, unknown_provider: 1 },
        documentLevel: [{ reason: "unknown_provider", known: ["discord"] }],
        identities: [{ raw: "<@123456789012345678>", kind: "user", reason: "lookup_failed" }],
      }),
      "full",
    );

    expect(lines).toEqual([
      "3 mentions not expanded: the provider did not answer (2), the mention profile names an unknown provider (known: discord) (1).",
      "the mention profile names an unknown provider (known: discord).",
      "<@123456789012345678> (user): the provider did not answer.",
    ]);
  });

  it("prints nothing at off or for an empty record", () => {
    expect(diagnosticLines(record({ counts: { lookup_failed: 2 } }), "off")).toEqual([]);
    expect(diagnosticLines(EMPTY_MENTION_DIAGNOSTICS, "summary")).toEqual([]);
    expect(diagnosticLines(EMPTY_MENTION_DIAGNOSTICS, "full")).toEqual([]);
  });
});
