import type { BlockId, WireBlock } from "@mdv/core/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { App, type AppProps } from "./app.tsx";
import { defaultDisplay, optionsForMode } from "./display.ts";
import { pageThemesFor } from "./page-theme.ts";
import { emptyPreviewState, type PreviewState } from "./store.ts";
import type { Presets } from "./view-presets.ts";

const display = defaultDisplay();
const presets: Presets = { width: "normal", scale: "normal" };

const noop = () => {};

const DEFAULTS: Omit<AppProps, "state"> = {
  display,
  onThemeChange: noop,
  onToggleLineNumbers: noop,
  mode: "light",
  pageTheme: "mdv-light",
  presets,
  chrome: "nothing",
  onToggleSettings: noop,
  onToggleIssues: noop,
  onCloseChrome: noop,
  onToggleMode: noop,
  onPageThemeChange: noop,
  onPresetChange: noop,
  onExportOpen: noop,
  onExportFormatChange: noop,
  onExportDone: noop,
  onExportDismiss: noop,
};

const TestApp = (props: Partial<Omit<AppProps, "state">> & Pick<AppProps, "state">) => (
  <App {...DEFAULTS} {...props} />
);

const render = (props: Partial<Omit<AppProps, "state">> & Pick<AppProps, "state">): string =>
  renderToStaticMarkup(<TestApp {...props} />);

/** A button's aria-label or its text. The system has no other named control. */
const controlNames = (markup: string): readonly string[] =>
  [...markup.matchAll(/<button[^>]*>[\s\S]*?<\/button>/gu)].map((match) => {
    const label = /aria-label="([^"]+)"/u.exec(match[0])?.[1];
    return label ?? match[0].replace(/^<button[^>]*>|<\/button>$/gu, "");
  });

const panelOf = (markup: string): string => {
  const start = markup.indexOf('id="preview-panel"');
  if (start === -1) return "";
  // The panel runs from its id to whichever neighbour comes first: the issues
  // card or the document landmark.
  const end = [markup.indexOf('id="preview-issues"'), markup.indexOf("<main", start)]
    .filter((index) => index !== -1)
    .reduce((first, index) => Math.min(first, index), markup.length);
  return markup.slice(start, end);
};

const blockOf = (id: string, text: string): WireBlock => ({
  id: id as BlockId,
  hash: id,
  kind: "paragraph",
  range: { startLine: 1, endLine: 1 },
  hast: [
    {
      type: "element",
      tagName: "p",
      properties: {},
      children: [{ type: "text", value: text }],
    },
  ],
});

const unresolvedBlock = (): WireBlock => ({
  id: "m" as BlockId,
  hash: "m",
  kind: "paragraph",
  range: { startLine: 1, endLine: 1 },
  hast: [
    {
      type: "element",
      tagName: "p",
      properties: {},
      children: [
        {
          type: "element",
          tagName: "span",
          properties: {
            dataMdvMentionReason: "lookup_failed",
            dataMdvMentionKind: "user",
            dataMdvMentionSource: "<@123456789012345678>",
          },
          children: [{ type: "text", value: "<@123456789012345678>" }],
        },
      ],
    },
  ],
});

const stateOf = (overrides: Partial<PreviewState>): PreviewState => ({
  ...emptyPreviewState,
  ...overrides,
});

const blockState = (): Pick<PreviewState, "order" | "blocks"> => {
  const block = blockOf("a", "Document text");
  return { order: [block.id], blocks: new Map([[block.id, block]]) };
};

const sessionState = (overrides: Partial<PreviewState["session"]> = {}): PreviewState =>
  stateOf({
    session: {
      _tag: "session",
      fileName: "notes.md",
      title: "Notes",
      showFileName: true,
      width: "900px",
      fontSize: "16px",
      markdownCss: null,
      codeCss: null,
      scrollMode: "middle",
      smoothScroll: true,
      themeMode: "system",
      ...overrides,
    },
  });

