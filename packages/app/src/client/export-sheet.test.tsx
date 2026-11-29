import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ExportSheet, destinationLine, type ExportSheetProps } from "./export-sheet";

const noop = () => {};

const renderExportSheet = (overrides: Partial<ExportSheetProps> = {}): string =>
  renderToStaticMarkup(
    <ExportSheet
      open
      format="pdf"
      fileName="notes.md"
      pending={false}
      cancelling={false}
      progress={null}
      onFormatChange={noop}
      onDone={noop}
      onDismiss={noop}
      {...overrides}
    />,
  );

describe("ExportSheet", () => {
  it("shows the format pair and the derived destination when idle", () => {
    const markup = renderExportSheet();

    expect(markup).toContain(">Format<");
    expect(markup).toContain('aria-label="PDF"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain("mdv-export__destination");
    expect(markup).toContain("notes.pdf");
    expect(markup).toContain(">Cancel<");
    expect(markup).toContain(">Done<");
  });

  it("shows one determinate bar, the stage name and Cancel when running", () => {
    const markup = renderExportSheet({
      pending: true,
      progress: { stage: "print", fraction: 3 / 7 },
    });

    expect(markup).toContain('role="progressbar"');
    expect(markup).toContain('aria-valuenow="43"');
    expect(markup).toContain('aria-valuemin="0"');
    expect(markup).toContain('aria-valuemax="100"');
    expect(markup).toContain('aria-valuetext="Printing"');
    expect(markup).toContain('aria-label="Export"');
    expect(markup).toContain("Printing");
    expect(markup).toContain(">Cancel<");
    expect(markup).not.toContain(">Done<");
    expect(markup).not.toContain(">Format<");
  });

  it("shows 0% under a Starting line before the first frame", () => {
    const markup = renderExportSheet({ pending: true });

    expect(markup).toContain('aria-valuenow="0"');
    expect(markup).toContain("Starting…");
    expect(markup).toContain(">Cancel<");
  });

  it("renders the idle body with Done and Cancel disabled while a cancel is unsettled", () => {
    const markup = renderExportSheet({ cancelling: true });

    expect(markup).toContain("mdv-export__body--idle");
    expect(markup).toContain("notes.pdf");
    // The format pair, Cancel and Done all wait for the answering frame.
    expect(markup.match(/disabled=""/gu)).toHaveLength(4);
  });

  it("stays mounted and hidden while closed, with no scrim", () => {
    const markup = renderExportSheet({ open: false });

    expect(markup).toContain('id="preview-export"');
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toContain("hidden");
    expect(markup).not.toContain("mdv-scrim");
  });

  it("names no live region on the bar", () => {
    const markup = renderExportSheet({ pending: true, progress: { stage: "write", fraction: 1 } });

    expect(markup).not.toContain("aria-live");
    expect(markup).not.toContain('role="status"');
  });
});

describe("destinationLine", () => {
  it("names the displayed stem with the chosen extension", () => {
    expect(destinationLine({ fileName: "notes.md", format: "html" })).toBe("notes.html");
    expect(destinationLine({ fileName: "notes", format: "pdf" })).toBe("notes.pdf");
    expect(destinationLine({ fileName: "notes.final.md", format: "pdf" })).toBe("notes.final.pdf");
  });
});
