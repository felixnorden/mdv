// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off strictEffectProvide:off
// effect/ui* is @stability unstable API: the regions are the experiment.
/**
 * The region set's evidence: the toolbar writes the one card slot once, a
 * session change is the toolbar's read and not the reading surface's, and the
 * sources keep the rules that make the split worth having. The mounted cases
 * live beside each region; this file holds the scans a mount cannot make.
 *
 * The source scans carry what a mount would only sample: no region takes a
 * document prop, no region reaches `infrastructure.ts`, and every atom write
 * names the atom module's own mutation function.
 */
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Exit, Layer, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { AtomRegistry } from "effect/reactivity";
import { TestHost } from "effect/ui/testing";
import { beforeAll, describe, expect, vi } from "vitest";

import { chromeAtom } from "../atoms.ts";
import { PlatformTestLayer } from "../../test-platform.ts";
import { Toolbar, ToolbarMessage } from "./toolbar.ts";

type Source = { readonly file: string; readonly text: string };

/** Every region source, as the scans read them. */
const regionSources = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly Source[],
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const entries = yield* fileSystem.readDirectory(import.meta.dirname).pipe(Effect.orDie);
  const names = Arr.filter(
    entries,
    (name) => Str.endsWith(name, ".ts") && !Str.endsWith(name, ".test.ts"),
  );
  const sources: Source[] = [];
  for (const name of names) {
    sources.push({
      file: name,
      text: yield* fileSystem.readFileString(`${import.meta.dirname}/${name}`).pipe(Effect.orDie),
    });
  }
  return sources;
});

/** The page's storage, stubbed: a region writes the slot through it. */
beforeAll(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    sessionStorage: {
      setItem: (key: string, value: string) => store.set(key, value),
      getItem: (key: string) => store.get(key) ?? null,
    },
    localStorage: {
      setItem: (key: string, value: string) => store.set(key, value),
      getItem: (key: string) => store.get(key) ?? null,
    },
  });
});

/** The RegionsTestLayer every region mount needs: the test host and one registry. */
const RegionsTestLayer = (registry: AtomRegistry.AtomRegistry) =>
  Layer.merge(TestHost.layer(), Layer.succeed(AtomRegistry.AtomRegistry, registry));

describe("the region set", () => {
  it.effect("writes the card slot once when the settings trigger is pressed", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      let writes = 0;
      registry.subscribe(chromeAtom, () => {
        writes += 1;
      });

      yield* Effect.gen(function* () {
        const root = yield* TestHost.mount(Toolbar, {});
        root.send(ToolbarMessage.InspectorToggled());
        yield* TestHost.settle;
      }).pipe(Effect.scoped, Effect.provide(RegionsTestLayer(registry)));

      // One write, not one per render: the key's set is the whole act.
      expect(writes).toBe(1);
      expect(registry.get(chromeAtom)).toBe("settings");
    }),
  );

  it.effect("reads the session in the toolbar and not in the reading surface", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const toolbar = yield* fileSystem
        .readFileString(`${import.meta.dirname}/toolbar.ts`)
        .pipe(Effect.orDie);
      const reading = yield* fileSystem
        .readFileString(`${import.meta.dirname}/reading-surface.ts`)
        .pipe(Effect.orDie);

      expect(toolbar).toContain("session: SessionKey");
      expect(reading).not.toContain("SessionKey");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("declares no document prop and reaches no infrastructure module", () =>
    Effect.gen(function* () {
      const sources = yield* regionSources();

      for (const { file, text } of sources) {
        expect(text, file).not.toContain("infrastructure.ts");
        // A props schema with a document field would make a region a second owner.
        expect(text, file).not.toMatch(/document:\s*Schema\./u);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("names only the atom module's writers, never an inline set", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const sources = yield* regionSources();

      for (const { file, text } of sources) {
        expect(text, file).not.toMatch(/registry\.set\(/u);
        expect(text, file).not.toMatch(/Atom\.set\(/u);
      }

      // The page's one union module is gone; each region declares its own.
      const messages = yield* fileSystem
        .readFileString(`${import.meta.dirname}/../messages.ts`)
        .pipe(Effect.exit);
      expect(Exit.isFailure(messages)).toBe(true);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("settles a frame on the reading surface's own message", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const reading = yield* fileSystem
        .readFileString(`${import.meta.dirname}/reading-surface.ts`)
        .pipe(Effect.orDie);
      const edge = yield* fileSystem
        .readFileString(`${import.meta.dirname}/../ingest.ts`)
        .pipe(Effect.orDie);

      expect(reading).toContain("SettleReading.make");
      expect(reading).toContain("provider: FrameKey");
      // The edge computes the facts and settles nothing itself.
      expect(edge).not.toContain("restoreAnchorHere");
      expect(edge).not.toContain("placeCursorHere");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
