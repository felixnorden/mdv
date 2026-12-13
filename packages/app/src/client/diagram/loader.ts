import { Effect } from "effect";

/** One family module, as a dynamic `import()` resolves it. */
export type DiagramModule = { readonly default: unknown };

/** An import rejection, as the module graph reports it. */
export const loadErrorOf = (cause: unknown): Error =>
  cause instanceof Error ? cause : new Error(String(cause));

/** Default schedule: two frames, i.e. after the first paint (D6). */
export const afterPaint = (run: () => void): void => {
  requestAnimationFrame(() => requestAnimationFrame(() => run()));
};

/**
 * One dynamic import per family. A static import here would bundle every family
 * into this module's chunk and fetch all of them for one fence.
 */
export const MODULES: Record<string, () => Promise<DiagramModule>> = {
  flowchart: () => import("pele/diagrams/flowchart"),
  sequence: () => import("pele/diagrams/sequence"),
  class: () => import("pele/diagrams/class"),
  state: () => import("pele/diagrams/state"),
  er: () => import("pele/diagrams/er"),
  gantt: () => import("pele/diagrams/gantt"),
  journey: () => import("pele/diagrams/journey"),
  pie: () => import("pele/diagrams/pie"),
  mindmap: () => import("pele/diagrams/mindmap"),
  timeline: () => import("pele/diagrams/timeline"),
  gitGraph: () => import("pele/diagrams/gitGraph"),
};

export const importFamily = (family: string): Promise<DiagramModule> => {
  const load = MODULES[family];
  return load === undefined ? Promise.reject(new Error(`no diagram module for ${family}`)) : load();
};

export type LoaderDeps = {
  readonly importFamily?: (family: string) => Promise<DiagramModule>;
  readonly schedule?: (run: () => void) => void;
};

/**
 * The loader is a cache and nothing else: one import per family, coalesced, and
 * released after the page has painted. It never decides staleness, which the
 * block does.
 *
 * The promise is the cache key and the caller's own type, so it stays a
 * promise. `Effect.callback` writes the wait without a hand-built executor, and
 * a family pays for its runtime once, when it first arrives.
 */
export const createLoader = (deps: LoaderDeps = {}) => {
  const pending = new Map<string, Promise<DiagramModule>>();

  return (family: string): Promise<DiagramModule> => {
    const known = pending.get(family);
    if (known !== undefined) return known;

    const promise = Effect.runPromise(
      Effect.callback<DiagramModule, Error>((resume) => {
        (deps.schedule ?? afterPaint)(() => {
          (deps.importFamily ?? importFamily)(family).then(
            (module) => resume(Effect.succeed(module)),
            (cause: unknown) => resume(Effect.fail(loadErrorOf(cause))),
          );
        });
      }),
    );
    pending.set(family, promise);
    return promise;
  };
};

export const load = createLoader();
