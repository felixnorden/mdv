// @effect-diagnostics asyncFunction:off
import { Result } from "effect";
import { describe, expect, it, vi } from "vitest";

import type { DiagramModule } from "./loader.ts";
import { renderDiagram, type Engine } from "./engine.ts";

const module: DiagramModule = { default: { type: "flowchart" } };

const engineOf = (overrides: Partial<Engine> = {}): Engine => ({
  register: vi.fn(),
  registered: () => true,
  render: () => ({ svg: "" }),
  ...overrides,
});

describe("renderDiagram", () => {
  it("returns markup and a measureless outcome when the renderer succeeds", async () => {
    const render = vi.fn(() => ({ svg: '<svg viewBox="0 0 10 20"></svg>' }));
    const engine = engineOf({ render });

    const outcome = await renderDiagram(
      { family: "flowchart", translated: "flowchart TD\n", idPrefix: "mdv-h1" },
      { importFamily: async () => module, engine },
    );

    expect(outcome).toEqual(Result.succeed('<svg viewBox="0 0 10 20"></svg>'));
    expect(render).toHaveBeenCalledWith("flowchart TD\n", { idPrefix: "mdv-h1", links: false });
  });

  it("classifies a thrown PeleError as rejected when its code is syntax", async () => {
    const engine = engineOf({
      render: () => {
        throw { code: "syntax", line: 4, message: "x" };
      },
    });

    const outcome = await renderDiagram(
      { family: "flowchart", translated: "a", idPrefix: "x" },
      { importFamily: async () => ({ default: {} }), engine },
    );

    expect(outcome).toEqual(Result.fail({ reason: "rejected", line: 4 }));
  });

  it("classifies an unsupported-diagram error as unregistered", async () => {
    const engine = engineOf({
      render: () => {
        throw { code: "unsupported-diagram" };
      },
    });

    const outcome = await renderDiagram(
      { family: "flowchart", translated: "a", idPrefix: "x" },
      { importFamily: async () => ({ default: {} }), engine },
    );

    expect(outcome).toEqual(Result.fail({ reason: "unregistered" }));
  });

  it("classifies a non-renderer throw as rejected with no line", async () => {
    const engine = engineOf({
      render: () => {
        throw new TypeError("boom");
      },
    });

    const outcome = await renderDiagram(
      { family: "flowchart", translated: "a", idPrefix: "x" },
      { importFamily: async () => ({ default: {} }), engine },
    );

    expect(outcome).toEqual(Result.fail({ reason: "rejected" }));
    expect(JSON.stringify(outcome)).not.toContain("boom");
  });

  it("returns the unregistered failure when the family never registers", async () => {
    const render = vi.fn(() => ({ svg: "" }));
    const engine = engineOf({ registered: () => false, render });

    const outcome = await renderDiagram(
      { family: "flowchart", translated: "a", idPrefix: "x" },
      { importFamily: async () => ({ default: {} }), engine },
    );

    expect(outcome).toEqual(Result.fail({ reason: "unregistered" }));
    expect(render).not.toHaveBeenCalled();
  });

  it("registers a family only once when two blocks share it", async () => {
    const register = vi.fn();
    const render = vi.fn(() => ({ svg: "" }));
    const engine = engineOf({ register, render });
    const shared: DiagramModule = { default: { type: "flowchart" } };
    const importFamily = async (): Promise<DiagramModule> => shared;

    await renderDiagram(
      { family: "flowchart", translated: "a", idPrefix: "x" },
      { importFamily, engine },
    );
    await renderDiagram(
      { family: "flowchart", translated: "b", idPrefix: "y" },
      { importFamily, engine },
    );

    expect(register).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(2);
  });
});
