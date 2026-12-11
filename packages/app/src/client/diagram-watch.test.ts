/**
 * The port's diagram rules, without a browser: the region list is read from the
 * document, a hash is drawn once, and a completion whose block moved to a new
 * hash while the family loaded writes nothing. The two feature modules are
 * imported dynamically only, so no renderer byte reaches the entry chunk.
 */
import type { DiagramPayload, WireBlock } from "@mdv/core/protocol";
import { Array as Arr, Result, String as Str } from "effect";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { RenderOutcome } from "./diagram/engine.ts";
import type { RegionElements } from "./diagram/paint.ts";
import type { DiagramState } from "./diagram/state.ts";
import { emptyPreviewState, type PreviewState } from "./store.ts";
import { createWatch, diagramRegions, type DiagramWatchDeps } from "./diagram-watch.ts";

const here = fileURLToPath(new URL(".", import.meta.url));

const payload = (overrides: Partial<DiagramPayload> = {}): DiagramPayload => ({
  family: "flowchart",
  syntax: "mermaid",
  source: "flowchart TD\n  A --> B\n",
  translated: "flowchart TD\n  A --> B\n",
  coverage: "covered",
  ...overrides,
});

const block = (id: string, hash: string, diagram?: DiagramPayload): WireBlock => ({
  id: id as WireBlock["id"],
  hash,
  kind: "diagram",
  range: { startLine: 1, endLine: 1 },
  hast: { type: "element", tagName: "div", properties: {}, children: [] },
  ...(diagram === undefined ? {} : { diagram }),
});

const documentOf = (...blocks: readonly WireBlock[]): PreviewState => ({
  ...emptyPreviewState,
  order: Arr.map(blocks, (entry) => entry.id),
  blocks: new Map(Arr.map(blocks, (entry) => [entry.id, entry])),
});

const node = (): HTMLElement => ({}) as unknown as HTMLElement;

const elements: RegionElements = {
  region: node(),
  skeleton: null,
  source: node(),
  createElement: node,
  parseSvg: () => ({}) as unknown as Element,
};

type Installed = {
  readonly state: DiagramState;
  readonly markup?: string;
};

type Recorded = {
  loads: number;
  resets: number;
  readonly installed: Installed[];
};

/** A page's worth of deps, with the four DOM contacts recorded instead of made. */
const harness = (
  outcome: RenderOutcome,
  options: {
    readonly gate?: Promise<void>;
    /** What the region lookup answers, in order; the last one repeats. */
    readonly regions?: readonly (RegionElements | null)[];
  } = {},
): { deps: DiagramWatchDeps; recorded: Recorded } => {
  const recorded: Recorded = { loads: 0, resets: 0, installed: [] };
  const gate = options.gate;
  const regions = options.regions ?? [elements];
  let seen = 0;
  return {
    recorded,
    deps: {
      load: async () => {
        recorded.loads += 1;
        if (gate !== undefined) await gate;
        return {
          renderDiagram: () => Promise.resolve(outcome),
          realEngine: {
            register: () => undefined,
            registered: () => true,
            render: () => ({ svg: "" }),
          },
          sanitizeSvg: () => "<svg></svg>",
        };
      },
      regionOf: () => {
        const found = regions[Math.min(seen, regions.length - 1)];
        seen += 1;
        return found === undefined ? elements : found;
      },
      reset: () => {
        recorded.resets += 1;
      },
      install: (_elements, state, markup) => {
        recorded.installed.push({ state, ...(markup === undefined ? {} : { markup }) });
      },
    },
  };
};

const regionOf = (id: string, hash: string, diagram = payload()) => ({ id, hash, diagram });

describe("diagramRegions", () => {
  it("names only the covered regions, in paint order", () => {
    const document = documentOf(
      block("a", "h1", payload()),
      block("b", "h2"),
      block("c", "h3", payload({ coverage: "undrawn" })),
      block("d", "h4", payload({ family: "gantt" })),
    );

    expect(Arr.map(diagramRegions(document), (region) => region.id)).toEqual(["a", "d"]);
  });
});

