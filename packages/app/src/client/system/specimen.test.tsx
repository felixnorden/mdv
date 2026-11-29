import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Specimen } from "./specimen";

const sectionOf = (markup: string, id: string): string => {
  const start = markup.indexOf(`aria-labelledby="${id}"`);
  const end = markup.indexOf("</section>", markup.indexOf(`id="${id}"`));
  return start === -1 || end === -1 ? "" : markup.slice(start, end);
};

describe("the specimen's export section", () => {
  const markup = renderToStaticMarkup(<Specimen />);

  it("shows the toolbar's one primary", () => {
    const toolbar = markup.slice(markup.indexOf('class="mdv-toolbar"'));
    const header = toolbar.slice(0, toolbar.indexOf("</header>"));

    expect(header.match(/mdv-button--primary/gu)).toHaveLength(1);
    expect(header).toContain(">Export<");
    expect(header).toContain('aria-controls="preview-export"');
    expect(header).toContain('aria-haspopup="dialog"');
  });

  it("shows both sheet bodies with fixed props", () => {
    const idle = markup.slice(markup.indexOf('id="specimen-export-idle"'));
    const running = markup.slice(markup.indexOf('id="specimen-export-running"'));

    expect(idle).toContain("mdv-export__body--idle");
    expect(idle).toContain("notes.pdf");
    expect(running).toContain("mdv-export__body--running");
    expect(running).toContain("Printing");
  });

  it("ships the export section without a 'Not wired' mark", () => {
    expect(sectionOf(markup, "specimen-export")).not.toContain("Not wired");
    expect(markup).toContain("Export");
  });
});