describe("App", () => {
  it("renders the title and the error banner together", () => {
    const markup = render({
      state: stateOf({
        title: "Kitchen Sink",
        banner: { stage: "render", message: "boom", tone: "error" },
      }),
    });

    expect(markup).toContain("Kitchen Sink");
    expect(markup).toContain("render: boom");
    expect(markup).toContain("mdv-banner--error");
  });

  it("renders the file name from ready beside the title", () => {
    const markup = render({
      state: stateOf({ fileName: "kitchen-sink.md", title: "Kitchen Sink" }),
    });

    expect(markup).toContain("kitchen-sink.md");
    expect(markup).toContain("Kitchen Sink");
    expect(markup.indexOf("Kitchen Sink")).toBeLessThan(markup.indexOf("kitchen-sink.md"));
  });

  it("keeps the banner inside main and before the article", () => {
    const markup = render({
      state: stateOf({ banner: { stage: "watch", message: "unreadable", tone: "error" } }),
    });
    const main = markup.slice(markup.indexOf("<main"), markup.indexOf("</main>"));

    expect(main).toContain('role="alert"');
    expect(main.indexOf('role="alert"')).toBeLessThan(main.indexOf("<article"));
  });

  it("uses the title as the only h1", () => {
    const markup = render({
      state: stateOf({ title: "Kitchen Sink", fileName: "kitchen-sink.md" }),
    });
    const heading = /<h1[^>]*>(.*?)<\/h1>/u.exec(markup);

    expect(markup.match(/<h1/gu)?.length).toBe(1);
    expect(heading?.[1]).toBe("Kitchen Sink");
  });

  it("uses the file name as the h1 when there is no title", () => {
    const markup = render({ state: stateOf({ fileName: "kitchen-sink.md" }) });

    expect(markup.match(/<h1/gu)?.length).toBe(1);
    expect(/<h1[^>]*>(.*?)<\/h1>/u.exec(markup)?.[1]).toBe("kitchen-sink.md");
  });

  it("does not repeat the file name when it is the h1", () => {
    const markup = render({ state: stateOf({ fileName: "kitchen-sink.md" }) });

    expect(markup.split("kitchen-sink.md").length).toBe(2);
  });

  it("renders no h1 before ready", () => {
    expect(render({ state: emptyPreviewState })).not.toContain("<h1");
  });

  it("renders the file name as text, never as Markdown", () => {
    const markup = render({ state: stateOf({ fileName: "a_b_<c>.md" }) });

    expect(markup).toContain("a_b_&lt;c&gt;.md");
    expect(markup).not.toContain("<b>");
  });

  it("leaves the code-theme sheets to the head and renders no link", () => {
    const markup = render({ state: emptyPreviewState });

    expect(markup).not.toContain("<link");
    expect(markup).toContain('data-inspector="closed"');
  });

  it("puts the three quick controls on the toolbar and no field there", () => {
    const markup = render({ state: emptyPreviewState });
    const header = markup.slice(markup.indexOf("<header"), markup.indexOf("</header>"));

    expect(controlNames(header)).toEqual(["Dark mode", "Line numbers", "Settings"]);
    expect(header).not.toContain("<select");
    expect(header).not.toContain("<input");
    expect(header).toContain('aria-live="polite"');
  });

  it("wires the Settings button to the panel's state", () => {
    const closed = render({ state: emptyPreviewState });
    const open = render({ state: emptyPreviewState, chrome: "settings" });
    const toggleOf = (markup: string): string =>
      /<button[^>]*aria-label="Settings"[^>]*>/u.exec(markup)?.[0] ?? "";

    for (const [markup, expanded] of [
      [closed, "false"],
      [open, "true"],
    ] as const) {
      const toggle = toggleOf(markup);
      expect(toggle).toContain(`aria-expanded="${expanded}"`);
      expect(toggle).toContain('aria-controls="preview-panel"');
      expect(toggle).toContain('data-inspector-toggle="true"');
    }
  });

  it("keeps the closed inspector in the tree, hidden and out of the document", () => {
    const markup = render({ state: emptyPreviewState });
    const panel = panelOf(markup);
    const main = markup.slice(markup.indexOf("<main"));

    expect(panel).toContain("mdv-inspector");
    expect(panel).toContain('data-state="closed"');
    expect(panel).toContain('hidden=""');
    expect(panel).toMatch(/aria-labelledby="[^"]+"/u);
    expect(main).not.toContain('id="preview-panel"');
  });

  it("shows the issues action only while a reason exists", () => {
    const block = unresolvedBlock();
    const state = stateOf({ order: [block.id], blocks: new Map([[block.id, block]]) });

    const markup = render({ state });
    expect(markup).toContain('data-issues-toggle="true"');
    expect(markup).toContain("Issues, 1");
    expect(render({ state: emptyPreviewState })).not.toContain("data-issues-toggle");
  });

  it("opens the issues card with one line per reason", () => {
    const block = unresolvedBlock();
    const state = stateOf({ order: [block.id], blocks: new Map([[block.id, block]]) });

    const markup = render({ state, chrome: "issues" });
    const card = markup.slice(markup.indexOf('id="preview-issues"'));
    expect(card).toContain('data-state="open"');
    expect(card).toContain("the provider did not answer (1)");
  });

  it("shows two titled groups in the open inspector, in order", () => {
    const markup = render({ state: emptyPreviewState, chrome: "settings" });
    const panel = panelOf(markup);
    const groups = [
      ...panel.matchAll(/<section class="mdv-inspector__group"[^>]*>([\s\S]*?)<\/section>/gu),
    ];

    expect(controlNames(panel).toSorted()).toEqual(
      [
        "Close",
        "Code theme",
        "Page theme",
        "Narrow",
        "Normal",
        "Wide",
        "Small",
        "Normal",
        "Large",
      ].toSorted(),
    );
    expect(groups).toHaveLength(2);
    expect(groups[0]?.[1]).toContain(">Appearance</h3>");
    expect(groups[1]?.[1]).toContain(">Reading</h3>");

    const order = [
      panel.indexOf(">Appearance</h3>"),
      panel.indexOf('aria-label="Page theme"'),
      panel.indexOf('aria-label="Code theme"'),
      panel.indexOf(">Reading</h3>"),
      panel.indexOf(">Reading width</legend>"),
      panel.indexOf(">Font scale</legend>"),
    ];
    for (const [index, at] of order.entries()) {
      expect(at, `control ${index} is present`).toBeGreaterThanOrEqual(0);
    }
    expect([...order].toSorted((left, right) => left - right)).toEqual(order);
    expect(markup).not.toMatch(/id="preview-panel"[^>]*hidden/u);
  });

  it("floats the panel as a non-modal dialog and leaves the document interactive", () => {
    const markup = render({ state: emptyPreviewState, chrome: "settings" });
    const panel = panelOf(markup);

    expect(markup).toContain("<div");
    expect(panel).toContain('role="dialog"');
    // Non-modal: no aria-modal, no scrim, and the page keeps its tab order.
    expect(panel).not.toContain('aria-modal="true"');
    expect(panel).not.toContain("mdv-sheet");
    expect(markup).not.toContain("mdv-scrim");
    expect(markup).not.toContain("inert");
  });

  it("keeps the closed panel mounted but hidden, so aria-controls never dangles", () => {
    const markup = render({ state: emptyPreviewState, chrome: "nothing" });

    expect(markup).toContain('id="preview-panel"');
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('data-state="closed"');
    expect(markup).toMatch(/id="preview-panel"[^>]*hidden/u);
    expect(markup).not.toContain("mdv-scrim");
    expect(markup).not.toContain("inert");
  });

  it("presses the dark-mode toggle and swaps its glyph with the mode", () => {
    const light = render({ state: emptyPreviewState, mode: "light" });
    const dark = render({ state: emptyPreviewState, mode: "dark" });

    expect(light).toMatch(/<button[^>]*aria-label="Dark mode"[^>]*aria-pressed="false"/u);
    expect(dark).toMatch(/<button[^>]*aria-label="Dark mode"[^>]*aria-pressed="true"/u);
    expect(light).not.toContain(">Dark mode<");
    expect(light).toContain('<circle cx="12" cy="12" r="4"');
    expect(dark).toContain("M20 14.5A8.5");
  });

  /** The markup from one dropdown's trigger to the next control. */
  const dropdownOf = (markup: string, name: string): string => {
    const start = markup.indexOf(`aria-label="${name}"`);
    const next = markup.indexOf("aria-label=", start + 1);
    return markup.slice(start, next === -1 ? undefined : next);
  };

  it("offers the page-theme dropdown only the active slot's scheme", () => {
    const markup = render({
      state: emptyPreviewState,
      mode: "dark",
      pageTheme: "mdv-dark",
    });
    const field = dropdownOf(markup, "Page theme");
    const values = [...field.matchAll(/data-option-value="([^"]+)"/gu)].map((match) => match[1]);

    expect(values).toEqual(pageThemesFor("dark").map((theme) => theme.name));
    expect(field).toContain('data-value="mdv-dark"');
    expect(field).toContain('data-page-theme-select="dark"');
  });

  it("labels both dropdowns visibly and names them stably", () => {
    const markup = render({ state: emptyPreviewState });

    expect(markup).toMatch(/<span class="mdv-field__label"[^>]*>Page theme<\/span>/u);
    expect(markup).toContain('aria-label="Page theme"');
    expect(markup).toMatch(/<span class="mdv-field__label"[^>]*>Code theme<\/span>/u);
    expect(markup).toContain('aria-label="Code theme"');
  });

  it("offers the active slot's code themes", () => {
    const markup = render({ state: emptyPreviewState, mode: "light" });
    const field = dropdownOf(markup, "Code theme");
    const ids = [...field.matchAll(/data-option-value="([^"]+)"/gu)].map((match) => match[1]);

    expect(ids).toEqual(optionsForMode("light").map((option) => option.id));
    expect(field).toContain(`data-value="${display.light.id}"`);
  });

  it("offers width and scale as three-way segments instead of dropdowns", () => {
    const markup = render({ state: emptyPreviewState });
    const join = (axis: string): string =>
      new RegExp(`data-preset-axis="${axis}">([\\s\\S]*?)</div>`, "u").exec(markup)?.[1] ?? "";
    const width = join("width");
    const scale = join("scale");

    expect(markup).toContain(">Reading width</legend>");
    expect(markup).toContain(">Font scale</legend>");

    for (const [axis, names] of [
      ["width", ["Narrow", "Normal", "Wide"]],
      ["scale", ["Small", "Normal", "Large"]],
    ] as const) {
      const group = axis === "width" ? width : scale;
      expect(group.match(/<button/gu), `${axis} keeps three values visible`).toHaveLength(3);
      expect(group).not.toContain("<select");
      for (const name of names) expect(group).toContain(`aria-label="${name}"`);
    }

    expect(width).toMatch(/aria-label="Normal"[^>]*aria-pressed="true"/u);
    expect(width).toMatch(/aria-label="Narrow"[^>]*aria-pressed="false"/u);
    expect(scale.match(/aria-pressed="true"/gu)).toHaveLength(1);
  });

  it("hosts exactly one polite live region and keeps the banner an alert", () => {
    const markup = render({
      state: stateOf({
        ...blockState(),
        banner: { stage: "render", message: "boom", tone: "error" },
      }),
    });

    expect(markup.match(/aria-live=/gu)?.length).toBe(1);
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain('role="alert"');
  });

  it("renders the line-number toggle and the container attribute", () => {
    const off = render({ state: emptyPreviewState });
    expect(off).toContain('aria-pressed="false"');
    expect(off).toContain("Line numbers");
    expect(off).not.toContain("data-line-numbers=");

    const on = render({
      state: emptyPreviewState,
      display: { ...display, lineNumbers: true },
    });
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain('data-line-numbers="on"');
  });

  it("puts the skip link first inside the banner landmark", () => {
    const markup = render({ state: emptyPreviewState });
    const header = markup.slice(markup.indexOf("<header"), markup.indexOf("</header>"));

    expect(header.indexOf("mdv-skip-link")).toBeLessThan(header.indexOf("mdv-toolbar__identity"));
    expect(header.indexOf("mdv-skip-link")).toBeLessThan(header.indexOf("mdv-toolbar__actions"));
    expect(markup).toContain('href="#preview-document"');
    expect(markup).toContain('id="preview-main"');
    expect(markup).toContain('id="preview-document"');
  });

  it("the reconnecting banner replaces the ended copy and keeps the document", () => {
    const markup = render({ state: stateOf(blockState()), reconnecting: { attempts: 1 } });

    expect(markup).toContain('role="alert"');
    expect(markup).toMatch(/reconnecting/i);
    expect(markup).toContain("Document text");
    expect(markup).not.toContain(":MarkdownPreview");
    expect(markup).not.toContain("The preview ended");
  });

  it("the banner names the restart command from the sixth attempt", () => {
    const fifth = render({ state: emptyPreviewState, reconnecting: { attempts: 5 } });
    const sixth = render({ state: emptyPreviewState, reconnecting: { attempts: 6 } });

    expect(fifth).not.toMatch(/MarkdownPreview/u);
    expect(sixth).toMatch(/MarkdownPreview/u);
  });

  it("an error banner wins over the reconnecting banner", () => {
    const markup = render({
      state: stateOf({
        ...blockState(),
        banner: { stage: "protocol", message: "version mismatch", tone: "error" },
      }),
      reconnecting: { attempts: 6 },
    });

    expect(markup.match(/role="alert"/gu)).toHaveLength(1);
    expect(markup).toContain("protocol: version mismatch");
    expect(markup).not.toMatch(/reconnecting/i);
  });

  it("a cleared banner returns with the next document", () => {
    const markup = render({ state: stateOf(blockState()), reconnecting: null });

    expect(markup).not.toContain('role="alert"');
    expect(markup).not.toMatch(/reconnecting/i);
  });

  it("keeps the last document visible under the banner", () => {
    const markup = renderToStaticMarkup(
      <TestApp
        state={stateOf({
          ...blockState(),
          banner: { stage: "watch", message: "unreadable", tone: "error" },
        })}
      />,
    );

    expect(markup).toContain("Document text");
    expect(markup).toContain("watch: unreadable");
  });

  it("hides the file-name line and keeps the heading", () => {
    const shown = render({ state: sessionState() });
    const hidden = render({ state: sessionState({ showFileName: false }) });

    expect(shown).toContain('class="preview-file-name"');
    expect(shown).toContain("notes.md");
    expect(hidden).not.toContain('class="preview-file-name"');
    expect(hidden).toContain('class="preview-title"');
    expect(hidden).toContain("Notes");
  });

  it("applies width and font size as CSS custom properties", () => {
    const markup = render({ state: sessionState({ width: "1200px", fontSize: "18px" }) });

    expect(markup).toContain("--preview-width:1200px");
    expect(markup).toContain("--preview-font-size:18px");
  });

  it("leaves the session's configured sheets to the head too", () => {
    const markup = render({
      state: sessionState({
        markdownCss: "/stylesheet/markdown/aaaaaaaaaaaaaaaa",
        codeCss: "/stylesheet/code/bbbbbbbbbbbbbbbb",
      }),
    });

    expect(markup).not.toContain("<link");
    expect(markup).not.toContain("data-slot");
  });
});

