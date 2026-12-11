import { Array as Arr, Record as Rec, Result } from "effect";
import { describe, expect, it } from "vitest";

import { configKeys } from "./declaration.ts";
import { themeNames } from "../theme/registry.ts";
import { validateConfiguration } from "./validate.ts";

const nonContainer = (): number => Arr.filter(configKeys(), (key) => !key.container).length;

describe("server configuration validation", () => {
  it("accepts the declaration's defaults and the frame's own values", () => {
    const result = validateConfiguration([
      {
        key: "render.markdown_it",
        value: { breaks: true },
        source: "setup:render.markdown_it",
      },
    ]);

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isFailure(result)) return;

    expect(Rec.keys(result.success.values)).toHaveLength(nonContainer());
    expect(result.success.values["render.markdown_it"]).toEqual({
      value: { breaks: true },
      source: "setup:render.markdown_it",
    });
    expect(result.success.values["preview.width"]).toEqual({ value: "1024px", source: "default" });
  });

  it("a frame replaces the cell, so an omitted key returns to its default", () => {
    const result = validateConfiguration([
      { key: "preview.width", value: "1200px", source: "setup:preview.width" },
    ]);

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isFailure(result)) return;
    expect(result.success.values["preview.width"]?.value).toBe("1200px");

    const reverted = validateConfiguration([]);
    expect(Result.isSuccess(reverted)).toBe(true);
    if (Result.isFailure(reverted)) return;
    expect(reverted.success.values["preview.width"]).toEqual({
      value: "1024px",
      source: "default",
    });
  });

  it("rejects an unknown key and a wrong type with the four fields", () => {
    const unknown = validateConfiguration([
      { key: "preview.invented", value: 1, source: "setup:preview.invented" },
    ]);
    expect(Result.isFailure(unknown)).toBe(true);
    if (Result.isFailure(unknown)) {
      expect(unknown.failure.reason).toBe("unknown");
      expect(unknown.failure).toEqual({
        reason: "unknown",
        key: "preview.invented",
        expected: "a declared key",
        received: "1",
        source: "setup:preview.invented",
      });
    }

    const wrongType = validateConfiguration([
      { key: "scroll.mode", value: "diagonal", source: "setup:scroll.mode" },
    ]);
    expect(Result.isFailure(wrongType)).toBe(true);
    if (Result.isFailure(wrongType)) {
      expect(wrongType.failure).toEqual({
        reason: "type",
        key: "scroll.mode",
        expected: "middle|top|relative",
        received: "diagonal",
        source: "setup:scroll.mode",
      });
    }
  });

  it("rejects a carrier the frame must not carry", () => {
    for (const key of ["export.format", "preview.options", "preview.auto_start"]) {
      const result = validateConfiguration([{ key, value: true, source: "setup:x" }]);
      expect(Result.isFailure(result), key).toBe(true);
      if (Result.isFailure(result)) {
        expect(result.failure.reason, key).toBe("not-sendable");
        expect(result.failure.key, key).toBe(key);
        expect(result.failure.expected, key).toBe("a server-owned key");
        expect(result.failure.received, key).toBe("true");
        expect(result.failure.source, key).toBe("setup:x");
      }
    }
  });

  it("rejects a page theme name its key does not admit, with the four fields", () => {
    const result = validateConfiguration([
      { key: "theme.page_light", value: "dracula", source: "setup:theme.page_light" },
    ]);

    expect(Result.isSuccess(result)).toBe(false);
    if (Result.isSuccess(result)) return;
    expect(result.failure).toEqual({
      reason: "type",
      key: "theme.page_light",
      expected: Arr.join(themeNames("page", "light"), "|"),
      received: "dracula",
      source: "setup:theme.page_light",
    });
  });

  it("accepts a legal page theme name from the frame", () => {
    const result = validateConfiguration([
      {
        key: "theme.page_dark",
        value: "catppuccin-mocha",
        source: "g:markdown_viewer_theme_page_dark",
      },
    ]);

    expect(Result.isSuccess(result)).toBe(true);
    if (Result.isFailure(result)) return;
    expect(result.success.values["theme.page_dark"]).toEqual({
      value: "catppuccin-mocha",
      source: "g:markdown_viewer_theme_page_dark",
    });
  });

  it("rejects a values member that is not an array", () => {
    const result = validateConfiguration({ preview: { width: "1px" } });

    expect(Result.isSuccess(result)).toBe(false);
    if (Result.isFailure(result)) expect(result.failure.reason).toBe("shape");
  });
});
