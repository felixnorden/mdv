import { exportOptionEntries, exportOptionsOf } from "@mdv/core/export";
import { describe, expect, it } from "vitest";

import type { NormalizedConfiguration } from "@mdv/core/config";

/**
 * The page request's option envelope: the projection the session hands the slot
 * must be the shape the exporter's own validation accepts, so a configured value
 * survives the trip and a bad one is named by the exporter, not guessed at the
 * boundary.
 */
describe("the page request's option envelope", () => {
  // A process-class key never rides a configuration frame, so the record is
  // built here rather than validated: this is the shape the entrypoint's
  // configuration cell holds after the declaration's defaults are merged.
  const configurationOf = (
    values: Readonly<Record<string, { readonly value: unknown; readonly source: string }>>,
  ): NormalizedConfiguration => ({ values }) as unknown as NormalizedConfiguration;

  const projectionOf = (
    values: Readonly<Record<string, { readonly value: unknown; readonly source: string }>>,
  ) => exportOptionEntries(configurationOf(values));

  it("projects the live configuration into the envelope the validation accepts", () => {
    const projected = projectionOf({
      "export.page_size": { value: "Letter", source: "file:.markdown-viewer/config.toml" },
    });

    expect(projected.map((entry) => entry.key)).toEqual([
      "export.footer",
      "export.format",
      "export.header",
      "export.margins",
      "export.page_size",
      "export.toc",
      "theme.print",
      "theme.code_light",
      "theme.code_dark",
    ]);

    const parsed = exportOptionsOf(projected);
    expect(parsed._tag).toBe("Success");
    if (parsed._tag === "Success") expect(parsed.success.pageSize.name).toBe("Letter");
  });

  it("carries a wrong value through, so the export's own validation names its four fields", () => {
    const parsed = exportOptionsOf(
      projectionOf({
        "export.toc": { value: "sometimes", source: "file:.markdown-viewer/config.toml" },
      }),
    );

    expect(parsed._tag).toBe("Failure");
    if (parsed._tag === "Failure") {
      expect(parsed.failure).toMatchObject({
        key: "export.toc",
        expected: "boolean",
        received: "sometimes",
        source: "file:.markdown-viewer/config.toml",
      });
    }
  });
});
