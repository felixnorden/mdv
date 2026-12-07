// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the export sheet's fidelity is the experiment.
/**
 * The export sheet's region, and the sheet the arm paints from it. The four
 * intents are Model changes: two of them close, one picks a format, and one
 * confirms an export this arm does not generate. Nothing here sends a frame,
 * because there is nothing to send it with — the absence is a field, and the
 * source scan at the end proves it is the only place the absence is written.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { TestHost } from "effect/ui/testing";
import { describe, expect, it } from "vitest";

import type * as View from "effect/ui/View";

import type { SessionMessage } from "@mdv/core/protocol";
import { exportSheetMarkup } from "./chrome-cases.tsx";
import { exportView, EXPORT_ID, EXPORT_TITLE_ID } from "./view/export.ts";
import { markupTree, normalizeIds, testNode, type Tree } from "./markup-token.ts";
import { FrameMessage } from "./messages.ts";
import { frameProps } from "./test-frame.ts";
import {
  initPortModel,
  withExportConfirmed,
  withExportDismissed,
  withExportFormatChosen,
  withExportOpened,
  withMessage,
  type PortModel,
} from "./update.ts";

const here = fileURLToPath(new URL(".", import.meta.url));

/** Every ported production source, as the scan reads them. */
const portedSources = (): readonly { readonly file: string; readonly text: string }[] =>
  readdirSync(here, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => ({ file: name, text: readFileSync(path.join(here, name), "utf8") }));

const SESSION: SessionMessage = {
  _tag: "session",
  fileName: "notes.md",
  showFileName: true,
  exportFormat: "html",
  canExport: true,
} as SessionMessage;

const portModel = (session: SessionMessage | null = SESSION): PortModel =>
  initPortModel(frameProps({ session }));

const Probe = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>) =>
  Html.component({
    name: "ExportProbe",
    props: Schema.Struct({}),
    model: Schema.Null,
    message: FrameMessage,
  }).make({ init: () => null, update: ($) => $, view });

/** The wrapper the export's two nodes sit in, so the scrim compares too. */
const portWrapper = (
  view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>,
): Promise<Tree> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* TestHost.mount(
        Probe((h) => h.div.children(view(h))),
        {},
      );
      const wrapper = root.container.children?.[0];
      const mounted = wrapper === undefined ? null : testNode(wrapper);
      if (mounted === null) throw new Error("the export sheet painted nothing");
      return mounted;
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  );

describe("the export region", () => {
  it("opens on the session's preferred format and closes the panels", () => {
    const model = portModel();
    const opened = withExportOpened(model);

    expect(opened.frame.states.exporting).toBe(true);
    expect(opened.frame.states.chrome).toBe("none");
    // The session prefers HTML here; the sheet opens on that preference.
    expect(opened.frame.export).toEqual({
      format: "html",
      preferred: "html",
      canExport: true,
      generation: "absent",
    });
  });

  it("reads `pdf` and no destination before a session arrives", () => {
    const model = portModel(null);

    expect(model.frame.export).toEqual({
      format: "pdf",
      preferred: "pdf",
      canExport: false,
      generation: "absent",
    });
  });

  it("resets the format on every open, as today's page does", () => {
    const opened = withExportFormatChosen(withExportOpened(portModel()), "pdf");
    expect(opened.frame.export.format).toBe("pdf");

    // Closing keeps the pick; opening again takes the session's preference back.
    const reopened = withExportOpened(withExportConfirmed(opened));
    expect(reopened.frame.export.format).toBe("html");
    expect(reopened.frame.export.generation).toBe("absent");
  });

  it("changes one field on a format press, and nothing else", () => {
    const opened = withExportOpened(portModel());
    const chosen = withExportFormatChosen(opened, "pdf");

    expect(chosen.frame.export.format).toBe("pdf");
    // The states object is the one the open produced: a press moves no state.
    expect(chosen.frame.states).toBe(opened.frame.states);
    expect(withExportFormatChosen(chosen, "pdf")).toBe(chosen);
  });

  it("settles on cancel, dismiss and confirm, and records no file", () => {
    const opened = withExportOpened(portModel());

    for (const closed of [withExportDismissed(opened), withExportConfirmed(opened)]) {
      expect(closed.frame.states.exporting).toBe(false);
      expect(closed.frame.export.format).toBe("html");
      expect(closed.frame.export.generation).toBe("absent");
      // The closed model is what a second close returns: no render is owed.
      expect(withExportDismissed(closed)).toBe(closed);
      expect(withExportConfirmed(closed)).toBe(closed);
    }

    const model = portModel();
    expect(withExportDismissed(model)).toBe(model);
    expect(withExportConfirmed(model)).toBe(model);
  });

  it("keeps the reader's format across a document change", () => {
    const chosen = withExportFormatChosen(withExportOpened(portModel()), "pdf");
    const next = withMessage(chosen, frameProps({ session: SESSION }), {
      _tag: "snapshot",
      seq: 1,
      order: [],
      blocks: [],
    } as never);

    // The newest session re-derives the preference; the pick survives it.
    expect(next.frame.export.format).toBe("pdf");
    expect(next.frame.export.preferred).toBe("html");
  });

  it("writes the absence where a reader looks, and sends nothing anywhere", () => {
    const sources = portedSources();
    const mount = sources.find((source) => source.file === "mount.ts")?.text ?? "";
    const confirmed = mount.split("\n").find((line) => line.includes("ExportConfirmed:")) ?? "";

    // The intent is one Model change: no Command, no effect, no socket frame.
    expect(confirmed).toContain("$.set(withExportConfirmed($.model))");
    expect(confirmed).not.toContain(".run(");
    // No ported module names the wire's two export frames or a progress bar.
    for (const source of sources) {
      expect(source.text, source.file).not.toContain("exportCancel");
      expect(source.text, source.file).not.toContain('_tag: "export"');
      expect(source.text, source.file).not.toContain("progressbar");
    }
  });
});

