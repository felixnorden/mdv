// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the dropdown's fidelity is the experiment.
/**
 * The ported dropdown against the React arm's own `Dropdown`: its closed
 * trigger and its listbox, ids normalised because React generates one per
 * `useId()` and the port names its own. The open state cannot be rendered by
 * React's server fixture (the list opens from a mount), so it is asserted on
 * the ported tree and compared in the browser instead.
 */
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { TestHost } from "effect/ui/testing";
import { describe, expect, it } from "vitest";

import type * as View from "effect/ui/View";

import { markupTree, normalizeIds, testNode, type Tree } from "./markup-token.ts";
import { FrameMessage } from "./messages.ts";
import type { Model } from "./model.ts";
import { dropdownView, type DropdownOption } from "./controls.ts";
import { dropdownMarkup } from "./chrome-cases.tsx";

const Probe = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>) =>
  Html.component({
    name: "DropdownProbe",
    props: Schema.Struct({}),
    model: Schema.Null,
    message: FrameMessage,
  }).make({ init: () => null, update: ($) => $, view });

const portTree = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>): Promise<Tree> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* TestHost.mount(
        Probe((h) => h.div.children(view(h))),
        {},
      );
      const wrapper = root.container.children?.[0];
      const mounted = wrapper === undefined ? undefined : testNode(wrapper)?.children[0];
      if (mounted === undefined) throw new Error("the dropdown painted nothing");
      return mounted;
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  );

const PAGE_OPTIONS: readonly DropdownOption[] = [
  { value: "mdv-light", label: "Light" },
  { value: "catppuccin-latte", label: "Catppuccin Latte" },
  { value: "corporate", label: "Corporate" },
  { value: "garden", label: "Garden" },
];

type Case = {
  readonly value: string;
  readonly open: boolean;
  readonly active: number;
  readonly placement: Model["menu"]["placement"];
};

const viewOf =
  (testCase: Case) =>
  (h: Html.H<FrameMessage>): View.Content<FrameMessage> =>
    dropdownView(h, {
      label: "Page theme",
      id: "preview-page-theme",
      value: testCase.value,
      options: PAGE_OPTIONS,
      data: { "data-page-theme-select": "light" },
      open: testCase.open,
      active: testCase.active,
      placement: testCase.placement,
      onOpen: (active) => FrameMessage.MenuOpened({ menu: "pageTheme", active }),
      onClose: (returnFocus) => FrameMessage.MenuClosed({ returnFocus }),
      onMove: (index) => FrameMessage.MenuMoved({ index }),
      onChoose: (value) => FrameMessage.MenuChosen({ value }),
    });

const equal = (react: string, ported: Tree): void => {
  expect(normalizeIds(ported)).toEqual(normalizeIds(markupTree(react)));
};

describe("the dropdown's closed markup", () => {
  it("is React's Dropdown, row for row", async () => {
    const testCase: Case = { value: "mdv-light", open: false, active: 0, placement: null };
    const ported = await portTree(viewOf(testCase));
    equal(
      dropdownMarkup({
        label: "Page theme",
        value: testCase.value,
        options: PAGE_OPTIONS,
        data: { "data-page-theme-select": "light" },
      }),
      ported,
    );
  });

  it("carries the relations today's control carries", async () => {
    const ported = await portTree(
      viewOf({ value: "corporate", open: false, active: 0, placement: null }),
    );

    expect(ported.attrs["class"]).toBe("mdv-field mdv-dropdown");
    expect(ported.attrs["data-dropdown"]).toBe("Page theme");
    const [label, trigger, popup] = ported.children;
    expect(label?.attrs["class"]).toBe("mdv-field__label");
    expect(trigger?.attrs["aria-label"]).toBe("Page theme");
    expect(trigger?.attrs["aria-haspopup"]).toBe("listbox");
    expect(trigger?.attrs["aria-controls"]).toBe(popup?.attrs["id"]);
    expect(trigger?.attrs["aria-describedby"]).toBe(trigger?.children[0]?.attrs["id"]);
    expect(trigger?.attrs["data-value"]).toBe("corporate");
    expect(popup?.attrs["role"]).toBe("listbox");
    expect(popup?.attrs["aria-labelledby"]).toBe(label?.attrs["id"]);
    expect(popup?.attrs["tabindex"]).toBe("-1");
    // Closed is `hidden`, not unmounted: the trigger's relation survives.
    expect(popup?.attrs["hidden"]).toBe("");
    expect(popup?.attrs["style"]).toBeUndefined();
  });
});

describe("the dropdown's open markup", () => {
  it("states its state, shows its rows and sits at the measured rect", async () => {
    const ported = await portTree(
      viewOf({
        value: "corporate",
        open: true,
        active: 2,
        placement: { top: 311, left: 929, width: 286 },
      }),
    );

    const trigger = ported.children[1];
    const popup = ported.children[2];
    expect(trigger?.attrs["aria-expanded"]).toBe("true");
    expect(popup?.attrs["hidden"]).toBeUndefined();
    // Only the open list carries a placement, spelled as React's inline style
    // spells it: a space after each colon and a trailing semicolon. The browser
    // case compares the string against today's page, so this literal is the
    // unit-level copy of that fact.
    expect(popup?.attrs["style"]).toBe("top: 311px; left: 929px; width: 286px;");
    expect(popup?.attrs["aria-activedescendant"]).toBe(`${popup?.attrs["id"] ?? ""}-2`);

    const rows = popup?.children ?? [];
    expect(rows).toHaveLength(PAGE_OPTIONS.length);
    expect(rows.map((row) => row.attrs["aria-selected"])).toEqual([
      "false",
      "false",
      "true",
      "false",
    ]);
    // The active row is marked and named; the rest carry only their value.
    expect(rows[2]?.attrs["data-active"]).toBe("true");
    expect(rows[0]?.attrs["data-active"]).toBeUndefined();
    expect(rows.map((row) => row.children[0]?.attrs["text"])).toEqual(
      PAGE_OPTIONS.map((option) => option.label),
    );
  });
});