describe("outline rail", () => {
  const headingBlock = (id: string, text: string): WireBlock => ({
    id: id as BlockId,
    hash: id,
    kind: "heading",
    range: { startLine: 1, endLine: 1 },
    hast: [
      {
        type: "element",
        tagName: "h2",
        properties: { id },
        children: [{ type: "text", value: text }],
      },
    ],
  });

  const sections = (count: number): Pick<PreviewState, "order" | "blocks"> => {
    const blocks = Array.from({ length: count }, (_, index) =>
      headingBlock(`section-${String(index)}`, `Section ${String(index + 1)}`),
    );
    return {
      order: blocks.map((block) => block.id),
      blocks: new Map(blocks.map((b) => [b.id, b])),
    };
  };

  it("lists two or more sections in a labelled nav", () => {
    const markup = render({ state: stateOf(sections(2)) });

    expect(markup).toContain('aria-label="On this page"');
    expect(markup).toContain('href="#section-0"');
    expect(markup).toContain('href="#section-1"');
    expect(markup).toContain('aria-label="Section 2"');
  });

  it("stays out of the way with a single section", () => {
    const markup = render({ state: stateOf(sections(1)) });

    expect(markup).not.toContain("On this page");
  });

  it("reserves the leading gutter only when the rail renders", () => {
    // The CSS gate reads this attribute; leaving it off keeps a short document
    // from losing 248px to a rail that is not there.
    expect(render({ state: stateOf(sections(1)) })).not.toContain('data-outline="on"');
    expect(render({ state: stateOf(sections(2)) })).toContain('data-outline="on"');
  });
});