describe("the export sheet view", () => {
  /** The scaffold's wrapper, then the test's: the second is React's own `<div>`. */
  const wrapperOf = async (open: boolean, format: "pdf" | "html" = "pdf"): Promise<Tree> => {
    const outer = await portWrapper((h) =>
      h.div.children(...exportView(h, { open, format, fileName: "notes.md" })),
    );
    const wrapper = outer.children[0];
    if (wrapper === undefined) throw new Error("the export painted no wrapper");
    return wrapper;
  };

  const equal = (react: string, ported: Tree): void => {
    expect(normalizeIds(ported)).toEqual(normalizeIds(markupTree(react)));
  };

  it("is React's sheet, body for body, while open", async () => {
    const react = exportSheetMarkup({ open: true, format: "pdf", fileName: "notes.md" });
    const ported = await wrapperOf(true);

    // The wrapper, the scrim and the section, in today's order and spelling.
    equal(react, ported);
    const [scrim, sheet] = ported.children;
    expect(scrim?.attrs["class"]).toBe("mdv-scrim");
    expect(scrim?.attrs["aria-label"]).toBe("Close Export");
    expect(scrim?.attrs["tabindex"]).toBe("-1");
    if (sheet === undefined) throw new Error("the sheet painted no section");

    expect(sheet.attrs["id"]).toBe(EXPORT_ID);
    expect(sheet.attrs["role"]).toBe("dialog");
    expect(sheet.attrs["aria-modal"]).toBe("true");
    expect(sheet.attrs["data-state"]).toBe("open");
    expect(sheet.attrs["hidden"]).toBeUndefined();
    const head = sheet.children[0];
    expect(head?.children[0]?.attrs["id"]).toBe(EXPORT_TITLE_ID);
    expect(head?.children[0]?.children[0]?.attrs["text"]).toBe("Export");
    // The destination's line names the displayed stem and the chosen format.
    const destination = sheet.children[1]?.children[1];
    expect(destination?.attrs["class"]).toBe("mdv-export__destination");
    expect(destination?.attrs["aria-label"]).toBe("Destination");
    expect(destination?.children[0]?.attrs["text"]).toBe("notes.pdf");
  });

  it("names the other extension when the format moves", async () => {
    const react = exportSheetMarkup({ open: true, format: "html", fileName: "notes.md" });
    const ported = await wrapperOf(true, "html");
    const sheet = ported.children[1];
    if (sheet === undefined) throw new Error("the sheet painted no section");

    equal(react, ported);
    expect(sheet.children[1]?.children[1]?.children[0]?.attrs["text"]).toBe("notes.html");
    // The pressed segment follows the format, and only one is pressed.
    const segments = sheet.children[1]?.children[0]?.children[1]?.children ?? [];
    expect(segments.map((segment) => segment.attrs["aria-pressed"])).toEqual(["false", "true"]);
  });

  it("stays mounted and hidden while closed, with no scrim", async () => {
    const react = exportSheetMarkup({ open: false, format: "pdf", fileName: "notes.md" });
    const ported = await wrapperOf(false);

    expect(ported.children).toHaveLength(1);
    const sheet = ported.children[0];
    if (sheet === undefined) throw new Error("the sheet painted no section");
    equal(react, ported);
    expect(sheet.attrs["hidden"]).toBe("");
    expect(sheet.attrs["data-state"]).toBe("closed");
  });

  it("names no live region and no progress bar anywhere", async () => {
    const ported = await wrapperOf(true);
    const markup = JSON.stringify(ported);

    expect(markup).not.toContain("aria-live");
    expect(markup).not.toContain("progressbar");
    expect(markup).not.toContain("mdv-export__body--running");
  });
});
