import { it } from "@effect/vitest";
import { Array as Arr, Option, Order, String as Str } from "effect";
import { describe, expect } from "vitest";

import { readinessScript } from "./readiness.ts";

const assignments = (script: string): readonly string[] =>
  Arr.map([...Str.matchAll(script, /write\("([^"]+)"\)/gu)], (match) => match[1] ?? "");

describe("readiness script", () => {
  it("awaits fonts and images before setting ready", () => {
    const script = readinessScript({ families: [] });

    expect(script).toContain("document.fonts.ready");
    expect(script).toContain("document.images");
    expect(script).toContain(".decode()");
    expect(script).not.toContain("setTimeout");
    expect(Option.getOrElse(Str.indexOf(script, "document.fonts.ready"), () => -1)).toBeLessThan(
      Option.getOrElse(Str.indexOf(script, 'write("ready")'), () => -1),
    );
    expect(Option.getOrElse(Str.indexOf(script, ".decode()"), () => -1)).toBeLessThan(
      Option.getOrElse(Str.indexOf(script, 'write("ready")'), () => -1),
    );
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

    expect(Arr.sort([...new Set(assignments(script))], Order.String)).toEqual(["failed", "ready"]);
    expect(script).toContain('["mermaid"]');
  });
});
