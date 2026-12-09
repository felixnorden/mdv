/**
 * Reducer parity: the ported update runs the React arm's own reducer, so the
 * same frames must leave both arms in the same state. The frames here are
 * decoded by the wire's decoder, exactly as the socket decodes them, and both
 * arms start from their own empty state.
 *
 * The last test guards the import: a ported file that grew its own reducer would
 * pass every parity test in this file and still be two implementations.
 */
import { decodeServerMessage, type ServerMessage, type WireBlock } from "@mdv/core/protocol";
import { Result } from "effect";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { applyServerMessage, emptyPreviewState, type PreviewState } from "../store.ts";
import { frameProps } from "./test-frame.ts";
import {
  initPortModel,
  withChromeClosed,
  withCodeThemeSet,
  withConnection,
  withConnectionClosed,
  withExportDismissed,
  withExportOpened,
  withLineNumbersToggled,
  withMenuClosed,
  withMenuMoved,
  withMenuOpened,
  withMenuPlaced,
  withIngested,
  withModeToggled,
  withPageThemeSet,
  withPresetChanged,
  withPanelToggled,
  type PortModel,
} from "./update.ts";
import type { SessionAppearance } from "./model.ts";

const here = fileURLToPath(new URL(".", import.meta.url));

/** One frame, decoded the way the socket decodes it, or a hard failure. */
const frameOf = (value: unknown): ServerMessage => {
  const decoded = decodeServerMessage(JSON.stringify(value));
  if (!Result.isSuccess(decoded)) throw new Error(`undecodable frame: ${value as string}`);
  return decoded.success;
};

/** The frame value one message produced: the edge folds, and this puts it in the Model. */
const ingested = (
  model: PortModel,
  props: ReturnType<typeof frameProps>,
  message: ServerMessage,
  appearance: SessionAppearance | null = null,
): PortModel => withIngested(model, props, applyServerMessage(model.document, message), appearance);

const block = (id: string, hash: string): WireBlock => ({
  id: id as WireBlock["id"],
  hash,
  kind: "paragraph",
  range: { startLine: 1, endLine: 1 },
  hast: { type: "element", tagName: "p", properties: {}, children: [] },
});

const ready = frameOf({
  _tag: "ready",
  protocolVersion: 1,
  title: null,
  fileName: "notes.md",
});

const snapshot = frameOf({
  _tag: "snapshot",
  seq: 1,
  title: "Notes",
  blocks: [block("a", "h1"), block("b", "h2")],
});

const insert = frameOf({
  _tag: "patch",
  seq: 2,
  title: "Notes",
  order: ["a", "c", "b"],
  upserts: [block("c", "h3")],
  removed: [],
});

const remove = frameOf({
  _tag: "patch",
  seq: 3,
  title: "Notes",
  removed: ["b"],
  upserts: [block("a", "h4")],
});

/** The scripted sequence every parity test reads from. */
const scripted: readonly ServerMessage[] = [ready, snapshot, insert, remove];

/** What the comparison actually compares: the document, not the whole page. */
const documentOf = (state: PreviewState) => ({
  title: state.title,
  lastSeq: state.lastSeq,
  order: state.order,
  blocks: state.blocks,
  banner: state.banner,
});

