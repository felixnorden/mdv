// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off strictEffectProvide:off
// effect/ui* is @stability unstable API: the reading surface issues the Command.
/**
 * The reading surface's settlements, as Commands: the ingest edge computes the
 * facts, the region issues `SettleReading`, and this file holds the ordering and
 * the refusals. The three effects are the plan's RestoreAnchor, PlaceCursor and
 * DrawDiagrams, now one Command; the draw rule itself stays
 * `diagram-watch.test.ts`'s guard.
 *
 * A patch's anchor waits for the frame that paints the blocks, a cursor places
 * nothing when its block is not in the page, and an empty settle touches no
 * document at all.
 */
import { Effect, Layer } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { TestHost } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";

import { ReadingMessage, ReadingSurface } from "./regions/reading-surface.ts";

const SettleCommandsTestLayer = (registry: AtomRegistry.AtomRegistry) =>
  Layer.merge(TestHost.layer(), Layer.succeed(AtomRegistry.AtomRegistry, registry));

/** The page's handles, recorded in the order the Command reaches for them. */
const contact: string[] = [];
const frames: number[] = [];
const queries: string[] = [];
const scrolls: number[] = [];

beforeEach(() => {
  contact.length = 0;
  frames.length = 0;
  queries.length = 0;
  scrolls.length = 0;
  vi.stubGlobal("requestAnimationFrame", (run: (time: number) => void) => {
    contact.push("frame");
    frames.push(1);
    run(0);
    return frames.length;
  });
  vi.stubGlobal("document", {
    querySelector: (selector: string) => {
      queries.push(selector);
      return null;
    },
  });
  vi.stubGlobal("window", {
    scrollTo: () => scrolls.push(1),
    matchMedia: () => ({ matches: false }),
    scrollY: 0,
    innerHeight: 800,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const settle = (facts: {
  readonly anchor: boolean;
  readonly cursor: null | {
    readonly blockId: string;
    readonly fraction: number;
    readonly seq: number;
    readonly appliedSeq: number;
    readonly mode: "middle" | "top" | "relative";
    readonly smooth: boolean;
  };
  readonly diagrams: readonly never[];
}) => {
  const registry = AtomRegistry.make();
  return Effect.gen(function* () {
    const root = yield* TestHost.mount(ReadingSurface, {});
    root.send(ReadingMessage.Settle(facts));
    yield* TestHost.settle;
    // The Command's own promise resolves after the paint barrier.
    yield* TestHost.settle;
  }).pipe(Effect.scoped, Effect.provide(SettleCommandsTestLayer(registry)));
};

describe("the reading surface's settlements", () => {
  it.effect("touches no document when the frame carries no facts", () =>
    Effect.gen(function* () {
      yield* settle({ anchor: false, cursor: null, diagrams: [] });

      expect(queries).toEqual([]);
      expect(frames).toEqual([]);
      expect(scrolls).toEqual([]);
    }),
  );

  it.effect("waits one frame before correcting a patch's anchor", () =>
    Effect.gen(function* () {
      yield* settle({ anchor: true, cursor: null, diagrams: [] });

      // The measurement runs after the frame that paints the new blocks.
      expect(frames).toHaveLength(1);
      expect(queries).toEqual([".preview-body"]);
      expect(scrolls).toEqual([]);
    }),
  );

  it.effect("places nothing when the cursor's block is not in the page", () =>
    Effect.gen(function* () {
      yield* settle({
        anchor: false,
        cursor: {
          blockId: "b2",
          fraction: 0.5,
          seq: 4,
          appliedSeq: 4,
          mode: "middle",
          smooth: true,
        },
        diagrams: [],
      });

      expect(queries).toEqual(['[data-block-id="b2"]']);
      expect(scrolls).toEqual([]);
    }),
  );
});
