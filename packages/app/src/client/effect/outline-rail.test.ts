// @effect-diagnostics asyncFunction:off
// @effect-diagnostics unstableApiUsage:off
/**
 * The outline rail's evidence: the view against React's own `TableOfContents`,
 * one roving tab stop, the Model-owned focused identity moving without a DOM
 * read, and the mount's requests staying plain data. The row's focus and the
 * heading's scroll are Commands, so neither the view nor the update touches the
 * document.
 */
import type { BlockId, WireBlock } from "@mdv/core/protocol";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { TestHost } from "effect/ui/testing";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type * as View from "effect/ui/View";

import type { OutlineEntry } from "../outline-derive.ts";
import { railMarkup } from "./chrome-cases.tsx";
import { installRailKeys, type RailRequest } from "./infrastructure.ts";
import { markupTree, normalizeIds, testNode, type Tree } from "./markup-token.ts";
import { FrameMessage } from "./messages.ts";
import { frameProps } from "./test-frame.ts";
import {
  initPortModel,
  withRailActive,
  withRailFocused,
  withRailKey,
  type PortModel,
} from "./update.ts";
import { railView } from "./view/outline.ts";

/** One probe per case: the input is closed over, so the model stays null. */
const Probe = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>) =>
  Html.component({
    name: "RailProbe",
    props: Schema.Struct({}),
    model: Schema.Null,
    message: FrameMessage,
  }).make({ init: () => null, update: ($) => $, view });

/** The rail is nullable by design; a probe that needs it fails loudly. */
const railOf =
  (input: {
    readonly entries: readonly OutlineEntry[];
    readonly activeId: string | null;
    readonly focusedId: string | null;
  }) =>
  (h: Html.H<FrameMessage>): View.Content<FrameMessage> => {
    const view = railView(h, input);
    if (view === null) throw new Error("the rail painted nothing");
    return view;
  };

const portTree = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>): Promise<Tree> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* TestHost.mount(
        Probe((h) => h.div.children(view(h))),
        {},
      );
      const wrapper = root.container.children?.[0];
      const mounted = wrapper === undefined ? undefined : testNode(wrapper)?.children[0];
      if (mounted === undefined) throw new Error("the rail painted nothing");
      return mounted;
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  );

const ENTRIES: readonly OutlineEntry[] = [
  { id: "intro", text: "Introduction", level: 2 },
  { id: "setup", text: "Setup", level: 3 },
  { id: "usage", text: "Usage", level: 2 },
  { id: "limits", text: "Limits", level: 3 },
];

const equal = (react: string, ported: Tree): void => {
  expect(normalizeIds(ported)).toEqual(normalizeIds(markupTree(react)));
};

describe("the rail's markup", () => {
  it("is React's TableOfContents, row for row", async () => {
    const ported = await portTree(railOf({ entries: ENTRIES, activeId: "setup", focusedId: null }));
    equal(railMarkup({ entries: ENTRIES, activeId: "setup" }), ported);

    // The pointer's own facts: the label, the eyebrow and one row per heading.
    expect(ported.attrs["class"]).toBe("mdv-toc");
    expect(ported.attrs["aria-label"]).toBe("On this page");
    expect(ported.children[0]?.attrs["class"]).toBe("mdv-toc__eyebrow");
    expect(ported.children[1]?.attrs["class"]).toBe("mdv-toc__list");
    expect(ported.children[1]?.children).toHaveLength(ENTRIES.length);
  });

  it("paints nothing for fewer than two rows, as React does", () => {
    expect(railMarkup({ entries: [ENTRIES[0]!], activeId: null })).toBe("");
  });

  it("has exactly one tab stop, on the roving row", async () => {
    const ported = await portTree(
      railOf({ entries: ENTRIES, activeId: "intro", focusedId: "usage" }),
    );
    const rows = ported.children[1]?.children ?? [];
    const tabbable = rows
      .map((row) => row.children[0])
      .filter((link) => link?.attrs["tabindex"] === "0");

    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]?.attrs["aria-label"]).toBe("Usage");
    // Every other row is out of the tab order, not merely unfocused.
    expect(rows.map((row) => row.children[0]?.attrs["tabindex"])).toEqual(["-1", "-1", "0", "-1"]);
  });

  it("marks the reading line's section and paints its level", async () => {
    const ported = await portTree(railOf({ entries: ENTRIES, activeId: "setup", focusedId: null }));
    const rows = ported.children[1]?.children ?? [];
    const current = rows.filter((row) => row.children[0]?.attrs["aria-current"] === "location");

    expect(current).toHaveLength(1);
    expect(current[0]?.children[0]?.attrs["href"]).toBe("#setup");
    expect(rows.map((row) => row.children[0]?.attrs["data-level"])).toEqual(["2", "3", "2", "3"]);
  });
});

/** The heading block the shared derivation reads, front matter excluded. */
const headingBlock = (id: string): WireBlock => ({
  id: id as BlockId,
  hash: id,
  kind: "heading",
  range: { startLine: 1, endLine: 1 },
  hast: [
    {
      type: "element",
      tagName: "h2",
      properties: { id },
      children: [{ type: "text", value: id }],
    },
  ],
});

/** A Model whose document holds the four outlined headings. */
const railModel = (): PortModel => {
  const base = initPortModel(frameProps());
  const ids = ENTRIES.map((entry) => entry.id);
  return {
    ...base,
    document: {
      ...base.document,
      order: ids as BlockId[],
      blocks: new Map(ids.map((id) => [id as BlockId, headingBlock(id)])),
    },
  };
};

