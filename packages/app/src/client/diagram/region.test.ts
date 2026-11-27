import { sentenceFor, type DiagramFailure } from "@mdv/core/protocol";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { applyState, sourceLineOf, type RegionElements } from "./region.tsx";
import type { DiagramState } from "./state.ts";

const directory = fileURLToPath(new URL(".", import.meta.url));

type Recorded = {
  readonly appended: unknown[];
  removed: number;
  readonly replaced: unknown[];
  readonly regionState: Record<string, string>;
  readonly style: Record<string, string>;
};

const failedState = (failure: DiagramFailure, line?: number): DiagramState => ({
  _tag: "failed",
  generation: "h1",
  failure,
  ...(line === undefined ? {} : { line }),
});

/** A structural double: no DOM, only the writes the feature may make. */
const harness = (): { elements: RegionElements; recorded: Recorded } => {
  const recorded: Recorded = {
    appended: [],
    removed: 0,
    replaced: [],
    regionState: {},
    style: {},
  };

  const region = {
    dataset: recorded.regionState,
    style: recorded.style,
    append: (child: unknown) => recorded.appended.push(child),
    querySelectorAll: () => [],
  } as unknown as HTMLElement;

  const source = { hidden: true } as HTMLElement;
  const skeleton = {
    remove: () => {
      recorded.removed += 1;
    },
    replaceWith: (next: unknown) => recorded.replaced.push(next),
  } as unknown as HTMLElement;

  const createElement = (tagName: string): HTMLElement =>
    ({
      tagName: tagName.toUpperCase(),
      textContent: "",
      attributes: {} as Record<string, string>,
      setAttribute(this: { attributes: Record<string, string> }, name: string, value: string) {
        this.attributes[name] = value;
      },
    }) as unknown as HTMLElement;

  const parseSvg = (): Element =>
    ({
      setAttribute: () => undefined,
    }) as unknown as Element;

  return {
    elements: { region, skeleton, source, createElement, parseSvg },
    recorded,
  };
};

describe("applyState", () => {
  it("reveals the server's source and appends one line when the state is failed", () => {
    const { elements, recorded } = harness();
    const state = failedState("rejected", 4);

    applyState(elements, state);

    expect(recorded.removed).toBe(1);
    expect(elements.source.hidden).toBe(false);
    expect(recorded.appended).toHaveLength(1);

    const line = recorded.appended[0] as {
      textContent: string;
      attributes: Record<string, string>;
    };
    expect(line.textContent).toBe(sentenceFor("rejected", 4));
    expect(line.attributes["data-mdv-diagram-error"]).toBe("true");
    expect(line.attributes["role"]).toBe("status");
    expect(recorded.regionState["mdvDiagramState"]).toBe("failed");
    expect(recorded.style).toEqual({});
  });

  it("installs the sanitised drawing and keeps the source when the state is drawn", () => {
    const { elements, recorded } = harness();

    applyState(elements, { _tag: "drawn", generation: "h1" }, "<svg></svg>");

    expect(recorded.replaced).toHaveLength(1);
    expect(recorded.removed).toBe(0);
    expect(elements.source.hidden).toBe(true);
    expect(recorded.regionState["mdvDiagramState"]).toBe("drawn");
  });

  it("hides the server's source again when a drawing replaces a revealed one", () => {
    const { elements } = harness();

    applyState(elements, failedState("rejected", 4));
    expect(elements.source.hidden).toBe(false);

    applyState(elements, { _tag: "drawn", generation: "h2" }, "<svg></svg>");

    expect(elements.source.hidden).toBe(true);
  });
});

describe("sourceLineOf", () => {
  it("maps a translated line back to the fence line", () => {
    // A fence whose blank second line made the message the third source line.
    const lines = [1, 1, 3];

    expect(sourceLineOf(lines, 2)).toBe(1);
    expect(sourceLineOf(lines, 3)).toBe(3);
  });

  it("keeps the renderer's own line when the source needed no translation", () => {
    expect(sourceLineOf(undefined, 4)).toBe(4);
  });
});

describe("region sources", () => {
  it("reads no layout when it installs a drawing", () => {
    const forbidden = [
      "getBoundingClientRect",
      "offsetHeight",
      "clientHeight",
      "offsetWidth",
      "clientWidth",
      "getComputedStyle",
      "scrollHeight",
    ];

    for (const file of ["region.tsx", "state.ts", "engine.ts"]) {
      const source = readFileSync(path.join(directory, file), "utf8");
      for (const needle of forbidden) {
        expect(source.includes(needle), `${file} reads ${needle}`).toBe(false);
      }
    }
  });
});
