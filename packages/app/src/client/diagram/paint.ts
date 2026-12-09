import { sentenceFor } from "@mdv/core/protocol";

import type { DiagramState } from "./state.ts";

/**
 * The feature's only DOM writes, without React: the port owns the effect and
 * this module owns what a settled state paints, so both arms install the same
 * drawing, the same revealed source and the same error line.
 */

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
export const clearSettled = (region: HTMLElement): void => {
  for (const node of region.querySelectorAll(DRAWN)) node.remove();
  for (const node of region.querySelectorAll(ERROR)) node.remove();
};

/** The source is hidden in every state but a failure, and copy still reads it. */
export const hideSource = (elements: RegionElements): void => {
  elements.source.hidden = true;
};

export const parseSvg = (markup: string): Element => {
  const parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
  return document.importNode(parsed.documentElement, true);
};
