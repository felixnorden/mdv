// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off strictEffectProvide:off
// effect/ui* is @stability unstable API: the shell composes the regions.
/**
 * The shell's evidence: a chrome toggle repaints the outer element and leaves
 * both derivations alone. The two derived atoms keep their identity, so a card
 * opening cannot re-derive the document.
 */
import { Effect, Layer } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { TestHost } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import { chromeAtom, issuesAtom, outlineAtom } from "../atoms.ts";
import { FollowLink, StartExport } from "../commands.ts";
import { Shell } from "./shell.ts";

/** The two Commands the shell's children issue, as fakes. */
const ShellTestLayer = (registry: AtomRegistry.AtomRegistry) =>
  Layer.mergeAll(
    TestHost.layer(),
    Layer.succeed(AtomRegistry.AtomRegistry, registry),
    StartExport.toLayer(() => Effect.void),
    FollowLink.toLayer(() => Effect.void),
  );

type Node = TestHost.TestNode;

/** The first element under `root` whose attribute equals `value`, depth first. */
const elementWith = (root: Node, name: string, value: string): TestHost.TestElement | null => {
  if (root._tag !== "Element") return null;
  if (root.attrs[name] === value) return root;
  for (const child of root.children) {
    const found = elementWith(child, name, value);
    if (found !== null) return found;
  }
  return null;
};

describe("the shell region", () => {
  it.effect("follows the one card slot without re-deriving the document", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const issues = registry.get(issuesAtom);
      const outline = registry.get(outlineAtom);

      const states = yield* Effect.gen(function* () {
        const root = yield* TestHost.mount(Shell, {});
        yield* TestHost.settle;
        const closed = elementWith(root.container, "data-inspector", "closed") !== null;

        registry.set(chromeAtom, "settings");
        yield* TestHost.settle;
        const open = elementWith(root.container, "data-inspector", "open") !== null;

        registry.set(chromeAtom, "nothing");
        yield* TestHost.settle;
        const closedAgain = elementWith(root.container, "data-inspector", "closed") !== null;
        return { closed, open, closedAgain };
      }).pipe(Effect.scoped, Effect.provide(ShellTestLayer(registry)));

      expect(states).toEqual({ closed: true, open: true, closedAgain: true });
      expect(registry.get(issuesAtom)).toBe(issues);
      expect(registry.get(outlineAtom)).toBe(outline);
    }),
  );
});
