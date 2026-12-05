import { describe, expect, it } from "vitest";

import { readMentionProfile } from "./profile.ts";

const SCOPE = "123456789012345678";

describe("readMentionProfile", () => {
  it("reads one well-formed entry into one profile", () => {
    const expected = { profile: { provider: "discord", scope: SCOPE }, problem: null };

    expect(readMentionProfile({ mention: { provider: "discord", scope: SCOPE } })).toEqual(
      expected,
    );
    expect(readMentionProfile({ mention: [{ provider: "discord", scope: SCOPE }] })).toEqual(
      expected,
    );
  });

  it("reads a profile with no scope as valid", () => {
    for (const mention of [
      { provider: "discord" },
      { provider: "discord", scope: null },
      [{ provider: "discord" }],
    ]) {
      expect(readMentionProfile({ mention })).toEqual({
        profile: { provider: "discord" },
        problem: null,
      });
    }
  });

  it("rejects zero or more than one entry as invalid_profile", () => {
    for (const root of [
      { mention: [] },
      {
        mention: [
          { provider: "discord", scope: SCOPE },
          { provider: "discord", scope: SCOPE },
        ],
      },
    ]) {
      expect(readMentionProfile(root)).toEqual({
        profile: null,
        problem: { reason: "invalid_profile", known: [] },
      });
    }
  });

  it("treats a null mention value as no profile and no problem", () => {
    expect(readMentionProfile({ mention: null })).toEqual({ profile: null, problem: null });
  });

  it("validates a present scope against the adapter grammar", () => {
    for (const mention of [
      { provider: "discord", scope: "general" },
      { provider: "discord", scope: "" },
      { provider: "discord", scope: "   " },
      { provider: "Discord", scope: SCOPE },
    ]) {
      expect(readMentionProfile({ mention })).toEqual({
        profile: null,
        problem: { reason: "invalid_profile", known: [] },
      });
    }
  });

  it("reads an unknown provider as no profile with unknown_provider", () => {
    expect(readMentionProfile({ mention: { provider: "slack", scope: "T01" } })).toEqual({
      profile: null,
      problem: { reason: "unknown_provider", known: ["discord"] },
    });
  });

  it("reads a malformed entry as no profile with invalid_profile", () => {
    for (const mention of [{ provider: "discord", scope: 42 }, "discord", [42]]) {
      expect(readMentionProfile({ mention })).toEqual({
        profile: null,
        problem: { reason: "invalid_profile", known: [] },
      });
    }
  });

  it("treats a missing key as no profile and no problem", () => {
    expect(readMentionProfile({})).toEqual({ profile: null, problem: null });
    expect(readMentionProfile(null)).toEqual({ profile: null, problem: null });
  });
});
