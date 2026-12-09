// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the regions are the experiment.
/**
 * The region set's evidence: the toolbar writes the one card slot once; a
 * session change is the toolbar's read and not the reading surface's; a written
 * export announces once; and the sources keep the rules that make the split
 * worth having.
 *
 * The source scans carry what a mount would only sample: no region takes a
 * document prop, no region reaches `infrastructure.ts`, and every atom write
 * names the atom module's own mutation function.
 */
import { Effect, Layer } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { TestHost } from "effect/ui/testing";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { announcementAtom, chromeAtom, exportOutcomeAtom, writeExportOutcome } from "../atoms.ts";
import { ExportSheet } from "./export-sheet.ts";
import { Toolbar, ToolbarMessage } from "./toolbar.ts";

const here = fileURLToPath(new URL(".", import.meta.url));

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

/** Every region source, as the scans read them. */
const regionSources = (): readonly { readonly file: string; readonly text: string }[] =>
  readdirSync(here)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => ({ file: name, text: readFileSync(path.join(here, name), "utf8") }));

/** The layers every region mount needs: the test host and one registry. */
const layers = (registry: AtomRegistry.AtomRegistry) =>
  Layer.merge(TestHost.layer(), Layer.succeed(AtomRegistry.AtomRegistry, registry));

describe("the region set", () => {
  it("writes the card slot once when the settings trigger is pressed", async () => {
    const registry = AtomRegistry.make();
    let writes = 0;
    registry.subscribe(chromeAtom, () => {
      writes += 1;
    });

    await Effect.runPromise(
      Effect.gen(function* () {
        const root = yield* TestHost.mount(Toolbar, {});
        root.send(ToolbarMessage.InspectorToggled());
        yield* TestHost.settle;
      }).pipe(Effect.scoped, Effect.provide(layers(registry))),
    );

    // One write, not one per render: the key's set is the whole act.
    expect(writes).toBe(1);
    expect(registry.get(chromeAtom)).toBe("settings");
  });

  it("reads the session in the toolbar and not in the reading surface", () => {
    const toolbar = readFileSync(path.join(here, "toolbar.ts"), "utf8");
    const reading = readFileSync(path.join(here, "reading-surface.ts"), "utf8");

    expect(toolbar).toContain("session: SessionKey");
    expect(reading).not.toContain("SessionKey");
  });

  it("announces one written export once", async () => {
    const registry = AtomRegistry.make();
    let announcements = 0;
    registry.subscribe(announcementAtom, () => {
      announcements += 1;
    });

    await Effect.runPromise(
      Effect.gen(function* () {
        yield* TestHost.mount(ExportSheet, {});
        writeExportOutcome(registry, { fileName: "notes.html" });
        yield* TestHost.settle;
        // The same written file is the same value: the atom keeps it, so a
        // repeated outcome asks the sheet again but announces nothing.
        writeExportOutcome(registry, { fileName: "notes.html" });
        yield* TestHost.settle;
      }).pipe(Effect.scoped, Effect.provide(layers(registry))),
    );

    expect(announcements).toBe(1);
    expect(registry.get(announcementAtom)).toBe("Exported to notes.html");
    expect(registry.get(exportOutcomeAtom)?.fileName).toBe("notes.html");
  });

  it("declares no document prop and reaches no infrastructure module", () => {
    for (const { file, text } of regionSources()) {
      expect(text, file).not.toContain("infrastructure.ts");
      // A props schema with a document field would make a region a second owner.
      expect(text, file).not.toMatch(/document:\s*Schema\./u);
    }
  });

  it("names only the atom module's writers, never an inline set", () => {
    for (const { file, text } of regionSources()) {
      expect(text, file).not.toMatch(/registry\.set\(/u);
      expect(text, file).not.toMatch(/Atom\.set\(/u);
    }

    // The page's one union module is gone; each region declares its own.
    expect(() => readFileSync(path.join(here, "../messages.ts"), "utf8")).toThrow();
  });

  it("settles a frame on the reading surface's own message", () => {
    const reading = readFileSync(path.join(here, "reading-surface.ts"), "utf8");
    const edge = readFileSync(path.join(here, "../ingest.ts"), "utf8");

    expect(reading).toContain("SettleReading.make");
    expect(reading).toContain("owner: FrameKey");
    // The edge computes the facts and settles nothing itself.
    expect(edge).not.toContain("restoreAnchorHere");
    expect(edge).not.toContain("placeCursorHere");
  });
});
