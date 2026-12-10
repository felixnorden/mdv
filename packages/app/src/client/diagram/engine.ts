// @effect-diagnostics asyncFunction:off
import type { DiagramFailure } from "@mdv/core/protocol";
import { Result } from "effect";
import { register, registered, render } from "pele/core";
import type { DiagramType } from "pele/core";

import type { DiagramModule } from "./loader.ts";

/**
 * The only module that imports the renderer's core (D1), plus the only call to
 * `render`. It is loaded with a dynamic `import()` after the first paint, so no
 * renderer byte is reachable from the entry chunk.
 */

export type EngineRenderOptions = {
  readonly idPrefix: string;
  readonly links: boolean;
};

/** The renderer's surface, narrow enough to double from a test. */
export type Engine = {
  readonly register: (module: unknown) => void;
  readonly registered: (family: string) => boolean;
  readonly render: (source: string, options: EngineRenderOptions) => { readonly svg: string };
};

/** What the renderer refused with, and the source line when it names one. */
export type RenderFailure = { readonly reason: DiagramFailure; readonly line?: number };

/** The sanitised SVG the renderer produced, or the refusal that replaced it. */
export type RenderOutcome = Result.Result<string, RenderFailure>;

export type RenderInput = {
  readonly family: string;
  readonly translated: string;
  readonly idPrefix: string;
};

export type RenderDeps = {
  readonly importFamily: (family: string) => Promise<DiagramModule>;
  readonly engine: Engine;
};

export const realEngine: Engine = {
  // The port accepts unknown families; the registry knows the loaded one.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  register: (module) => register(module as Parameters<typeof register>[number]),
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  registered: (family) => registered(family as DiagramType),
  render: (source, options) => render(source, options),
};

/** One registration per module object, so a shared family registers once. */
const registeredOnce = new WeakSet<object>();

const codeOf = (cause: unknown): string | null => {
  if (typeof cause !== "object" || cause === null) return null;
  const code = (cause as { readonly code?: unknown }).code;
  return typeof code === "string" ? code : null;
};

const lineOf = (cause: unknown): number | undefined => {
  if (typeof cause !== "object" || cause === null) return undefined;
  const line = (cause as { readonly line?: unknown }).line;
  return typeof line === "number" ? line : undefined;
};

/**
 * Only the class and the line leave the boundary. `unsupported-diagram` means
 * the family is not available in this page; anything else is a rejection, and
 * the renderer's prose never travels.
 */
export const classifyCause = (cause: unknown): RenderOutcome => {
  if (codeOf(cause) === "unsupported-diagram") return Result.fail({ reason: "unregistered" });
  const line = lineOf(cause);
  return line === undefined
    ? Result.fail({ reason: "rejected" })
    : Result.fail({ reason: "rejected", line });
};

export const renderDiagram = async (
  input: RenderInput,
  deps: RenderDeps,
): Promise<RenderOutcome> => {
  const module = await deps.importFamily(input.family);

  if (!registeredOnce.has(module)) {
    deps.engine.register(module.default);
    registeredOnce.add(module);
  }
  if (!deps.engine.registered(input.family)) return Result.fail({ reason: "unregistered" });

  try {
    const result = deps.engine.render(input.translated, {
      idPrefix: input.idPrefix,
      links: false,
    });
    return Result.succeed(result.svg);
  } catch (cause) {
    return classifyCause(cause);
  }
};
