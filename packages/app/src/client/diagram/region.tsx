// @effect-diagnostics asyncFunction:off
import { sentenceFor, type WireBlock } from "@mdv/core/protocol";
import { useEffect, type RefObject } from "react";

import { afterPaint, load } from "./loader.ts";
import { diagramState, initialState, type DiagramEvent, type DiagramState } from "./state.ts";

/** The server's body, plus the two constructors a region needs. */
export type RegionElements = {
  readonly region: HTMLElement;
  readonly skeleton: HTMLElement | null;
  readonly source: HTMLElement;
  readonly createElement: (tagName: string) => HTMLElement;
  readonly parseSvg: (markup: string) => Element;
};

const ERROR = "[data-mdv-diagram-error]";
const DRAWN = "[data-mdv-diagram-rendered]";

/** Both lazy modules also wait for the paint barrier (D6); only the loader
 * schedules the family imports, so this one keeps the same two-frame rule. */
const afterPaintImport = <Module,>(loadModule: () => Promise<Module>): Promise<Module> =>
  new Promise<Module>((resolve, reject) => {
    afterPaint(() => {
      loadModule().then(resolve, reject);
    });
  });

/**
 * A renderer line counts translated lines: translation adds a header line and
 * drops blanks. The payload's map returns the fence line the author wrote.
 */
export const sourceLineOf = (lines: readonly number[] | undefined, translated: number): number =>
  lines?.[translated - 1] ?? translated;

/**
 * Apply one settled state to the server's body. This is the only place the
 * feature writes DOM, and the hidden source `<pre>` is never removed, so copy
 * reads it in every state (D19).
 */
export const applyState = (
  elements: RegionElements,
  state: DiagramState,
  markup?: string,
): void => {
  const { region, skeleton, source } = elements;

  if (state._tag === "drawn" && markup !== undefined) {
    const node = elements.parseSvg(markup);
    node.setAttribute("data-mdv-diagram-rendered", "true");
    if (skeleton === null) region.append(node);
    else skeleton.replaceWith(node);
    // A failed attempt revealed the source; the drawing replaces it (D15).
    source.hidden = true;
    region.dataset.mdvDiagramState = "drawn";
    return;
  }

  if (state._tag === "failed") {
    skeleton?.remove();
    source.hidden = false;
    const line = elements.createElement("p");
    line.setAttribute("data-mdv-diagram-error", "true");
    // The line appears after the load, so it must announce itself.
    line.setAttribute("role", "status");
    line.textContent = sentenceFor(state.failure, state.line);
    region.append(line);
    region.dataset.mdvDiagramState = "failed";
  }
};

/** A retried attempt starts from the server's body, never from a stale drawing. */
const clearSettled = (region: HTMLElement): void => {
  for (const node of region.querySelectorAll(DRAWN)) node.remove();
  for (const node of region.querySelectorAll(ERROR)) node.remove();
};

const parseSvg = (markup: string): Element => {
  const parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
  return document.importNode(parsed.documentElement, true);
};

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
    // Every attempt starts from the server's body: no stale drawing, error
    // line, or revealed source survives a hash change.
    source.hidden = true;
    const elements: RegionElements = {
      region,
      skeleton: region.querySelector<HTMLElement>("[data-mdv-diagram-state='pending']"),
      source,
      createElement: (tagName) => document.createElement(tagName),
      parseSvg,
    };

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
