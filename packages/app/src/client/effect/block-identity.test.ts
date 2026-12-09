// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the patched block list is the experiment.
/**
 * Slice 14's evidence that rendering is component-bounded: the list hands each
 * block to `h.lazy`, which calls its renderer only when the block object or the
 * level changed. The test counts those calls through `blocksView`' own renderer
 * seam, on the framework's real host.
 */
import type { DiagnosticsLevel, ServerMessage, WireBlock } from "@mdv/core/protocol";
import { Effect } from "effect";
import { Html } from "effect/ui/html";
import { TestHost } from "effect/ui/testing";
import { describe, expect, it } from "vitest";

import { applyServerMessage, emptyPreviewState, type PreviewState } from "../store.ts";
import { blockIdentity, identityOfBlock, sameBlock } from "./block-identity.ts";
import { FrameMessage, PortModelSchema } from "./mount.ts";
import { FramePropsSchema, type FrameProps } from "./model.ts";
import { frameProps } from "./test-frame.ts";
import {
  initPortModel,
  withChromeClosed,
  withConnectionClosed,
  withExportRequested,
  withExportDismissed,
  withExportFormatChosen,
  withExportOpened,
  withIngested,
  withLineNumbersToggled,
  withModeToggled,
  withPresetChanged,
  withPanelToggled,
  type PortModel,
} from "./update.ts";
import { blocksView, blockView } from "./view/blocks.ts";

const level: DiagnosticsLevel = "summary";

/**
 * The probe folds from its own model — it holds no registry — so the document
 * the frame.s message carries is unused here. It is the empty page, named once.
 */
const CARRIED: PreviewState = emptyPreviewState;

const wireBlock = (id: string, hash: string): WireBlock => ({
  id: id as WireBlock["id"],
  hash,
  kind: "paragraph",
  range: { startLine: 1, endLine: 1 },
  hast: [
    { type: "element", tagName: "p", properties: {}, children: [{ type: "text", value: id }] },
  ],
});

const snapshot = (blocks: readonly WireBlock[]): ServerMessage => ({
  _tag: "snapshot",
  seq: 1,
  title: "Doc",
  blocks,
});

const patch = (ops: {
  readonly upserts?: readonly WireBlock[];
  readonly order?: readonly string[];
}): ServerMessage => ({
  _tag: "patch",
  seq: 2,
  title: "Doc",
  upserts: ops.upserts ?? [],
  removed: [],
  ...(ops.order === undefined ? {} : { order: ops.order as readonly WireBlock["id"][] }),
});

const props: FrameProps = frameProps();

/** The form the list paints: the real `blocksView`, with a counting renderer. */
const calls: string[] = [];
const counter = <Msg>(h: Html.H<Msg>, block: WireBlock, at: DiagnosticsLevel) => {
  calls.push(block.id);
  return blockView(h, block, at);
};

const Probe = Html.component({
  name: "BlockListProbe",
  props: FramePropsSchema,
  model: PortModelSchema,
  message: FrameMessage,
}).make({
  init: ($) => initPortModel($.props),
  update: {
    ConnectionOpened: ($) => $.set({ ...$.model, frame: $.model.frame }),
    ConnectionClosed: ($) => $.set(withConnectionClosed($.model)),
    Received: ($, { message }) =>
      $.set(withIngested($.model, $.props, applyServerMessage($.model.document, message))),
    // The probe paints the list, not the chrome: each chrome message is a state
    // transition the probe does not read.
    InspectorToggled: ($) => $.set(withPanelToggled($.model, "settings")),
    IssuesToggled: ($) => $.set(withPanelToggled($.model, "issues")),
    ChromeClosed: ($) => $.set(withChromeClosed($.model)),
    ChromeDismissed: ($) => $.set(withChromeClosed($.model)),
    ExportOpened: ($) => $.set(withExportOpened($.model)),
    ExportFormatChosen: ($, { format }) => $.set(withExportFormatChosen($.model, format)),
    ExportConfirmed: ($) => $.set(withExportRequested($.model)),
    ExportDismissed: ($) => $.set(withExportDismissed($.model)),
    LineNumbersToggled: ($) => $.set(withLineNumbersToggled($.model)),
    ModeToggled: ($) => $.set(withModeToggled($.model)),
    PresetChanged: ($, { axis, value }) => $.set(withPresetChanged($.model, axis, value)),
    // The Appearance group's lists do not change the block list the probe paints.
    MenuOpened: ($) => $,
    MenuClosed: ($) => $,
    MenuMoved: ($) => $,
    MenuPlaced: ($) => $,
    MenuChosen: ($) => $,
    PageThemeSet: ($) => $,
    CodeThemeSet: ($) => $,
    // The rail's messages move an identity the probe does not paint.
    RailKeyPressed: ($) => $,
    RailFocused: ($) => $,
    RailActive: ($) => $,
    RailNavigated: ($) => $,
  },
  view: (h, port: PortModel) => h.main.children(...blocksView(h, port.document, counter)),
});

describe("block identity", () => {
  it("keeps a block only when its id, hash and level all match", () => {
    const base = { id: "b1" as never, hash: "h1", level };

    expect(blockIdentity(base, base)).toBe("keep");
    expect(blockIdentity(base, { ...base, hash: "h2" })).toBe("rebuild");
    expect(blockIdentity(base, { ...base, level: "full" })).toBe("rebuild");
    expect(blockIdentity(base, { ...base, id: "b2" as never })).toBe("rebuild");
  });

  it("reads the identity from the wire block and the page's level", () => {
    expect(identityOfBlock(wireBlock("b1", "h1"), level)).toEqual({
      id: "b1",
      hash: "h1",
      level,
    });
    expect(
      sameBlock({ block: wireBlock("b1", "h1"), level }, { block: wireBlock("b1", "h1"), level }),
    ).toBe(true);
    expect(
      sameBlock(
        { block: wireBlock("b1", "h1"), level },
        { block: wireBlock("b1", "h1"), level: "off" },
      ),
    ).toBe(false);
  });
});