describe("reducer parity", () => {
  it("applies the scripted sequence to both arms, step for step", () => {
    let react: PreviewState = emptyPreviewState;
    let ported = initPortModel(frameProps());

    for (const message of scripted) {
      react = applyServerMessage(react, message);
      ported = ingested(ported, frameProps(), message);

      // Every intermediate state, so an arm that only converges at the end
      // cannot pass by accident.
      expect(documentOf(ported.document)).toEqual(documentOf(react));
    }

    expect(ported.document.order).toEqual(["a", "c", "b"]);
    expect(ported.document.blocks.get("b" as WireBlock["id"])).toBeUndefined();
    expect(ported.frame.identity.title).toBe("Notes");
  });

  it("drops a stale patch exactly as the React arm does, and renders nothing", () => {
    const props = frameProps();
    let react: PreviewState = emptyPreviewState;
    let ported = initPortModel(props);
    for (const message of scripted) {
      react = applyServerMessage(react, message);
      ported = ingested(ported, props, message);
    }

    const stale = frameOf({
      _tag: "patch",
      seq: 2,
      title: "Stale",
      removed: [],
      upserts: [],
    });

    expect(documentOf(applyServerMessage(react, stale))).toEqual(documentOf(react));
    // The same Model object: the reducer returned the same document, so the
    // renderer has nothing to compare or paint.
    expect(ingested(ported, props, stale)).toBe(ported);
  });

  it("removes a block from the order in both arms", () => {
    const props = frameProps();
    let react: PreviewState = emptyPreviewState;
    let ported = initPortModel(props);
    for (const message of scripted.slice(0, 3)) {
      react = applyServerMessage(react, message);
      ported = ingested(ported, props, message);
    }

    const removal = frameOf({
      _tag: "patch",
      seq: 4,
      title: "Notes",
      order: ["a", "c"],
      upserts: [],
      removed: ["b"],
    });

    const nextReact = applyServerMessage(react, removal);
    const nextPorted = ingested(ported, props, removal);

    expect(documentOf(nextPorted.document)).toEqual(documentOf(nextReact));
    expect(nextPorted.document.order).not.toContain("b");
    expect(nextPorted.document.blocks.has("b" as WireBlock["id"])).toBe(false);
  });

  it("raises the same banner for an error frame", () => {
    const props = frameProps();
    const failure = frameOf({
      _tag: "error",
      stage: "export",
      message: "the pdf writer failed",
      failureStage: "print",
    });

    const react = applyServerMessage(emptyPreviewState, failure);
    const ported = ingested(initPortModel(props), props, failure);

    expect(ported.document.banner).toEqual(react.banner);
    expect(ported.document.banner).toEqual({
      stage: "export",
      message: "the pdf writer failed",
      tone: "error",
      failureStage: "print",
    });
  });
});

describe("the fold keeps what the page was served with", () => {
  it("keeps the served session's heading and the seed's appearance across a message", () => {
    const seed = {
      mode: "dark" as const,
      page: { light: "github-light", dark: "github-dark" },
      code: { light: "light-plus", dark: "dark-plus" },
    };
    const servedFrame = frameOf({
      _tag: "session",
      fileName: "served.md",
      title: "Served",
      showFileName: false,
      width: "640px",
      fontSize: "16px",
      markdownCss: null,
      codeCss: null,
      scrollMode: "middle",
      smoothScroll: true,
      themeMode: "light",
    });
    if (servedFrame._tag !== "session") throw new Error("expected a session frame");
    const props = frameProps({ seed, session: servedFrame });

    const model = ingested(initPortModel(props), props, snapshot);

    // The seed still wins the appearance, and the session outranks the
    // document's title, exactly as the React page's `headingOf` orders them.
    expect(model.frame.appearance).toEqual(seed);
    expect(model.frame.identity.heading).toBe("Served");
    expect(model.document.title).toBe("Notes");
  });
});

describe("the chrome's states", () => {
  const props = frameProps();
  const model = initPortModel(props);
  const states = (next: typeof model) => next.frame.states;

  it("opens one panel at a time, and the same toggle closes it", () => {
    const settings = withPanelToggled(model, "settings");
    expect(states(settings).chrome).toBe("settings");
    // The other panel replaces it, which is today's single `chrome` slot.
    expect(states(withPanelToggled(settings, "issues")).chrome).toBe("issues");
    // The same panel again closes the slot, and a closed slot is a no-op.
    expect(states(withPanelToggled(settings, "settings")).chrome).toBe("none");
    expect(withChromeClosed(settings).frame.states.chrome).toBe("none");
    expect(withChromeClosed(model)).toBe(model);
  });

  it("yields the panels to the sheet, and refuses a toggle while it owns the page", () => {
    const exporting = withExportOpened(withPanelToggled(model, "settings"));
    expect(states(exporting)).toMatchObject({ exporting: true, chrome: "none" });
    // A toggle behind the modal changes nothing, so it costs no render.
    expect(withPanelToggled(exporting, "issues")).toBe(exporting);
    expect(withPanelToggled(exporting, "settings")).toBe(exporting);
    expect(withExportDismissed(exporting).frame.states.exporting).toBe(false);
    expect(withExportDismissed(model)).toBe(model);
  });

  it("flips the scheme and repaints the other slot, keeping the slot table", () => {
    const dark = withModeToggled(model);
    // The painted name is the other slot's, and the slots themselves are the
    // memory a flip reads: today's page keeps them unchanged.
    expect(dark.frame.view).toEqual({
      ...model.frame.view,
      colorMode: "dark",
      pageTheme: "mdv-dark",
    });
    expect(dark.frame.slots).toBe(model.frame.slots);
    expect(states(dark).chrome).toBe("none");
    expect(withModeToggled(dark).frame.view.colorMode).toBe("light");
    expect(withModeToggled(dark).frame.view.pageTheme).toBe("mdv-light");
  });

  it("moves one preset axis, and only to a value the control offers", () => {
    const wide = withPresetChanged(model, "width", "wide");
    expect(wide.frame.view.width).toBe("wide");
    // The other axis and the painted page theme stay where they were.
    expect(wide.frame.view.scale).toBe("normal");
    expect(wide.frame.view.pageTheme).toBe(model.frame.view.pageTheme);
    expect(withPresetChanged(model, "width", "wide").frame).not.toBe(model.frame);
    // A value the control does not offer, and the value already set, are no-ops.
    expect(withPresetChanged(model, "width", "enormous")).toBe(model);
    expect(withPresetChanged(wide, "width", "wide")).toBe(wide);
    expect(withPresetChanged(model, "scale", "large").frame.view.scale).toBe("large");
  });

  it("flips the line-numbers flag, and changes nothing else", () => {
    const numbers = withLineNumbersToggled(model);
    expect(states(numbers).lineNumbers).toBe(true);
    expect(states(withLineNumbersToggled(numbers)).lineNumbers).toBe(false);
    // A no-op is the same object: a message that changes nothing paints nothing.
    expect(withExportDismissed(model)).toBe(model);
  });

  it("opens the sheet idempotently", () => {
    const exporting = withExportOpened(model);
    expect(withExportOpened(exporting)).toBe(exporting);
    expect(states(withExportOpened(withPanelToggled(model, "issues"))).chrome).toBe("none");
  });
});

