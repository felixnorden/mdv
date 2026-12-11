// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { NodePath } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { readFileSync } from "node:fs";
import { describe, expect } from "vitest";

import { resolveExportTarget } from "./target.ts";

type Case = {
  readonly name: string;
  readonly argument: string | null;
  readonly source: string;
  readonly defaultFormat: string;
  readonly expect: {
    readonly destination?: string;
    readonly format?: string;
    readonly refusal?: string;
  };
};

type Suite = { readonly cases: readonly Case[] };

const suitePath = new URL("../../../editor/tests/export-cases.json", import.meta.url);

const suite = (): Suite => JSON.parse(readFileSync(suitePath, "utf8")) as Suite;

describe("export target", () => {
  it.effect("resolves every case in the shared export table as written", () =>
    Effect.gen(function* () {
      const cases = suite().cases;
      expect(cases.length).toBeGreaterThan(0);

      for (const entry of cases) {
        const resolved = yield* resolveExportTarget({
          argument: entry.argument,
          sourcePath: entry.source,
          configuredFormat: entry.defaultFormat,
        });

        if ("message" in resolved) {
          expect(entry.expect.refusal, entry.name).toBeDefined();
          expect(resolved.message, entry.name).toBe(entry.expect.refusal);
          continue;
        }

        expect(entry.expect.refusal, entry.name).toBeUndefined();
        expect(resolved, entry.name).toEqual({
          destination: entry.expect.destination,
          format: entry.expect.format,
        });
      }
    }).pipe(Effect.provide(NodePath.layer)),
  );

  it.effect("matches the configured format the way it matches an extension", () =>
    Effect.gen(function* () {
      const resolved = (configuredFormat: string) =>
        resolveExportTarget({ argument: null, sourcePath: "/tmp/a.md", configuredFormat });

      const lower = yield* resolved("html");
      const upper = yield* resolved("HTML");
      const shouting = yield* resolved("PDF");

      expect(lower).toEqual({ destination: "/tmp/a.html", format: "html" });
      expect(upper).toEqual({ destination: "/tmp/a.html", format: "html" });
      expect(shouting).toEqual({ destination: "/tmp/a.pdf", format: "pdf" });
    }).pipe(Effect.provide(NodePath.layer)),
  );

  it.effect("falls back to the default for a configured format it does not know", () =>
    Effect.gen(function* () {
      const resolved = yield* resolveExportTarget({
        argument: null,
        sourcePath: "/tmp/a.md",
        configuredFormat: "docx",
      });

      expect(resolved).toEqual({ destination: "/tmp/a.pdf", format: "pdf" });
    }).pipe(Effect.provide(NodePath.layer)),
  );
});
