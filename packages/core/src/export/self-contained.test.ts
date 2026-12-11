import { Array as Arr, Result } from "effect";
import type { ElementContent } from "hast";
import { describe, expect, it } from "vitest";

import type { Block, DocumentModel } from "../render/document.ts";
import { blockBodyHtml } from "../render/to-html.ts";
import { buildExportDocument } from "./document.ts";
import type { ExportOptions } from "./options.ts";
import { survivingAddresses } from "./self-contained.ts";

const options: ExportOptions = {
  pageSize: { name: "A4", orientation: null },
  margins: "20mm",
  header: true,
  footer: false,
  toc: false,
  printTheme: "light",
  codeSheets: { light: null, dark: null },
};

const block = (hast: readonly ElementContent[]): Block => ({
  kind: "html",
  range: { startLine: 1, endLine: 1 },
  hash: "0",
  hast,
});

const htmlOf = (image: string): string => {
  const model: DocumentModel = {
    title: "A",
    optionsHash: "0",
    headings: [],
    blocks: [
      block([
        {
          type: "element",
          tagName: "img",
          properties: { src: image },
          children: [],
        },
        {
          type: "element",
          tagName: "a",
          properties: { href: "../other.md" },
          children: [{ type: "text", value: "other" }],
        },
      ]),
    ],
  };

  const built = buildExportDocument({
    model,
    options,
    blocks: Arr.filter(
      Arr.map(model.blocks, (entry) => ({ id: entry.hash, html: blockBodyHtml(entry) })),
      (entry) => entry.html !== "",
    ),
    parts: {
      clientCss: "@font-face{font-family:X;src:url(data:font/woff2;base64,AA==)}",
      tokenCss: ":root{--mdv-background:#fff}",
      scripts: {},
    },
  });
  if (Result.isFailure(built)) throw new Error("expected a document");
  return built.success;
};

describe("self-containment scan", () => {
  it("finds nothing when every address was resolved", () => {
    expect(survivingAddresses(htmlOf("data:image/png;base64,AA=="))).toEqual([]);
  });

  it("finds the one address a caller left behind", () => {
    expect(survivingAddresses(htmlOf("/local/a.png"))).toEqual(["/local/a.png"]);
  });

  it("finds a stylesheet link, a srcset entry, and a CSS url", () => {
    const html = Arr.join(
      [
        '<link rel="stylesheet" href="sheet.css">',
        '<img srcset="a.png 1x, data:image/png;base64,AA== 2x" src="data:,">',
        "<style>p{background:url(https://example.test/a.png)}</style>",
      ],
      "\n",
    );

    expect(survivingAddresses(html)).toEqual(["a.png", "sheet.css", "https://example.test/a.png"]);
  });
});