describe("a session frame's appearance", () => {
  const props = frameProps();
  const model = initPortModel(props);
  const stale = { _tag: "patch", seq: 0, title: "Doc", upserts: [], removed: [] } as const;
  const appearance = {
    slots: { light: "catppuccin-latte", dark: "catppuccin-mocha" },
    code: { light: "github-light", dark: "github-dark" },
    colorMode: "dark",
    pageTheme: "catppuccin-mocha",
  } as const;

  it("lands in the same render as the frame it came with", () => {
    const next = ingested(model, props, frameOf(stale), appearance);
    expect(next.frame.slots).toEqual(appearance.slots);
    expect(next.frame.code).toEqual(appearance.code);
    expect(next.frame.view).toEqual({
      ...model.frame.view,
      colorMode: "dark",
      pageTheme: "catppuccin-mocha",
    });
  });

  it("costs no render when all four already read that way", () => {
    const first = ingested(model, props, frameOf(stale), appearance);
    // A second frame with the same appearance returns the same Model, so the
    // axes are not written again.
    expect(ingested(first, props, frameOf(stale), appearance)).toBe(first);
  });

  it("keeps the width and scale the reader chose", () => {
    const wide = ingested(model, props, frameOf(stale), appearance);
    expect(wide.frame.view.width).toBe(model.frame.view.width);
    expect(wide.frame.view.scale).toBe(model.frame.view.scale);
  });
});

describe("the connection's two edges", () => {
  const props = frameProps();
  const model = initPortModel(props);

  it("closes the sheet on an open, as today's page does", () => {
    const open = withExportOpened(model);
    const reopened = withConnection(open, props);

    // The store's own `connectionOpened` resets its export slice, so the sheet
    // closes; the format a reader chose survives, as it does there.
    expect(reopened.frame.states.exporting).toBe(false);
    expect(reopened.frame.export.format).toBe(open.frame.export.format);
    expect(reopened.document.export.sheet).toBe(false);
    expect(reopened.frame.reconnect.attempts).toBeNull();
  });

  it("closes the sheet and counts the attempt on a close", () => {
    const open = withExportOpened(model);
    const closed = withConnectionClosed(open);

    expect(closed.frame.states.exporting).toBe(false);
    expect(closed.frame.reconnect.attempts).toBe(1);
    // The shared reducer's own close rule runs too, so the two records agree.
    expect(closed.document.export.sheet).toBe(false);
    // A second close counts again: a retry that failed is news.
    expect(withConnectionClosed(closed).frame.reconnect.attempts).toBe(2);
  });

  it("clears the count on the next frame, and keeps a frame that changed nothing", () => {
    const closed = withConnectionClosed(model);
    const stale = { _tag: "patch", seq: 0, title: "Doc", upserts: [], removed: [] } as const;
    const next = ingested(closed, props, frameOf(stale));

    // The count is attempt state, not document state: the same document still
    // needs one render, because the notice comes down with the frame.
    expect(next.document).toBe(closed.document);
    expect(next.frame.reconnect.attempts).toBeNull();
    expect(ingested(next, props, frameOf(stale))).toBe(next);
  });
});

