// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the toolbar's fidelity is the experiment.
/**
 * The ported toolbar against the React arm's own markup: same tags, same
 * attributes, same words, for each state the page can be in. React is a fixture
 * here; no ported source imports it.
 */
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { TestHost } from "effect/ui/testing";
import { describe, expect, it } from "vitest";

import type * as View from "effect/ui/View";

import type { Model } from "./model.ts";
import { markupTree, testNode, type Tree } from "./markup-token.ts";
import { FrameMessage } from "./messages.ts";
import { toolbarView } from "./view/toolbar.ts";
import { toolbarMarkup, type ToolbarCase } from "./chrome-cases.tsx";

/** One probe per case: the input is closed over, so the model stays null. */
const Probe = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>) =>
  Html.component({
    name: "ToolbarProbe",
    props: Schema.Struct({}),
    model: Schema.Null,
    message: FrameMessage,
  }).make({ init: () => null, update: ($) => $, view });

/** The ported toolbar, as the host paints it. */
const portTree = (model: Model, issues: number, inactive: boolean): Promise<Tree> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* TestHost.mount(
        Probe((h) => h.div.children(toolbarView(h, { model, issues, inactive }))),
        {},
      );
      // The probe's wrapper is not part of the control: its first child is.
      const wrapper = root.container.children?.[0];
      const mounted = wrapper === undefined ? undefined : testNode(wrapper)?.children[0];
      if (mounted === undefined) throw new Error("the toolbar painted nothing");
      return mounted;
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  );

/** One page state, as both arms receive it. */
const modelOf = (testCase: ToolbarCase): Model => ({
  appearance: {
    mode: "system",
    page: { light: "mdv-light", dark: "mdv-dark" },
    code: { light: "github-light", dark: "github-dark-default" },
  },
  slots: { light: "mdv-light", dark: "mdv-dark" },
  code: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" },
  menu: { open: null, active: 0, placement: null },
  export: {
    format: "pdf",
    preferred: "pdf",
    canExport: testCase.canExport,
    running: false,
    cancelling: false,
    progress: null,
  },
  reconnect: { attempts: null },
  rail: { active: null, focused: null },
  view: {
    pageTheme: testCase.mode === "dark" ? "mdv-dark" : "mdv-light",
    colorMode: testCase.mode,
    width: "normal",
    scale: "normal",
  },
  identity: { title: "Reading", heading: "Reading", fileName: "notes.md" },
  states: {
    chrome: testCase.inspectorOpen ? "settings" : testCase.issuesOpen ? "issues" : "none",
    exporting: testCase.exportOpen,
    lineNumbers: testCase.lineNumbers,
  },
});

const DARK: ToolbarCase = {
  mode: "dark",
  lineNumbers: true,
  inspectorOpen: true,
  issues: 3,
  issuesOpen: false,
  canExport: false,
  exportOpen: false,
};
const LIGHT: ToolbarCase = {
  mode: "light",
  lineNumbers: false,
  inspectorOpen: false,
  issues: 0,
  issuesOpen: false,
  canExport: false,
  exportOpen: false,
};
const ISSUES: ToolbarCase = {
  mode: "light",
  lineNumbers: false,
  inspectorOpen: false,
  issues: 2,
  issuesOpen: true,
  canExport: false,
  exportOpen: false,
};
/** The sheet's trigger, absent on the three cases above and present here. */
const EXPORTING: ToolbarCase = {
  mode: "light",
  lineNumbers: false,
  inspectorOpen: false,
  issues: 0,
  issuesOpen: false,
  canExport: true,
  exportOpen: true,
};
const CASES = [DARK, LIGHT, ISSUES, EXPORTING] as const;

describe("the ported toolbar against the React arm", () => {
  for (const testCase of CASES) {
    it(`paints the same toolbar for ${JSON.stringify(testCase)}`, async () => {
      const port = await portTree(modelOf(testCase), testCase.issues, false);
      const react = markupTree(toolbarMarkup(testCase));
      expect(port).toEqual(react);
    });
  }

  it("keeps the four controls' accessible names and the two disclosures", async () => {
    const tree = await portTree(modelOf(DARK), DARK.issues, false);
    const group = tree.children.find(
      (child) => child.attrs.class === "mdv-toolbar__group mdv-toolbar__actions",
    );
    const buttons = group?.children ?? [];
    expect(buttons.map((button) => button.attrs["aria-label"])).toEqual([
      "Dark mode",
      "Line numbers",
      "Issues, 3",
      "Settings",
    ]);
    expect(buttons.map((button) => button.attrs["aria-expanded"])).toEqual([
      undefined,
      undefined,
      "false",
      "true",
    ]);
    expect(buttons[2]?.attrs["aria-controls"]).toBe("preview-issues");
    expect(buttons[3]?.attrs["aria-controls"]).toBe("preview-panel");
  });

  it("leaves the issues trigger out while nothing failed to expand", async () => {
    const tree = await portTree(modelOf(LIGHT), LIGHT.issues, false);
    const text = JSON.stringify(tree);
    expect(text).not.toContain("Issues");
    expect(text).not.toContain("mdv-badge");
  });
});
