// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the panel's fidelity is the experiment.
/**
 * The ported inspector against the React arm's own markup: the dialog frame with
 * its head and close control, the Appearance group's two dropdowns and the
 * Reading group's two segmented axes. Ids differ by construction — React
 * generates one per `useId()`, the port names its own — so the comparison
 * renumbers them and keeps the relations.
 */
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { TestHost } from "effect/ui/testing";
import { describe, expect, it } from "vitest";

import type * as View from "effect/ui/View";

import { defaultDisplay } from "../display.ts";
import { markupTree, normalizeIds, testNode, type Tree } from "./markup-token.ts";
import { FrameMessage } from "./messages.ts";
import type { Model } from "./model.ts";
import { frameProps } from "./test-frame.ts";
import { initModel } from "./model.ts";
import { inspectorPanelMarkup, readingMarkup, panelShellMarkup } from "./chrome-cases.tsx";
import { panelShell, panelView, readingGroup } from "./view/panel.ts";

/** One probe per case: the input is closed over, so the model stays null. */
const Probe = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>) =>
  Html.component({
    name: "PanelProbe",
    props: Schema.Struct({}),
    model: Schema.Null,
    message: FrameMessage,
  }).make({ init: () => null, update: ($) => $, view });

/** The ported node, as the host paints it, with the probe's wrapper unwrapped. */
const portTree = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>): Promise<Tree> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* TestHost.mount(
        Probe((h) => h.div.children(view(h))),
        {},
      );
      const wrapper = root.container.children?.[0];
      const mounted = wrapper === undefined ? undefined : testNode(wrapper)?.children[0];
      if (mounted === undefined) throw new Error("the panel painted nothing");
      return mounted;
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  );

const modelOf = (overrides: Partial<Model["view"]> = {}): Model => {
  const base = initModel(frameProps());
  return { ...base, view: { ...base.view, ...overrides } };
};

const equal = (react: string, ported: Tree): void => {
  expect(normalizeIds(ported)).toEqual(normalizeIds(markupTree(react)));
};

describe("the panel's frame", () => {
  it("is React's dialog, closed", async () => {
    const ported = await portTree((h) => panelShell(h, { open: false, children: [] }));
    equal(panelShellMarkup(false), ported);
    // Closed is `hidden`, not unmounted: the trigger's relation survives.
    expect(ported.attrs["hidden"]).toBe("");
    expect(ported.attrs["data-state"]).toBe("closed");
  });

  it("is React's dialog, open", async () => {
    const ported = await portTree((h) => panelShell(h, { open: true, children: [] }));
    equal(panelShellMarkup(true), ported);
    expect(ported.attrs["hidden"]).toBeUndefined();
    expect(ported.attrs["data-state"]).toBe("open");
  });

  it("paints both groups, in today's order, as React's own inspector", async () => {
    const base = initModel(frameProps());
    const model = { ...base, states: { ...base.states, chrome: "settings" as const } };
    const ported = await portTree((h) => panelView(h, { model }));
    const display = defaultDisplay();
    equal(
      inspectorPanelMarkup({
        mode: model.view.colorMode,
        pageTheme: model.view.pageTheme,
        display,
        presets: { width: model.view.width, scale: model.view.scale },
      }),
      ported,
    );
    // Appearance first, then Reading: today's inspector paints configuration
    // above the reading axes.
    const titles = ported.children
      .slice(1)
      .map((section) => section.children[0]?.children[0]?.attrs["text"]);
    expect(titles).toEqual(["Appearance", "Reading"]);
  });

  it("names itself by its heading, and its close control by its word", async () => {
    const ported = await portTree((h) => panelViewOf(h, modelOf()));
    const head = ported.children[0];
    const title = head?.children[0];
    const close = head?.children[1];
    expect(title?.attrs["id"]).toBe(ported.attrs["aria-labelledby"]);
    expect(title?.children[0]?.attrs["text"]).toBe("Settings");
    expect(close?.attrs["aria-label"]).toBe("Close");
    expect(close?.attrs["data-inspector-close"]).toBe("true");
  });
});

describe("the Reading group", () => {
  it.each([
    ["normal", "normal"],
    ["wide", "large"],
    ["narrow", "small"],
  ] as const)("matches React's group for %s width and %s scale", async (width, scale) => {
    const ported = await portTree((h) => readingGroup(h, modelOf({ width, scale })));
    equal(readingMarkup({ width, scale }), ported);
  });

  it("presses exactly one segment per axis", async () => {
    const ported = await portTree((h) => readingGroup(h, modelOf({ width: "wide" })));
    const axes = ported.children.slice(1).map((fieldset) => fieldset.children[1]);
    expect(axes).toHaveLength(2);
    for (const [index, axis] of axes.entries()) {
      const pressed = axis?.children.filter((segment) => segment.attrs["aria-pressed"] === "true");
      expect(pressed).toHaveLength(1);
      expect(pressed?.[0]?.attrs["aria-label"]).toBe(index === 0 ? "Wide" : "Normal");
      // Each segment is named, and its glyph is what a reader sees instead.
      for (const segment of axis?.children ?? []) {
        expect(segment.attrs["aria-label"]).toBeTruthy();
      }
    }
  });
});

/** The whole panel, for the head's relations. */
const panelViewOf = (h: Html.H<FrameMessage>, model: Model) => {
  const chain = { model } as const;
  return panelShell(h, {
    open: true,
    children: [readingGroup(h, chain.model)],
  });
};
