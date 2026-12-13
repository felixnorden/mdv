// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off strictEffectProvide:off
// effect/ui* is @stability unstable API: the regions are the experiment.
/**
 * The toolbar's evidence: a press on the settings trigger is one write to the
 * one card slot, through the shared key, and the bar's `aria-expanded` follows
 * the write. The test host mounts the region over a seeded registry, so the
 * read is the registry's and not a prop.
 */
import { Effect, Layer } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { TestHost } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { beforeAll, describe, expect, vi } from "vitest";

import { chromeAtom } from "../atoms.ts";
import { Toolbar, ToolbarMessage } from "./toolbar.ts";

/** The page's storage, stubbed: the toolbar's Command writes the stored slot. */
beforeAll(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    sessionStorage: {
      setItem: (key: string, value: string) => store.set(key, value),
      getItem: (key: string) => store.get(key) ?? null,
    },
  });
});

const ToolbarTestLayer = (registry: AtomRegistry.AtomRegistry) =>
  Layer.merge(TestHost.layer(), Layer.succeed(AtomRegistry.AtomRegistry, registry));

type Node = TestHost.TestNode;

/** The first element under `root` whose attributes match, depth first. */
const elementWith = (root: Node, name: string, value: string): TestHost.TestElement | null => {
  if (root._tag !== "Element") return null;
  if (root.attrs[name] === value) return root;
  for (const child of root.children) {
    const found = elementWith(child, name, value);
    if (found !== null) return found;
  }
  return null;
};

describe("the toolbar region", () => {
  it.effect("writes the card slot once and the bar follows", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const writes: string[] = [];
      registry.subscribe(chromeAtom, (chrome) => {
        writes.push(chrome);
      });

      const expanded = yield* Effect.gen(function* () {
        const root = yield* TestHost.mount(Toolbar, {});
        root.send(ToolbarMessage.InspectorToggled());
        yield* TestHost.settle;
        return elementWith(root.container, "data-inspector-toggle", "true")?.attrs;
      }).pipe(Effect.scoped, Effect.provide(ToolbarTestLayer(registry)));

      // One write, not one per render: the key's set is the whole act.
      expect(writes).toEqual(["settings"]);
      expect(registry.get(chromeAtom)).toBe("settings");
      expect(expanded?.["aria-expanded"]).toBe("true");
    }),
  );

  it.effect("closes the card it already owns on a second press", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();

      yield* Effect.gen(function* () {
        const root = yield* TestHost.mount(Toolbar, {});
        root.send(ToolbarMessage.InspectorToggled());
        yield* TestHost.settle;
        root.send(ToolbarMessage.InspectorToggled());
        yield* TestHost.settle;
      }).pipe(Effect.scoped, Effect.provide(ToolbarTestLayer(registry)));

      expect(registry.get(chromeAtom)).toBe("nothing");
    }),
  );
});
