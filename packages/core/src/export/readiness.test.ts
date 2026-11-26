import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import { readinessScript } from "./readiness.ts";

const assignments = (script: string): readonly string[] =>
  [...script.matchAll(/write\("([^"]+)"\)/gu)].map((match) => match[1] ?? "");

describe("readiness script", () => {
  it("awaits fonts and images before setting ready", () => {
    const script = readinessScript({ families: [] });

    expect(script).toContain("document.fonts.ready");
    expect(script).toContain("document.images");
    expect(script).toContain(".decode()");
    expect(script).not.toContain("setTimeout");
    expect(script.indexOf("document.fonts.ready")).toBeLessThan(script.indexOf('write("ready")'));
    expect(script.indexOf(".decode()")).toBeLessThan(script.indexOf('write("ready")'));
  });

  it("moves to failed and reads the block's resolved path when an image rejects", () => {
    const script = readinessScript({ families: [] });

    expect(script).toContain('write("failed")');
    expect(script).toContain("getAttribute(FAILURE)");
    expect(script).not.toContain("data-mdv-source");
    expect(script).not.toContain('getAttribute("data-mdv-source")');
  });

  it("leaves the status alone when an unmarked image rejects", () => {
    const script = readinessScript({ families: [] });

    expect(script).toContain('if (named !== null && named !== "")');
    expect(script).toContain("failures.push(named)");
    expect(assignments(script)).not.toContain("pending");
  });

  it("never moves backwards", () => {
    const script = readinessScript({ families: ["mermaid"] });

    expect([...new Set(assignments(script))].toSorted()).toEqual(["failed", "ready"]);
    expect(script).toContain('["mermaid"]');
  });
});
