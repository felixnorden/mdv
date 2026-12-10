import { describe, expect, it } from "vitest";

import { EXPORT_FAILURE_STAGES } from "../export/build.ts";
import { bannerSentence, failureSentence } from "./export-copy.ts";
import { destinationLine } from "./export-destination.ts";

describe("export failure copy", () => {
  it("names every stage in one sentence and no sentence carries a path", () => {
    for (const stage of EXPORT_FAILURE_STAGES) {
      const sentence = failureSentence(stage);
      expect(sentence).not.toBe("");
      expect(sentence).not.toContain("/");
    }

    expect(failureSentence("discover")).toBe(
      "This export needs a print engine, and none was found on this machine.",
    );
    expect(failureSentence("busy")).toBe(
      "Another export is already running. Try again when it finishes.",
    );
  });

  it("falls back to the frame's message when the stage is unknown or absent", () => {
    expect(failureSentence("compress")).toBe("The export failed.");

    expect(
      bannerSentence({
        stage: "export",
        failureStage: "compress",
        message: "Markdown Viewer: the export failed.",
      }),
    ).toBe("Markdown Viewer: the export failed.");

    expect(
      bannerSentence({ stage: "export", message: "Markdown Viewer: no export is running." }),
    ).toBe("Markdown Viewer: no export is running.");
  });

  it("keeps the stage prefix for a frame that is not an export failure", () => {
    expect(bannerSentence({ stage: "render", message: "boom" })).toBe("render: boom");
  });

  it("prints the stage's sentence for a known export failure", () => {
    expect(
      bannerSentence({
        stage: "export",
        failureStage: "print",
        message: "Markdown Viewer: the export failed.",
      }),
    ).toBe("The page could not be printed.");
  });
});

describe("the destination line", () => {
  it("names the displayed stem with the chosen extension", () => {
    expect(destinationLine({ fileName: "notes.md", format: "html" })).toBe("notes.html");
    expect(destinationLine({ fileName: "notes.md", format: "pdf" })).toBe("notes.pdf");
  });

  it("appends the extension when the name has none", () => {
    expect(destinationLine({ fileName: "notes", format: "pdf" })).toBe("notes.pdf");
  });

  it("keeps a leading dot, because it does not start an extension", () => {
    expect(destinationLine({ fileName: ".prettierrc", format: "pdf" })).toBe(".prettierrc.pdf");
  });
});