describe("the export surface", () => {
  const headerOf = (markup: string): string =>
    markup.slice(markup.indexOf("<header"), markup.indexOf("</header>"));

  const sheetOpenState = (format: "pdf" | "html" = "pdf"): PreviewState => ({
    ...sessionState({ canExport: true, exportFormat: format }),
    export: { sheet: true, format, pending: null, cancelling: false, progress: null },
  });

  it("renders no primary when the page has no session member", () => {
    const markup = render({ state: emptyPreviewState });

    expect(controlNames(headerOf(markup))).toEqual(["Dark mode", "Line numbers", "Settings"]);
  });

  it("renders no primary when the session says the buffer cannot be exported", () => {
    const markup = render({ state: sessionState({ canExport: false }) });

    expect(controlNames(headerOf(markup))).toEqual(["Dark mode", "Line numbers", "Settings"]);
  });

  it("renders the primary for canExport true only", () => {
    const allowed = render({ state: sessionState({ canExport: true, exportFormat: "html" }) });
    const absent = render({ state: sessionState() });

    expect(controlNames(headerOf(allowed))).toEqual([
      "Dark mode",
      "Line numbers",
      "Settings",
      "Export",
    ]);
    expect(headerOf(absent)).not.toContain(">Export<");
  });

  it("marks the disclosure attributes the sheet answers to", () => {
    const markup = headerOf(render({ state: sheetOpenState() }));

    expect(markup).toContain('aria-haspopup="dialog"');
    expect(markup).toContain('aria-expanded="true"');
    expect(markup).toContain('aria-controls="preview-export"');
    expect(markup).toContain('data-export-toggle="true"');
  });

  it("makes the toolbar and the document inert while the sheet is open", () => {
    const markup = render({ state: sheetOpenState(), chrome: "settings" });
    const toolbar = headerOf(markup);

    expect(markup).toContain('data-export="open"');
    expect(toolbar).toContain("inert");
    expect(markup.slice(markup.indexOf("<main")).startsWith("<main")).toBe(true);
    expect(markup.match(/<main[^>]*inert/u)).not.toBeNull();
  });

  it("closes the floating inspector when the export sheet opens", () => {
    const markup = render({ state: sheetOpenState(), chrome: "settings" });

    expect(markup).toContain('data-inspector="closed"');
    expect(panelOf(markup)).toContain('data-state="closed"');
    expect(panelOf(markup)).toContain("hidden");
  });

  it("renders the success banner with its tone and the written file", () => {
    const markup = render({
      state: stateOf({
        ...sessionState({ canExport: true }),
        banner: { stage: "export", message: "Exported to notes.pdf", tone: "success" },
      }),
    });

    expect(markup).toContain("mdv-banner--success");
    expect(markup).toContain("Exported to notes.pdf");
  });

  it("names the exporter's stage in the error banner and leaves the sheet idle", () => {
    const markup = render({
      state: {
        ...sheetOpenState(),
        banner: {
          stage: "export",
          message: "Markdown Viewer: the export failed.",
          tone: "error",
          failureStage: "busy",
        },
      },
    });

    expect(markup).toContain("mdv-banner--error");
    expect(markup).toContain("Another export is already running. Try again when it finishes.");
    expect(markup).not.toContain("Markdown Viewer: the export failed.");
    expect(markup).toContain("mdv-export__body--idle");
  });

  it("keeps the export sheet's progress off every live region", () => {
    const markup = render({
      state: {
        ...sheetOpenState(),
        export: {
          sheet: true,
          format: "pdf",
          pending: "pdf",
          cancelling: false,
          progress: { stage: "print", fraction: 3 / 7 },
        },
      },
    });
    const sheet = markup.slice(markup.indexOf('id="preview-export"'));

    expect(sheet).toContain('role="progressbar"');
    expect(sheet).not.toContain("aria-live");
    expect(markup.match(/aria-live=/gu)).toHaveLength(1);
  });
});