/** The painted block ids, in document order, from the host's own tree. */
const orderOf = (root: TestHost.TestRoot<PortModel, FrameMessage, never>): readonly string[] => {
  const ids: string[] = [];
  const walk = (node: TestHost.TestNode): void => {
    if (node._tag === "Element") {
      const id = node.attrs["data-block-id"];
      if (id !== undefined) ids.push(id);
      for (const child of node.children) walk(child);
    }
  };
  walk(root.container);
  return ids;
};

describe("the patched block list", () => {
  it("renders one block again, and only the one that changed", async () => {
    calls.length = 0;
    const order = await Effect.runPromise(
      Effect.gen(function* () {
        const root = yield* TestHost.mount(Probe, props);
        root.send(
          FrameMessage.Received({
            message: snapshot([wireBlock("b1", "h1"), wireBlock("b2", "h2")]),
            document: CARRIED,
          }),
        );
        yield* TestHost.settle;
        expect(calls).toEqual(["b1", "b2"]);

        // A patch that replaces the second block's tree, and only that one.
        calls.length = 0;
        root.send(
          FrameMessage.Received({
            message: patch({ upserts: [wireBlock("b2", "h3")] }),
            document: CARRIED,
          }),
        );
        yield* TestHost.settle;
        expect(calls).toEqual(["b2"]);
        return orderOf(root);
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
    );

    expect(order).toEqual(["b1", "b2"]);
  });

  it("moves the same blocks when the order reverses, and renders none of them", async () => {
    calls.length = 0;
    const order = await Effect.runPromise(
      Effect.gen(function* () {
        const root = yield* TestHost.mount(Probe, props);
        root.send(
          FrameMessage.Received({
            message: snapshot([wireBlock("b1", "h1"), wireBlock("b2", "h2")]),
            document: CARRIED,
          }),
        );
        yield* TestHost.settle;

        calls.length = 0;
        root.send(
          FrameMessage.Received({ message: patch({ order: ["b2", "b1"] }), document: CARRIED }),
        );
        yield* TestHost.settle;
        return orderOf(root);
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
    );

    expect(calls).toEqual([]);
    expect(order).toEqual(["b2", "b1"]);
  });

  it("renders one block for a redundant upsert of a fresh, equal block", async () => {
    // `h.lazy` compares its arguments with `===`, so a fresh object with the
    // same id and hash rebuilds where React's comparator would keep the memo.
    // The reducer never manufactures one for an untouched block (the test
    // below pins that), so this costs one render only when the server re-sends
    // a block it did not change.
    calls.length = 0;
    await Effect.runPromise(
      Effect.gen(function* () {
        const root = yield* TestHost.mount(Probe, props);
        root.send(
          FrameMessage.Received({
            message: snapshot([wireBlock("b1", "h1"), wireBlock("b2", "h2")]),
            document: CARRIED,
          }),
        );
        yield* TestHost.settle;

        calls.length = 0;
        root.send(
          FrameMessage.Received({
            message: patch({ upserts: [wireBlock("b2", "h2")] }),
            document: CARRIED,
          }),
        );
        yield* TestHost.settle;
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
    );

    expect(calls).toEqual(["b2"]);
  });

  it("keeps an untouched block's object across a patch", async () => {
    const first = {
      ...initPortModel(props),
      document: {
        ...initPortModel(props).document,
        order: ["b1" as never, "b2" as never],
        blocks: new Map([
          ["b1" as never, wireBlock("b1", "h1")],
          ["b2" as never, wireBlock("b2", "h2")],
        ]),
      },
    };
    const before = first.document.blocks.get("b1" as never);
    const document = applyServerMessage(
      first.document,
      patch({ upserts: [wireBlock("b2", "h3")] }),
    );
    const after = withIngested(first, props, document);

    // The wire hands the list the same object, which is what makes `h.lazy`'s
    // reference comparison agree with the comparator's id + hash + level.
    expect(after.document.blocks.get("b1" as never)).toBe(before);
  });

  it("renders every block again when the diagnostics level changes", async () => {
    calls.length = 0;
    await Effect.runPromise(
      Effect.gen(function* () {
        const root = yield* TestHost.mount(Probe, props);
        root.send(
          FrameMessage.Received({ message: snapshot([wireBlock("b1", "h1")]), document: CARRIED }),
        );
        yield* TestHost.settle;

        calls.length = 0;
        const sessionMessage = {
          _tag: "session",
          fileName: "doc.md",
          title: "Doc",
          showFileName: true,
          width: "640px",
          fontSize: "16px",
          markdownCss: null,
          codeCss: null,
          scrollMode: "middle",
          smoothScroll: true,
          themeMode: "light",
          diagnostics: "full",
        } as unknown as ServerMessage;
        root.send(FrameMessage.Received({ message: sessionMessage, document: CARRIED }));
        yield* TestHost.settle;
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
    );

    expect(calls).toEqual(["b1"]);
  });
});

describe("the list's own shape", () => {
  it("keys each block by id", async () => {
    const source = await import("node:fs").then((fs) =>
      fs.readFileSync(new URL("./view/blocks.ts", import.meta.url), "utf8"),
    );
    expect(source).toContain("identityOfBlock(block, level)");
    expect(source).toContain("h.lazy(render, block, level)");
    expect(source).toContain("frontMatter");
  });
});
