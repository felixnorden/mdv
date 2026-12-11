import { Array as Arr, Record as Rec, String as Str } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installScrollableBlocks } from "./content-actions.ts";

/**
 * A scroll box is reconciled from DOM geometry and a mutation callback, so the
 * test carries a minimal element and observer pair instead of a browser. The
 * kinds themselves are the part the browser suite cannot reach cheaply: a wide
 * diagram or figure needs a real drawing pass.
 */

/** Only the selectors `controls.ts` uses: a tag, or one attribute in brackets. */
const ATTRIBUTE = /^\[([a-z-]+)\]$/u;

class FakeElement {
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  parent: FakeElement | null = null;
  scrollWidth = 0;
  clientWidth = 768;

  constructor(readonly tagName: string) {}

  append(...nodes: FakeElement[]): this {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
    return this;
  }

  get tabIndex(): number {
    const value = this.getAttribute("tabindex");
    return value === null ? -1 : Number(value);
  }

  set tabIndex(value: number) {
    this.setAttribute("tabindex", String(value));
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  matches(selector: string): boolean {
    return Arr.some(
      Arr.map(Str.split(selector, ","), (part) => Str.trim(part)),
      (part) => this.matchesOne(part),
    );
  }

  closest(selector: string): FakeElement | null {
    if (this.matches(selector)) return this;
    return this.parent?.closest(selector) ?? null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const found: FakeElement[] = [];
    for (const child of this.children) {
      if (child.matches(selector)) found.push(child);
      found.push(...child.querySelectorAll(selector));
    }
    return found;
  }

  private matchesOne(part: string): boolean {
    const attribute = ATTRIBUTE.exec(part);
    if (attribute?.[1] !== undefined) return this.attributes.has(attribute[1]);
    if (part !== this.tagName) return false;
    return part === "pre" || part === "table" || part === "figure";
  }
}

let emit: ((records: unknown[]) => void) | null = null;

class ResizeObserverStub {
  observe(): void {}
  disconnect(): void {}
}

class MutationObserverStub {
  constructor(callback: (records: unknown[]) => void) {
    emit = callback;
  }
  observe(): void {}
  disconnect(): void {}
}

const element = (tagName: string, attributes: Record<string, string> = {}): FakeElement => {
  const node = new FakeElement(tagName);
  for (const [name, value] of Rec.toEntries(attributes)) node.setAttribute(name, value);
  return node;
};

/** A block wrapper holding one source, sized so the source outgrows it. */
const blockOf = (
  source: FakeElement,
  id = "x",
  sourceWidth = 1500,
): { readonly block: FakeElement; readonly source: FakeElement } => {
  const block = element("div", { "data-block-id": id });
  source.scrollWidth = sourceWidth;
  return { block: block.append(source), source };
};

const container = element("main");

beforeEach(() => {
  container.children.length = 0;
  emit = null;
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  vi.stubGlobal("MutationObserver", MutationObserverStub);
  vi.stubGlobal("Element", FakeElement);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const install = (): FakeElement => {
  installScrollableBlocks(container as unknown as HTMLElement);
  return container;
};

const attributesOf = (node: FakeElement): Record<string, string> =>
  Rec.fromEntries(node.attributes);

describe("scrollable blocks", () => {
  it("names each kind it marks", () => {
    const table = blockOf(element("table"), "t");
    const fence = blockOf(element("pre"), "c");
    const diagram = blockOf(element("div", { "data-mdv-diagram": "flowchart" }), "d");
    const figure = blockOf(element("figure"), "f");
    container.append(table.block, fence.block, diagram.block, figure.block);

    install();

    // Prose blocks scroll as a block; a fence scrolls itself, so it carries the
    // marker and the name on the `pre`.
    expect(table.block.getAttribute("aria-label")).toBe("Table");
    expect(diagram.block.getAttribute("aria-label")).toBe("Diagram");
    expect(figure.block.getAttribute("aria-label")).toBe("Figure");
    expect(fence.source.getAttribute("aria-label")).toBe("Code block");
    expect(attributesOf(fence.source)).toMatchObject({
      role: "group",
      tabindex: "0",
      "data-mdv-scroll": "true",
      "data-mdv-scroll-own": "tabindex role aria-label",
    });
    expect(fence.block.hasAttribute("data-mdv-scroll")).toBe(false);
  });

  it("measures the source, so a chip hanging over the edge marks nothing", () => {
    const { block } = blockOf(element("table"), "x", 600);
    // The block's own scroll extent carries the copy chip; the table fits.
    block.scrollWidth = 900;
    container.append(block);

    install();

    expect(block.hasAttribute("data-mdv-scroll")).toBe(false);
    expect(block.hasAttribute("role")).toBe(false);
    expect(block.hasAttribute("tabindex")).toBe(false);
  });

  it("keeps an authored tab stop and does not claim it", () => {
    const { block, source } = blockOf(element("pre", { tabindex: "0" }));
    container.append(block);

    install();

    expect(source.getAttribute("tabindex")).toBe("0");
    expect(source.getAttribute("data-mdv-scroll-own")).toBe("role aria-label");
  });

  it("raises a negative tab stop, then puts the authored value back", () => {
    const { block, source } = blockOf(element("pre", { tabindex: "-1" }));
    container.append(block);

    install();

    expect(source.getAttribute("tabindex")).toBe("0");
    expect(source.getAttribute("data-mdv-scroll")).toBe("true");

    // The source shrinks: the patch rechecks the block it landed in.
    source.scrollWidth = 100;
    emit?.([{ target: block, addedNodes: [] }]);

    expect(attributesOf(source)).toEqual({ tabindex: "-1" });
  });

  it("takes the stop back when the source leaves", () => {
    const { block, source } = blockOf(element("table"));
    container.append(block);
    install();
    expect(block.getAttribute("data-mdv-scroll")).toBe("true");

    // A detached source measures nothing, which is what releases the stop.
    source.scrollWidth = 0;
    block.children.length = 0;
    emit?.([{ target: block, addedNodes: [] }]);

    expect(attributesOf(block)).toEqual({ "data-block-id": "x" });
  });
});
