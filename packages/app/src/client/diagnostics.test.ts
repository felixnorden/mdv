import type { BlockId, WireBlock } from "@mdv/core/protocol";
import { Array as Arr } from "effect";
import { describe, expect, it } from "vitest";

import { diagnosticsView } from "./diagnostics.ts";

const MENTION_REASON = "dataMdvMentionReason";
const MENTION_KIND = "dataMdvMentionKind";
const MENTION_SOURCE = "dataMdvMentionSource";
const MENTION_KNOWN = "dataMdvMentionKnown";

const mention = (
  reason: string,
  kind: string,
  source: string,
  text = source,
): Record<string, unknown> => ({
  type: "element",
  tagName: "span",
  properties: {
    [MENTION_REASON]: reason,
    [MENTION_KIND]: kind,
    [MENTION_SOURCE]: source,
  },
  children: [{ type: "text", value: text }],
});

const cause = (reason: string, known?: string): Record<string, unknown> => ({
  type: "element",
  tagName: "span",
  properties: {
    [MENTION_REASON]: reason,
    ...(known === undefined ? {} : { [MENTION_KNOWN]: known }),
  },
  children: [],
});

const paragraph = (id: string, children: readonly Record<string, unknown>[]): WireBlock => ({
  id: id as BlockId,
  hash: id,
  kind: "paragraph",
  range: { startLine: 1, endLine: 1 },
  hast: [{ type: "element", tagName: "p", properties: {}, children }],
});

const frontMatter = (id: string, children: readonly Record<string, unknown>[]): WireBlock => ({
  id: id as BlockId,
  hash: id,
  kind: "frontMatter",
  range: { startLine: 1, endLine: 1 },
  hast: children,
});

const viewOf = (blocks: readonly WireBlock[], level: "off" | "summary" | "full" = "summary") =>
  diagnosticsView({
    order: Arr.map(blocks, (block) => block.id),
    blocks: new Map(Arr.map(blocks, (block) => [block.id, block])),
    level,
  });

describe("diagnosticsView", () => {
  it("counts reasons across blocks and document-level causes", () => {
    const view = viewOf([
      frontMatter("f", [cause("unknown_provider", "discord")]),
      paragraph("a", [
        mention("lookup_failed", "user", "<@1>"),
        mention("rate_limited", "channel", "<#2>"),
      ]),
      paragraph("b", [mention("lookup_failed", "user", "<@3>")]),
    ]);

    expect(view.total).toBe(4);
    expect(view.lines).toEqual([
      { reason: "lookup_failed", count: 2 },
      { reason: "rate_limited", count: 1 },
    ]);
    expect(view.documentLines).toEqual([{ reason: "unknown_provider", known: ["discord"] }]);
    expect(view.identityLines).toEqual([]);
  });

  it("orders reason lines by reading order, not the closed-set order", () => {
    const view = viewOf([
      paragraph("a", [
        mention("rate_limited", "channel", "<#2>"),
        mention("lookup_failed", "user", "<@1>"),
      ]),
    ]);

    expect(view.lines).toEqual([
      { reason: "rate_limited", count: 1 },
      { reason: "lookup_failed", count: 1 },
    ]);
  });

  it("adds identity lines at full only", () => {
    const blocks = [
      frontMatter("f", [cause("invalid_profile")]),
      paragraph("a", [
        mention("lookup_failed", "user", "<@1>"),
        mention("lookup_failed", "user", "<@1>"),
        mention("rate_limited", "channel", "<#2>"),
      ]),
    ];

    const summary = viewOf(blocks, "summary");
    expect(summary.identityLines).toEqual([]);

    const full = viewOf(blocks, "full");
    expect(full.identityLines).toEqual([
      { raw: "<@1>", kind: "user", reason: "lookup_failed" },
      { raw: "<#2>", kind: "channel", reason: "rate_limited" },
    ]);
    expect(full.lines).toEqual([
      { reason: "lookup_failed", count: 2 },
      { reason: "rate_limited", count: 1 },
    ]);
    expect(full.documentLines).toEqual([{ reason: "invalid_profile", known: [] }]);
  });

  it("returns an empty view at off and for an empty map", () => {
    expect(viewOf([paragraph("a", [mention("lookup_failed", "user", "<@1>")])], "off")).toEqual({
      total: 0,
      lines: [],
      identityLines: [],
      documentLines: [],
    });
    expect(viewOf([])).toEqual({
      total: 0,
      lines: [],
      identityLines: [],
      documentLines: [],
    });
  });

  it("re-derives when a patch changes one block", () => {
    const before = viewOf([paragraph("a", [mention("lookup_failed", "user", "<@1>")])]);
    const after = viewOf([
      paragraph("a", [
        mention("lookup_failed", "user", "<@1>"),
        mention("rate_limited", "channel", "<#2>"),
      ]),
    ]);

    expect(after.total).toBe(before.total + 1);
  });
});