describe("the draw", () => {
  it("draws a covered region once and replaces no node on a frame at the same hash", async () => {
    const { deps, recorded } = harness(Result.succeed("<svg></svg>"));
    const watch = createWatch(deps);

    await watch.settle([regionOf("a", "h1")]);
    expect(recorded.resets).toBe(1);
    expect(recorded.installed).toEqual([
      { state: { _tag: "drawn", generation: "h1" }, markup: "<svg></svg>" },
    ]);

    // A patch to a paragraph names the same regions; the drawing stays.
    await watch.settle([regionOf("a", "h1")]);
    expect(recorded.loads).toBe(1);
    expect(recorded.resets).toBe(1);
    expect(recorded.installed).toHaveLength(1);
  });

  it("draws again when the block's hash moved", async () => {
    const { deps, recorded } = harness(Result.succeed("<svg></svg>"));
    const watch = createWatch(deps);

    await watch.settle([regionOf("a", "h1")]);
    await watch.settle([regionOf("a", "h2")]);

    expect(Arr.map(recorded.installed, (entry) => entry.state)).toEqual([
      { _tag: "drawn", generation: "h1" },
      { _tag: "drawn", generation: "h2" },
    ]);
  });

  it("clears the node a patch replaced before painting the new one", async () => {
    // The old node is what the command sees first; the fresh one lands while
    // the family loads, and both are cleared before the drawing is installed.
    const replaced = { ...elements, region: node() };
    const { deps, recorded } = harness(Result.succeed("<svg></svg>"), {
      regions: [elements, replaced],
    });
    const watch = createWatch(deps);

    await watch.settle([regionOf("a", "h2")]);

    expect(recorded.resets).toBe(2);
    expect(recorded.installed).toEqual([
      { state: { _tag: "drawn", generation: "h2" }, markup: "<svg></svg>" },
    ]);
  });

  it("draws again when a block leaves and comes back at the same hash", async () => {
    // The first settle finds no node, so the hash is forgotten; the block's
    // return at the same hash must draw, as a fresh mount does in the React arm.
    const { deps, recorded } = harness(Result.succeed("<svg></svg>"), {
      // Both lookups of the first settle miss; both of the second find it.
      regions: [null, null, elements, elements],
    });
    const watch = createWatch(deps);

    await watch.settle([regionOf("a", "h1")]);
    expect(recorded.installed).toHaveLength(0);

    await watch.settle([regionOf("a", "h1")]);
    expect(recorded.installed).toEqual([
      { state: { _tag: "drawn", generation: "h1" }, markup: "<svg></svg>" },
    ]);
  });

  it("discards a completion whose hash moved while the family was loading", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { deps, recorded } = harness(Result.succeed("<svg></svg>"), { gate });
    const watch = createWatch(deps);

    const first = watch.settle([regionOf("a", "h1")]);
    const second = watch.settle([regionOf("a", "h2")]);
    release();
    await Promise.all([first, second]);

    // The first draw found the hash moved, so only the newest result is painted.
    expect(recorded.installed).toEqual([
      { state: { _tag: "drawn", generation: "h2" }, markup: "<svg></svg>" },
    ]);
  });

  it("maps a rejected renderer line back to the author's line", async () => {
    const { deps, recorded } = harness(Result.fail({ reason: "rejected", line: 2 }));
    const watch = createWatch(deps);

    await watch.settle([
      regionOf("a", "h1", payload({ lines: [1, 1, 3], translated: "gantt\n  title\nA: 1" })),
    ]);

    expect(recorded.installed).toEqual([
      {
        state: { _tag: "failed", generation: "h1", failure: "rejected", line: 1 },
      },
    ]);
  });
});

describe("the lazy imports", () => {
  it("reaches the renderer and the sanitiser only through dynamic imports", () => {
    const source = readFileSync(path.join(here, "diagram-watch.ts"), "utf8");
    const statics = Arr.map(
      [...Str.matchAll(source, /^import\s(?!type\b)[\s\S]*?from\s+"([^"]+)";/gmu)],
      (match) => match[1] ?? "",
    );

    expect(statics).not.toContain("../diagram/engine.ts");
    expect(statics).not.toContain("../diagram/sanitize.ts");
    expect(source).toContain('import("./diagram/engine.ts")');
    expect(source).toContain('import("./diagram/sanitize.ts")');
  });
});
