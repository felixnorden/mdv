import { Result } from "effect";
import { describe, expect, it } from "vitest";

import { rejectionMessage } from "../config/validate.ts";
import { exportOptionsOf, type ExportOptions } from "./options.ts";

const optionsOf = (values: unknown): ExportOptions => Result.getOrThrow(exportOptionsOf(values));

const failureOf = (values: unknown): string => {
  const result = exportOptionsOf(values);
  if (Result.isFailure(result)) return rejectionMessage(result.failure);
  throw new Error("expected a rejection");
};

const rejectionOf = (values: unknown) => {
  const result = exportOptionsOf(values);
  if (Result.isSuccess(result)) throw new Error("expected a rejection");
  return result.failure;
};

describe("export options", () => {
  it("returns the declared defaults when the envelope is empty", () => {
    expect(optionsOf([])).toEqual({
      pageSize: { name: "A4", orientation: null },
      margins: "20mm",
      header: true,
      footer: false,
      toc: false,
      printTheme: "light",
      codeSheets: { light: null, dark: null },
    });
  });

  it("reads an orientation word when export.page_size carries one", () => {
    const landscape = optionsOf([
      {
        key: "export.page_size",
        value: "A4 landscape",
        source: "g:markdown_viewer_export_page_size",
      },
    ]);
    const letter = optionsOf([
      {
        key: "export.page_size",
        value: "Letter",
        source: "g:markdown_viewer_export_page_size",
      },
    ]);

    expect(landscape.pageSize).toEqual({ name: "A4", orientation: "landscape" });
    expect(letter.pageSize).toEqual({ name: "Letter", orientation: null });
  });

  it("rejects an unknown size with the four-field config message", () => {
    expect(
      failureOf([
        {
          key: "export.page_size",
          value: "B4",
          source: "g:markdown_viewer_export_page_size",
        },
      ]),
    ).toBe(
      "invalid configuration: key export.page_size, expected A4|Letter|Legal|A3|A5, received B4, source g:markdown_viewer_export_page_size",
    );
  });

  it("rejects an unknown print theme", () => {
    const rejection = rejectionOf([
      { key: "theme.print", value: "system", source: "g:markdown_viewer_theme_print" },
    ]);

    expect(rejection.expected).toBe("light|dark");
    expect(rejection).toMatchObject({
      key: "theme.print",
      received: "system",
      source: "g:markdown_viewer_theme_print",
    });
  });

  it("accepts a dark print theme but builds the light document", () => {
    // Dark export ships later. Until then the key is validated and ignored, so
    // a stale adapter cell cannot produce a half-styled dark file.
    const dark = optionsOf([
      { key: "theme.print", value: "dark", source: "g:markdown_viewer_theme_print" },
    ]);
    const light = optionsOf([
      { key: "theme.print", value: "light", source: "g:markdown_viewer_theme_print" },
    ]);

    expect(dark.printTheme).toBe("light");
    expect(light.printTheme).toBe("light");
  });

  it("rejects a key the export does not read", () => {
    const rejection = rejectionOf([
      { key: "logging.level", value: "debug", source: "g:markdown_viewer_logging_level" },
    ]);

    expect(rejection.reason).toBe("not-sendable");
    expect(rejection.key).toBe("logging.level");
  });

  it("keeps the declaration's value when an entry carries the null sentinel", () => {
    expect(
      optionsOf([
        { key: "export.margins", value: null, source: "g:markdown_viewer_export_margins" },
      ]).margins,
    ).toBe("20mm");
  });
});
