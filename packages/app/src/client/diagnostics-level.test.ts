import type { SessionMessage } from "@mdv/core/protocol";
import { describe, expect, it } from "vitest";

import { DEFAULT_DIAGNOSTICS_LEVEL, levelOf } from "./diagnostics-level.ts";

const sessionWith = (diagnostics: SessionMessage["diagnostics"]) =>
  ({
    _tag: "session",
    fileName: "a.md",
    title: null,
    showFileName: true,
    width: "1024px",
    fontSize: "16px",
    markdownCss: null,
    codeCss: null,
    scrollMode: "middle",
    smoothScroll: true,
    themeMode: "system",
    ...(diagnostics === undefined ? {} : { diagnostics }),
  }) satisfies SessionMessage;

describe("levelOf", () => {
  it("reads the declared default when no member arrived", () => {
    expect(DEFAULT_DIAGNOSTICS_LEVEL).toBe("summary");
    expect(levelOf(null)).toBe("summary");
    expect(levelOf(sessionWith(undefined))).toBe("summary");
  });

  it("reads the member's three values", () => {
    expect(levelOf(sessionWith("off"))).toBe("off");
    expect(levelOf(sessionWith("summary"))).toBe("summary");
    expect(levelOf(sessionWith("full"))).toBe("full");
  });
});
