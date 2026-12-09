// @effect-diagnostics asyncFunction:off
import type { WireBlock } from "@mdv/core/protocol";
import { useEffect, type RefObject } from "react";

import { afterPaint, load } from "./loader.ts";
import {
  applyState,
  clearSettled,
  hideSource,
  parseSvg,
  sourceLineOf,
  type RegionElements,
} from "./paint.ts";
import { diagramState, initialState, type DiagramEvent, type DiagramState } from "./state.ts";

/**
 * The React arm's half of the feature: the effect that runs the pipeline. Every
 * write it makes is `paint.ts`'s, so the port installs the same DOM from the
 * same functions.
 */
export { applyState, sourceLineOf, type RegionElements };

/** Both lazy modules also wait for the paint barrier (D6); only the loader
 * schedules the family imports, so this one keeps the same two-frame rule. */
const afterPaintImport = <Module,>(loadModule: () => Promise<Module>): Promise<Module> =>
  new Promise<Module>((resolve, reject) => {
    afterPaint(() => {
      loadModule().then(resolve, reject);
    });
  });

/**
 * The block's single region: it owns the effect and delegates every decision to
 * `diagramState`. The lazy imports live here, so no renderer or sanitiser module
 * is reachable from the entry chunk (D1).
 */
export const DiagramRegion = ({
  block,
  container,
}: {
  readonly block: WireBlock;
  readonly container: RefObject<HTMLDivElement | null>;
}) => {
  const generation = block.hash;
  const diagram = block.diagram;

  useEffect(() => {
    const element = container.current;
    if (element === null || diagram === undefined) return undefined;

    const region = element.querySelector<HTMLElement>("[data-mdv-diagram]");
    if (region === null) return undefined;
    clearSettled(region);

    const source = region.querySelector<HTMLElement>("pre");
    if (source === null) return undefined;
    const elements: RegionElements = {
      region,
      skeleton: region.querySelector<HTMLElement>("[data-mdv-diagram-state='pending']"),
      source,
      createElement: (tagName) => document.createElement(tagName),
      parseSvg,
    };
    // Every attempt starts from the server's body: no stale drawing, error
    // line, or revealed source survives a hash change.
    hideSource(elements);

    let cancelled = false;
    let state = initialState(generation);

    const settle = (event: DiagramEvent): DiagramState => {
      state = diagramState(state, event);
      return state;
    };

    void (async () => {
      try {
        const [{ renderDiagram, realEngine }, { sanitizeSvg }] = await Promise.all([
          afterPaintImport(() => import("./engine.ts")),
          afterPaintImport(() => import("./sanitize.ts")),
        ]);
        const outcome = await renderDiagram(
          { family: diagram.family, translated: diagram.translated, idPrefix: `mdv-${generation}` },
          { importFamily: load, engine: realEngine },
        );
        if (cancelled) return;

        if (!outcome.ok) {
          const line =
            outcome.line === undefined ? undefined : sourceLineOf(diagram.lines, outcome.line);
          const next = settle({
            _tag: "unavailable",
            generation,
            failure: outcome.failure,
            ...(line === undefined ? {} : { line }),
          });
          if (next._tag === "failed") applyState(elements, next);
          return;
        }

        const markup = sanitizeSvg(outcome.svg);
        if (markup === null) {
          const next = settle({ _tag: "unavailable", generation, failure: "rejected" });
          if (next._tag === "failed") applyState(elements, next);
          return;
        }

        const next = settle({ _tag: "resolved", generation, outcome });
        if (next._tag === "drawn") applyState(elements, next, markup);
      } catch {
        if (cancelled) return;
        const next = settle({ _tag: "unavailable", generation, failure: "unregistered" });
        if (next._tag === "failed") applyState(elements, next);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [container, diagram, generation]);

  return null;
};
