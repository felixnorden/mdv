// @effect-diagnostics asyncFunction:off
/**
 * The port's half of the diagram feature: no view, because the server already
 * drew the region. A frame whose blocks changed asks this module to settle the
 * pending regions — after the first paint, once per family, and only when the
 * block's hash is new.
 *
 * The four rules it keeps are the React arm's, stated once in the shared
 * pipeline: `diagram/state.ts` decides pending → drawn/failed, `diagram/
 * engine.ts` registers and renders a family, `diagram/loader.ts` schedules the
 * imports, and `diagram/sanitize.ts` refuses markup that is not a drawing. The
 * only rule of its own is the cancellation React got for free: the region
 * element carries no hash, so this module remembers the hash each block's draw
 * started with and a completion compares it before it writes.
 */
import type { DiagramFailure, DiagramPayload } from "@mdv/core/protocol";
import { Array as Arr, Effect, Result } from "effect";

import type { Engine } from "./diagram/engine.ts";
import { afterPaint, load, loadErrorOf } from "./diagram/loader.ts";
import { sourceLineOf, type RegionElements } from "./diagram/paint.ts";
import {
  diagramState,
  initialState,
  type DiagramEvent,
  type DiagramState,
} from "./diagram/state.ts";
import type { PreviewState } from "./store.ts";
import { diagramRegion, installDiagram, resetDiagramRegion } from "./infrastructure.ts";

/** One region to settle: the block, its generation and the payload it draws. */
export type DiagramRegion = {
  readonly id: string;
  readonly hash: string;
  readonly diagram: DiagramPayload;
};

/**
 * Every covered region, in paint order. The fold already holds the document, so
 * the list is read from it and never from the DOM: a region element carries the
 * family and the reservation, not the translated source or its line map.
 */
export const diagramRegions = (document: PreviewState): readonly DiagramRegion[] => {
  const regions: DiagramRegion[] = [];
  for (const id of document.order) {
    const block = document.blocks.get(id);
    const diagram = block?.diagram;
    if (block === undefined || diagram === undefined) continue;
    if (diagram.coverage !== "covered") continue;
    regions.push({ id: block.id, hash: block.hash, diagram });
  }
  return regions;
};

/** The two lazy modules the draw needs; both are reachable only after the paint. */
type Modules = {
  readonly renderDiagram: typeof import("./diagram/engine.ts").renderDiagram;
  readonly realEngine: Engine;
  readonly sanitizeSvg: typeof import("./diagram/sanitize.ts").sanitizeSvg;
};

export type DiagramWatchDeps = {
  /** The paint barrier plus the two imports, as the React arm schedules them. */
  readonly load: () => Promise<Modules>;
  readonly regionOf: (blockId: string) => RegionElements | null;
  readonly reset: (elements: RegionElements) => void;
  readonly install: (elements: RegionElements, state: DiagramState, markup?: string) => void;
};

export type DiagramWatch = {
  /** Settle the regions the page has not drawn at this hash. */
  readonly settle: (regions: readonly DiagramRegion[]) => Promise<void>;
};

/** A settled failure, from the same rule module the React arm uses. */
const failedState = (
  generation: string,
  failure: DiagramFailure,
  line: number | undefined,
): DiagramState =>
  diagramState(initialState(generation), {
    _tag: "unavailable",
    generation,
    failure,
    ...(line === undefined ? {} : { line }),
  });

/**
 * One block's draw: the region is reset the moment the command runs, the family
 * loads through the shared cache, and the result is written only while the
 * block still reads the hash this draw started with. The map is the watch's;
 * this draw only compares against it and forgets a block that left the page.
 */
