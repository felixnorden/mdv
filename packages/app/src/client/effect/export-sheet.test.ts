// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the export sheet's fidelity is the experiment.
/**
 * The export sheet's region, and the sheet the arm paints from it. The four
 * intents are Model changes: two of them close or cancel, one picks a format,
 * and Done records one request that the two Commands send. The running body is
 * React's, bar and stage included; the source scan at the end proves the wire's
 * two export frames are named in the one module that owns the page's send.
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
import { exportView, EXPORT_ID, EXPORT_TITLE_ID, type ExportViewInput } from "./view/export.ts";
import { markupTree, normalizeIds, testNode, type Tree } from "./markup-token.ts";
import { FrameMessage } from "./messages.ts";
import { applyServerMessage } from "../store.ts";
import { frameProps } from "./test-frame.ts";
import {
  initPortModel,
  withExportDismissed,
  withExportFormatChosen,
  withExportOpened,
  withExportRequested,
  withExportSettled,
  withIngested,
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

const idleRegion = {
  running: false,
  cancelling: false,
  progress: null,
} as const;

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
      ...idleRegion,
    });
  });

  it("reads `pdf` and no destination before a session arrives", () => {
    const model = portModel(null);

    expect(model.frame.export).toEqual({
      format: "pdf",
      preferred: "pdf",
      canExport: false,
      ...idleRegion,
    });
  });

  it("resets the format on every open, as today's page does", () => {
    const opened = withExportFormatChosen(withExportOpened(portModel()), "pdf");
    expect(opened.frame.export.format).toBe("pdf");

    // Closing keeps the pick; opening again takes the session's preference back.
    const reopened = withExportOpened(withExportDismissed(opened));
    expect(reopened.frame.export.format).toBe("html");
    expect(reopened.frame.export.running).toBe(false);
  });

  it("changes one field on a format press, and nothing else", () => {
    const opened = withExportOpened(portModel());
    const chosen = withExportFormatChosen(opened, "pdf");

    expect(chosen.frame.export.format).toBe("pdf");
    // The states object is the one the open produced: a press moves no state.
    expect(chosen.frame.states).toBe(opened.frame.states);
    expect(withExportFormatChosen(chosen, "pdf")).toBe(chosen);
  });

  it("records one request on Done, and a refusal changes no Model", () => {
    const opened = withExportOpened(portModel());
    const requested = withExportRequested(opened);

    // The request is in flight until a frame answers it, so the sheet runs.
    expect(requested.frame.export.running).toBe(true);
    expect(requested.document.export.pending).toBe("html");
    expect(requested.frame.states.exporting).toBe(true);
    // A second press is refused by the reducer rather than racing the first.
    expect(withExportRequested(requested)).toBe(requested);
  });

  it("cancels a request instead of closing the sheet, and waits for its frame", () => {
    const requested = withExportRequested(withExportOpened(portModel()));
    const cancelling = withExportDismissed(requested);

    // The sheet stays open on the idle body while the cancel is unanswered.
    expect(cancelling.frame.states.exporting).toBe(true);
    expect(cancelling.frame.export).toEqual({
      format: "html",
      preferred: "html",
      canExport: true,
      running: false,
      cancelling: true,
      progress: null,
    });
    // A second dismissal waits: the answer can only come from the socket.
    expect(withExportDismissed(cancelling)).toBe(cancelling);
  });

  it("closes on a written result and stays open on a cancelled one", () => {
    const requested = withExportRequested(withExportOpened(portModel()));
    const written = withExportSettled(requested, {
      _tag: "exportResult",
      outcome: "written",
      fileName: "notes.html",
      format: "html",
    });
    const cancelled = withExportSettled(requested, {
      _tag: "exportResult",
      outcome: "cancelled",
      fileName: "notes.html",
      format: "html",
    });

    expect(written.frame.states.exporting).toBe(false);
    expect(cancelled.frame.states.exporting).toBe(true);
  });

  it("closes an idle sheet, and records no file on either way out", () => {
    const opened = withExportOpened(portModel());
    const closed = withExportDismissed(opened);

    expect(closed.frame.states.exporting).toBe(false);
    expect(closed.frame.export.format).toBe("html");
    expect(closed.frame.export.running).toBe(false);
    // The closed model is what a second close returns: no render is owed.
    expect(withExportDismissed(closed)).toBe(closed);

    const model = portModel();
    expect(withExportDismissed(model)).toBe(model);
  });

  it("keeps the reader's format across a document change", () => {
    const chosen = withExportFormatChosen(withExportOpened(portModel()), "pdf");
    const message = {
      _tag: "snapshot",
      seq: 1,
      order: [],
      blocks: [],
    } as never;
    const next = withIngested(
      chosen,
      frameProps({ session: SESSION }),
      applyServerMessage(chosen.document, message),
    );

    // The newest session re-derives the preference; the pick survives it.
    expect(next.frame.export.format).toBe("pdf");
    expect(next.frame.export.preferred).toBe("html");
  });

  it("sends both export frames from the one module that owns the page's send", () => {
    const sources = portedSources();
    const mount = sources.find((source) => source.file === "mount.ts")?.text ?? "";

    // Done is one request plus one Command; a dismissal runs the cancel only
    // while a request is in flight, so an idle sheet just closes.
    expect(mount).toContain("withExportRequested($.model)");
    expect(mount).toContain("StartExport.make(");
    expect(mount).toContain("CancelExport.make(");
    expect(mount).toContain("document.export.pending !== null");

    for (const source of sources) {
      const wireFrames =
        source.text.includes("exportCancel") || source.text.includes('_tag: "export"');
      if (wireFrames) expect(source.file, "the frames' one module").toBe("infrastructure.ts");
      if (source.text.includes("progressbar")) {
        expect(source.file, "the bar's one recipe").toBe("view/export.ts");
      }
    }
  });
});

describe("the export sheet view", () => {
  /** The scaffold's wrapper, then the test's: the second is React's own `<div>`. */
  const wrapperOf = async (input: Partial<ExportViewInput> = {}): Promise<Tree> => {
    const outer = await portWrapper((h) =>
      h.div.children(
        ...exportView(h, {
          open: true,
          format: "pdf",
          fileName: "notes.md",
          running: false,
          cancelling: false,
          progress: null,
          ...input,
        }),
      ),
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
    const ported = await wrapperOf();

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
    const ported = await wrapperOf({ format: "html" });
    const sheet = ported.children[1];
    if (sheet === undefined) throw new Error("the sheet painted no section");

    equal(react, ported);
    expect(sheet.children[1]?.children[1]?.children[0]?.attrs["text"]).toBe("notes.html");
    // The pressed segment follows the format, and only one is pressed.
    const segments = sheet.children[1]?.children[0]?.children[1]?.children ?? [];
    expect(segments.map((segment) => segment.attrs["aria-pressed"])).toEqual(["false", "true"]);
  });

  it("is React's running body while a request is in flight", async () => {
    const progress = { stage: "build", fraction: 0.5 } as const;
    const react = exportSheetMarkup({
      open: true,
      format: "html",
      fileName: "notes.md",
      pending: true,
      progress,
    });
    const ported = await wrapperOf({ format: "html", running: true, progress });

    equal(react, ported);
    const body = ported.children[1]?.children[1];
    expect(body?.attrs["class"]).toBe("mdv-export__body mdv-export__body--running");
    const bar = body?.children[0];
    expect(bar?.attrs["role"]).toBe("progressbar");
    expect(bar?.attrs["aria-valuenow"]).toBe("50");
    expect(bar?.attrs["aria-valuetext"]).toBe("Building the page");
    expect(body?.children[1]?.attrs["class"]).toBe("mdv-export__stage");
    expect(body?.children[1]?.children[0]?.attrs["text"]).toBe("Building the page");
  });

  it("stays mounted and hidden while closed, with no scrim", async () => {
    const react = exportSheetMarkup({ open: false, format: "pdf", fileName: "notes.md" });
    const ported = await wrapperOf({ open: false });

    expect(ported.children).toHaveLength(1);
    const sheet = ported.children[0];
    if (sheet === undefined) throw new Error("the sheet painted no section");
    equal(react, ported);
    expect(sheet.attrs["hidden"]).toBe("");
    expect(sheet.attrs["data-state"]).toBe("closed");
  });

  it("announces nothing from the sheet itself", async () => {
    const ported = await wrapperOf({ running: true, progress: { stage: "write", fraction: 1 } });
    const markup = JSON.stringify(ported);

    // Progress is not news: the stage is the bar's value text, not a live region.
    expect(markup).not.toContain("aria-live");
  });
});
