import { Effect, Result } from "effect";
import { it } from "@effect/vitest";
import { describe, expect, vi } from "vitest";

import type { DiagramModule } from "./loader.ts";
import { jsonTextOf } from "@mdv/core/json-text";
import { renderDiagram, type Engine } from "./engine.ts";

const module: DiagramModule = { default: { type: "flowchart" } };

const engineOf = (overrides: Partial<Engine> = {}): Engine => ({
  register: vi.fn(),
  registered: () => true,
  render: () => ({ svg: "" }),
  ...overrides,
});

describe("renderDiagram", () => {
  it.effect("returns markup and a measureless outcome when the renderer succeeds", () =>
    Effect.gen(function* () {
      const render = vi.fn(() => ({ svg: '<svg viewBox="0 0 10 20"></svg>' }));
      const engine = engineOf({ render });

      const outcome = yield* Effect.promise(() =>
        renderDiagram(
          { family: "flowchart", translated: "flowchart TD\n", idPrefix: "mdv-h1" },
          { importFamily: () => Promise.resolve(module), engine },
        ),
      );

      expect(outcome).toEqual(Result.succeed('<svg viewBox="0 0 10 20"></svg>'));
      expect(render).toHaveBeenCalledWith("flowchart TD\n", { idPrefix: "mdv-h1", links: false });
    }),
  );

  it.effect("classifies a thrown PeleError as rejected when its code is syntax", () =>
    Effect.gen(function* () {
      const engine = engineOf({
        render: () => {
          throw { code: "syntax", line: 4, message: "x" };
        },
      });

      const outcome = yield* Effect.promise(() =>
        renderDiagram(
          { family: "flowchart", translated: "a", idPrefix: "x" },
          { importFamily: () => Promise.resolve({ default: {} }), engine },
        ),
      );

      expect(outcome).toEqual(Result.fail({ reason: "rejected", line: 4 }));
    }),
  );

  it.effect("classifies an unsupported-diagram error as unregistered", () =>
    Effect.gen(function* () {
      const engine = engineOf({
        render: () => {
          throw { code: "unsupported-diagram" };
        },
      });

      const outcome = yield* Effect.promise(() =>
        renderDiagram(
          { family: "flowchart", translated: "a", idPrefix: "x" },
          { importFamily: () => Promise.resolve({ default: {} }), engine },
        ),
      );

      expect(outcome).toEqual(Result.fail({ reason: "unregistered" }));
    }),
  );

  it.effect("classifies a non-renderer throw as rejected with no line", () =>
    Effect.gen(function* () {
      const engine = engineOf({
        render: () => {
          throw new TypeError("boom");
        },
      });

      const outcome = yield* Effect.promise(() =>
        renderDiagram(
          { family: "flowchart", translated: "a", idPrefix: "x" },
          { importFamily: () => Promise.resolve({ default: {} }), engine },
        ),
      );

      expect(outcome).toEqual(Result.fail({ reason: "rejected" }));
      expect(jsonTextOf(outcome) ?? "").not.toContain("boom");
    }),
  );

  it.effect("returns the unregistered failure when the family never registers", () =>
    Effect.gen(function* () {
      const render = vi.fn(() => ({ svg: "" }));
      const engine = engineOf({ registered: () => false, render });

      const outcome = yield* Effect.promise(() =>
        renderDiagram(
          { family: "flowchart", translated: "a", idPrefix: "x" },
          { importFamily: () => Promise.resolve({ default: {} }), engine },
        ),
      );

      expect(outcome).toEqual(Result.fail({ reason: "unregistered" }));
      expect(render).not.toHaveBeenCalled();
    }),
  );

  it.effect("registers a family only once when two blocks share it", () =>
    Effect.gen(function* () {
      const register = vi.fn();
      const render = vi.fn(() => ({ svg: "" }));
      const engine = engineOf({ register, render });
      const shared: DiagramModule = { default: { type: "flowchart" } };
      const importFamily = (): Promise<DiagramModule> => Promise.resolve(shared);

      yield* Effect.promise(() =>
        renderDiagram(
          { family: "flowchart", translated: "a", idPrefix: "x" },
          { importFamily, engine },
        ),
      );
      yield* Effect.promise(() =>
        renderDiagram(
          { family: "flowchart", translated: "b", idPrefix: "y" },
          { importFamily, engine },
        ),
      );

      expect(register).toHaveBeenCalledTimes(1);
      expect(render).toHaveBeenCalledTimes(2);
    }),
  );
});
