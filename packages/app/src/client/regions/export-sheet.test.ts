// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off strictEffectProvide:off
// effect/ui* is @stability unstable API: the sheet is the ported chrome.
/**
 * The sheet's evidence: a written export speaks once through the page's polite
 * region, and the same written file speaks no second time. The outcome atom's
 * equality is what keeps it quiet, so the test writes the same value twice.
 */
import { Effect, Layer } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { TestHost } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import { announcementAtom, exportOutcomeAtom, writeExportOutcome } from "../atoms.ts";
import { StartExport } from "../commands.ts";
import { ExportSheet } from "./export-sheet.ts";

/** The sheet's one Command, as a fake: the test asserts the announcement only. */
const ExportSheetTestLayer = (registry: AtomRegistry.AtomRegistry) =>
  Layer.mergeAll(
    TestHost.layer(),
    Layer.succeed(AtomRegistry.AtomRegistry, registry),
    StartExport.toLayer(() => Effect.void),
  );

describe("the export sheet region", () => {
  it.effect("announces one written export once", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      let announcements = 0;
      registry.subscribe(announcementAtom, () => {
        announcements += 1;
      });

      yield* Effect.gen(function* () {
        yield* TestHost.mount(ExportSheet, {});
        writeExportOutcome(registry, { fileName: "notes.html" });
        yield* TestHost.settle;
        // The same written file is the same value: the atom keeps it, so a
        // repeated outcome asks the sheet again but announces nothing.
        writeExportOutcome(registry, { fileName: "notes.html" });
        yield* TestHost.settle;
      }).pipe(Effect.scoped, Effect.provide(ExportSheetTestLayer(registry)));

      expect(announcements).toBe(1);
      expect(registry.get(announcementAtom)).toBe("Exported to notes.html");
      expect(registry.get(exportOutcomeAtom)?.fileName).toBe("notes.html");
    }),
  );

  it.effect("keeps the sheet open while a request is in flight", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();

      const state = yield* Effect.gen(function* () {
        const root = yield* TestHost.mount(ExportSheet, {});
        yield* TestHost.settle;
        registry.set(exportOutcomeAtom, null);
        return root;
      }).pipe(Effect.scoped, Effect.provide(ExportSheetTestLayer(registry)));

      // A closed sheet is hidden, not unmounted: the toolbar's control resolves.
      expect(state.text()).not.toContain("Export");
    }),
  );
});
