import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import { drawScript } from "./shell-scripts.ts";

describe("draw script", () => {
  it("settles failed and names the family when a draw function is absent", () => {
    const script = drawScript({ families: ["flowchart"] });

    expect(script).toContain("window.__mdvDraw");
    expect(script).toContain('setAttribute(STATUS, "failed")');
    expect(script).toContain('getAttribute("data-mdv-diagram")');
    expect(script).toContain("setAttribute(FAILURE, family");
    expect(script).toContain('["flowchart"]');
  });

  it("leaves the source line untouched and appends only the one fallback line", () => {
    const script = drawScript({ families: ["flowchart"] });

    expect(script).not.toContain("pre.remove()");
    expect(script).not.toContain("source.remove()");
    expect(script).toContain('setAttribute("data-mdv-diagram-error", "true")');
    expect(script).toContain("This diagram syntax has no renderer here; showing its source");
    expect(script).not.toContain('data-mdv-export-failure"] = ""');
  });
});