const draw = async (
  input: DiagramRegion,
  deps: DiagramWatchDeps,
  started: Map<string, string>,
): Promise<void> => {
  // The React arm clears in its effect, before any import: the command runs
  // after the root's flush and before the block list's, so this is the same
  // moment for the node the frame is about to replace.
  const before = deps.regionOf(input.id);
  if (before !== null) deps.reset(before);

  let modules: Modules | null = null;
  try {
    modules = await deps.load();
  } catch {
    // A missing chunk is this page's `unregistered`: the same sentence the
    // renderer's own refusal prints, so no second copy exists.
    modules = null;
  }

  const elements = deps.regionOf(input.id);
  if (elements === null) {
    // The block left the document while the family loaded: forget its hash, so a
    // block that comes back at the same hash draws again, as a fresh mount does
    // in the React arm, rather than keeping a pending region forever.
    started.delete(input.id);
    return;
  }
  // The renderer may have replaced the block while the family loaded, so the
  // fresh body is cleared again when the node moved.
  if (before === null || elements.region !== before.region) deps.reset(elements);

  const write = (state: DiagramState, markup?: string): void => {
    // A patch that changed the hash while the family was loading discards this
    // result, which is what React's `cancelled` flag does.
    if (started.get(input.id) !== input.hash) return;
    deps.install(elements, state, markup);
  };

  if (modules === null) {
    write(failedState(input.hash, "unregistered", undefined));
    return;
  }

  let state = initialState(input.hash);
  const settle = (event: DiagramEvent): DiagramState => {
    state = diagramState(state, event);
    return state;
  };

  try {
    const outcome = await modules.renderDiagram(
      {
        family: input.diagram.family,
        translated: input.diagram.translated,
        idPrefix: `mdv-${input.hash}`,
      },
      { importFamily: load, engine: modules.realEngine },
    );

    if (Result.isFailure(outcome)) {
      const refusal = outcome.failure;
      const line =
        refusal.line === undefined ? undefined : sourceLineOf(input.diagram.lines, refusal.line);
      write(
        settle({
          _tag: "unavailable",
          generation: input.hash,
          failure: refusal.reason,
          ...(line === undefined ? {} : { line }),
        }),
      );
      return;
    }

    const markup = modules.sanitizeSvg(outcome.success);
    if (markup === null) {
      write(settle({ _tag: "unavailable", generation: input.hash, failure: "rejected" }));
      return;
    }

    write(settle({ _tag: "resolved", generation: input.hash, outcome }), markup);
  } catch {
    write(settle({ _tag: "unavailable", generation: input.hash, failure: "unregistered" }));
  }
};

/**
 * The watch keeps the one fact a DOM region cannot: the hash each block was
 * last drawn at. A frame that names an already-drawn hash costs no import and
 * replaces no node, so a theme toggle or an unrelated patch keeps the drawing.
 */
export const createWatch = (deps: DiagramWatchDeps): DiagramWatch => {
  const started = new Map<string, string>();

  return {
    settle: async (regions) => {
      const waiting = Arr.filter(regions, (region) => started.get(region.id) !== region.hash);
      if (waiting.length === 0) return;
      for (const region of waiting) started.set(region.id, region.hash);
      await Promise.all(Arr.map(waiting, (region) => draw(region, deps, started)));
    },
  };
};

/**
 * The barrier both feature modules wait for, as the React arm's region waits.
 *
 * `loadModules` memoizes the pair, so this runs twice for the page's life and
 * keeps the promise its callers await. `Effect.callback` writes the wait
 * without a hand-built executor.
 */
const afterPaintImport = <Module>(loadModule: () => Promise<Module>): Promise<Module> =>
  Effect.runPromise(
    Effect.callback<Module, Error>((resume) => {
      afterPaint(() => {
        loadModule().then(
          (module) => resume(Effect.succeed(module)),
          (cause: unknown) => resume(Effect.fail(loadErrorOf(cause))),
        );
      });
    }),
  );

/** One load for the page's life: the two chunks arrive once, after a paint. */
let modules: Promise<Modules> | null = null;

const loadModules = (): Promise<Modules> => {
  modules ??= Promise.all([
    afterPaintImport(() => import("./diagram/engine.ts")),
    afterPaintImport(() => import("./diagram/sanitize.ts")),
  ]).then(([engine, sanitize]) => ({
    renderDiagram: engine.renderDiagram,
    realEngine: engine.realEngine,
    sanitizeSvg: sanitize.sanitizeSvg,
  }));
  return modules;
};

/** The page's own watch: the DOM wrappers bound where the document lives. */
export const settleDiagrams = createWatch({
  load: loadModules,
  regionOf: (blockId) => diagramRegion(document, blockId),
  reset: resetDiagramRegion,
  install: installDiagram,
}).settle;
