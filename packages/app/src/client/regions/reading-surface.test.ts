// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off strictEffectProvide:off
// effect/ui* is @stability unstable API: the regions are the experiment.
/**
 * The split's evidence: a session frame moves the toolbar's heading and leaves
 * the reading surface's value untouched. The reading surface reads its own
 * derived atom, so a session's chrome cannot repaint the blocks.
 */
import { Effect, Layer } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { TestHost } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import type { ServerMessage, SessionMessage } from "@mdv/core/protocol";

import { applyServerMessage, emptyPreviewState } from "../store.ts";
import { identityAtom, readingAtom, writeDocument } from "../atoms.ts";
import { ReadingSurface } from "./reading-surface.ts";
import { Toolbar } from "./toolbar.ts";

const snapshot: ServerMessage = {
  _tag: "snapshot",
  seq: 1,
  title: "Kitchen Sink",
  blocks: [],
};

const session: SessionMessage = {
  _tag: "session",
  fileName: "notes.md",
  title: "Kitchen Sink",
  showFileName: true,
  width: "640px",
  fontSize: "16px",
  markdownCss: null,
  codeCss: null,
  scrollMode: "middle",
  smoothScroll: true,
  themeMode: "light",
};

const ReadingSurfaceTestLayer = (registry: AtomRegistry.AtomRegistry) =>
  Layer.merge(TestHost.layer(), Layer.succeed(AtomRegistry.AtomRegistry, registry));

describe("a session frame", () => {
  it.effect("repaints the toolbar's heading and leaves the reading surface alone", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const withSnapshot = applyServerMessage(emptyPreviewState, snapshot);
      writeDocument(registry, withSnapshot);

      const readingValue = registry.get(readingAtom);
      const identityValue = registry.get(identityAtom);
      const readingNotifies: number[] = [];
      const identityNotifies: number[] = [];
      registry.subscribe(readingAtom, () => readingNotifies.push(1));
      registry.subscribe(identityAtom, () => identityNotifies.push(1));

      const { aside, bar } = yield* Effect.gen(function* () {
        const reading = yield* TestHost.mount(ReadingSurface, {});
        const toolbar = yield* TestHost.mount(Toolbar, {});
        yield* TestHost.settle;
        const before = { aside: reading.text(), bar: toolbar.text() };

        writeDocument(registry, applyServerMessage(withSnapshot, session));
        yield* TestHost.settle;

        return {
          aside: { before: before.aside, after: reading.text() },
          bar: {
            before: before.bar,
            after: toolbar.text(),
          },
        };
      }).pipe(Effect.scoped, Effect.provide(ReadingSurfaceTestLayer(registry)));

      // The session moves the toolbar; the reading surface's value is the same
      // object, because nothing it paints moved.
      expect(identityNotifies).toHaveLength(1);
      expect(readingNotifies).toHaveLength(0);
      expect(registry.get(readingAtom)).toBe(readingValue);
      expect(registry.get(identityAtom)).not.toBe(identityValue);
      expect(bar.after).toContain("notes.md");
      expect(aside.after).toBe(aside.before);
    }),
  );
});