describe("the Appearance group's lists", () => {
  const props = frameProps();
  const model = initPortModel(props);

  it("opens one list at the row its trigger names, and the same open is a no-op", () => {
    const opened = withMenuOpened(model, "pageTheme", 2);
    expect(opened.frame.menu).toEqual({ open: "pageTheme", active: 2, placement: null });
    expect(withMenuOpened(opened, "pageTheme", 2)).toBe(opened);
    // The other trigger replaces the open list; the old placement goes with it.
    const other = withMenuOpened(opened, "codeTheme", 4);
    expect(other.frame.menu).toEqual({ open: "codeTheme", active: 4, placement: null });
  });

  it("closes to no list, and a closed list is the same Model", () => {
    const opened = withMenuOpened(model, "pageTheme", 1);
    expect(withMenuClosed(opened).frame.menu).toEqual({ open: null, active: 1, placement: null });
    expect(withMenuClosed(model)).toBe(model);
  });

  it("moves the active row only while open and only to a new row", () => {
    const opened = withMenuOpened(model, "pageTheme", 1);
    expect(withMenuMoved(opened, 3).frame.menu.active).toBe(3);
    // The same row, a negative row and a closed list cost no render.
    expect(withMenuMoved(opened, 1)).toBe(opened);
    expect(withMenuMoved(opened, -1)).toBe(opened);
    expect(withMenuMoved(model, 2)).toBe(model);
  });

  it("keeps a measured placement only while a list is open", () => {
    const opened = withMenuOpened(model, "codeTheme", 0);
    const placed = withMenuPlaced(opened, { top: 311, left: 929, width: 286 });
    expect(placed.frame.menu.placement).toEqual({ top: 311, left: 929, width: 286 });
    // The same rect, and any rect measured for a closed list, are no-ops.
    expect(withMenuPlaced(placed, { top: 311, left: 929, width: 286 })).toBe(placed);
    expect(withMenuPlaced(model, { top: 1, left: 2, width: 3 })).toBe(model);
    // Closing clears the placement, as today's control does.
    expect(withMenuClosed(placed).frame.menu.placement).toBeNull();
  });

  it("paints the page theme a write answered with, and refuses the same slots", () => {
    const next = { ...model.frame.slots, light: "corporate" };
    const painted = withPageThemeSet(model, next);
    expect(painted.frame.slots).toEqual(next);
    expect(painted.frame.view.pageTheme).toBe("corporate");
    // The same two slots and the same painted name cost no render.
    expect(withPageThemeSet(painted, { ...next })).toBe(painted);
    expect(withPageThemeSet(model, model.frame.slots)).toBe(model);
  });

  it("adopts the code ids a write answered with, and refuses the same pair", () => {
    const next = { light: "light-plus", dark: model.frame.code.dark };
    const painted = withCodeThemeSet(model, next);
    expect(painted.frame.code).toEqual(next);
    // The same pair changes nothing; the other panel state is untouched.
    expect(withCodeThemeSet(painted, { ...next })).toBe(painted);
    expect(withCodeThemeSet(model, model.frame.code)).toBe(model);
    expect(painted.frame.view).toBe(model.frame.view);
  });
});

describe("the ported subtree keeps one reducer", () => {
  const portedDir = here;

  /** Every ported source, except this file's own assertions. */
  const sources = (): readonly { readonly file: string; readonly text: string }[] =>
    readdirSync(portedDir, { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => ({ file: name, text: readFileSync(path.join(portedDir, name), "utf8") }));

  it("imports the reducer at the ingest edge, and defines no copy", () => {
    const ingest = sources().find((source) => source.file === "ingest.ts");
    expect(ingest, "the ported ingest edge exists").toBeDefined();
    expect(ingest?.text).toContain('from "../store.ts"');
    expect(ingest?.text).toContain("applyServerMessage");

    for (const source of sources()) {
      expect(source.text, `${source.file} defines a reducer`).not.toMatch(
        /(?:const|function)\s+applyServerMessage/u,
      );
    }

    // Exactly one ported module reaches the store's reducer, and it is the fold.
    const importers = sources().filter((source) =>
      /import[^;]*\{[^}]*applyServerMessage[^}]*\}[^;]*from\s*"\.\.\/store\.ts"/u.test(source.text),
    );
    expect(importers.map((source) => source.file)).toEqual(["ingest.ts"]);

    // And one export turns a message into a document: a copy under another name
    // would need the same shape.
    const messageShaped = sources().filter((source) =>
      /export const \w+ = \([^)]*message: ServerMessage[^)]*\): PreviewState/u.test(source.text),
    );
    expect(messageShaped.map((source) => source.file)).toEqual(["ingest.ts"]);
  });
});