/**
 * Makes the page's ambient surfaces throw while `run` runs: the transition must
 * decide the next row from the Model and the document alone.
 */
const withoutAmbient = <A>(run: () => A): A => {
  const names = ["document", "sessionStorage", "localStorage"] as const;
  const saved = names.map(
    (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  );
  for (const name of names) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get: () => {
        throw new Error(`the rail's update read ${name}`);
      },
    });
  }
  try {
    return run();
  } finally {
    for (const [name, descriptor] of saved) {
      if (descriptor === undefined) delete (globalThis as Record<string, unknown>)[name];
      else Object.defineProperty(globalThis, name, descriptor);
    }
  }
};

describe("the roving identity in the Model", () => {
  it("moves with the arrow keys, Home and End, with no DOM call", () => {
    const start = withRailFocused(railModel(), "usage");

    const next = withoutAmbient(() => withRailKey(start, "ArrowDown"));

    // The Model holds the id; the row order comes from the document.
    expect(next.frame.rail.focused).toBe("limits");
    expect(withRailKey(next, "ArrowUp").frame.rail.focused).toBe("usage");
    expect(withRailKey(next, "Home").frame.rail.focused).toBe("intro");
    expect(withRailKey(next, "End").frame.rail.focused).toBe("limits");
  });

  it("starts at the first row while none is focused", () => {
    const next = withRailKey(railModel(), "ArrowDown");

    expect(next.frame.rail.focused).toBe("setup");
  });

  it("returns the same Model when nothing moved or the key is not the rail's", () => {
    const last = withRailFocused(railModel(), "limits");

    expect(withRailKey(last, "ArrowDown")).toBe(last);
    expect(withRailKey(last, "a")).toBe(last);
    expect(withRailKey(last, "Enter")).toBe(last);
  });

  it("treats a row's own focus message as a no-op when the id is unchanged", () => {
    const focused = withRailFocused(railModel(), "setup");

    expect(withRailFocused(focused, "setup")).toBe(focused);
    expect(withRailActive(focused, focused.frame.rail.active)).toBe(focused);
    expect(withRailActive(focused, "usage")).not.toBe(focused);
  });
});

/** One listener bag standing in for the nav, so the request is what is read. */
const navDouble = (): {
  readonly node: HTMLElement;
  readonly fire: (type: string, event: unknown) => void;
} => {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const node = {
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    removeEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((candidate) => candidate !== listener),
      );
    },
    contains: () => false,
  } as unknown as HTMLElement;
  return {
    node,
    fire: (type, event) => {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
};

/** An event whose target is a row with `id`'s href, and a preventDefault spy. */
const eventOn = (id: string, extra: Record<string, unknown> = {}) => {
  let prevented = false;
  return {
    event: {
      target: {
        closest: () => ({
          getAttribute: (name: string) => (name === "href" ? `#${id}` : null),
        }),
      },
      relatedTarget: null,
      preventDefault: () => {
        prevented = true;
      },
      ...extra,
    },
    prevented: () => prevented,
  };
};

describe("the rail's infrastructure requests", () => {
  it("moves the tab stop with one key request, and prevents the page's scroll", () => {
    const nav = navDouble();
    const requests: RailRequest[] = [];
    installRailKeys(nav.node, (request) => requests.push(request));

    const { event, prevented } = eventOn("intro", { key: "ArrowDown" });
    nav.fire("keydown", event);

    expect(requests).toEqual([{ type: "key", key: "ArrowDown" }]);
    expect(prevented()).toBe(true);
  });

  it("asks for the heading once on Enter and once on a click, never scrolling itself", () => {
    const enter = navDouble();
    const enterRequests: RailRequest[] = [];
    installRailKeys(enter.node, (request) => enterRequests.push(request));
    const key = eventOn("usage", { key: "Enter" });
    enter.fire("keydown", key.event);

    expect(enterRequests).toEqual([{ type: "navigate", id: "usage" }]);
    expect(key.prevented()).toBe(true);

    const click = navDouble();
    const clickRequests: RailRequest[] = [];
    installRailKeys(click.node, (request) => clickRequests.push(request));
    click.fire("click", eventOn("limits").event);

    // One navigation intent and no key request: the scroll is the Command's job.
    expect(clickRequests).toEqual([{ type: "navigate", id: "limits" }]);
  });

  it("names the focused row and clears it when focus leaves", () => {
    const nav = navDouble();
    const requests: RailRequest[] = [];
    installRailKeys(nav.node, (request) => requests.push(request));

    nav.fire("focusin", eventOn("setup").event);
    nav.fire("focusout", { target: null, relatedTarget: null });

    expect(requests).toEqual([
      { type: "focus", id: "setup" },
      { type: "focus", id: null },
    ]);
  });
});

describe("the shared derivation", () => {
  const here = fileURLToPath(new URL(".", import.meta.url));

  it("comes from outline-derive, and no second derivation exists in the port", () => {
    const frame = readFileSync(path.join(here, "view/frame.ts"), "utf8");

    expect(frame).toContain('from "../../outline-derive.ts"');
    expect(frame).toContain("outlineOf(document.order, document.blocks)");

    const sources = readdirSync(here, { recursive: true, encoding: "utf8" }).filter(
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    );
    for (const name of sources) {
      const text = readFileSync(path.join(here, name), "utf8");
      expect(text, name).not.toMatch(/export const outlineOf\b/u);
    }
  });
});
