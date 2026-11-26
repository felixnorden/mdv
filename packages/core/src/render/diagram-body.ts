import { Effect } from "effect";
import type { Element, ElementContent, Text } from "hast";

import type { Classification } from "../diagram/classify.ts";
import { sentenceFor, type DiagramFailure } from "../diagram/failures.ts";
import type { HighlightError, HighlightRequest } from "./highlight.ts";

/**
 * One place builds a diagram body, so the covered reservation and the fallback
 * share the source shell and one golden pins the shape. Core builds HAST as
 * object literals with camelCase data properties; `hast-util-to-html` serialises
 * them hyphenated.
 */

/** The one method a body needs; the renderer passes its captured service. */
export type SourceHighlighter = {
  readonly highlight: (request: HighlightRequest) => Effect.Effect<Element, HighlightError>;
};

const textNode = (value: string): Text => ({ type: "text", value });

const element = (
  tagName: string,
  properties: Element["properties"],
  children: ElementContent[] = [],
): Element => ({ type: "element", tagName, properties, children });

/** The highlighter's own `<pre>`: same shell, background and tabindex as code. */
const sourceShell = (
  highlighting: SourceHighlighter,
  source: string,
): Effect.Effect<Element, HighlightError> => highlighting.highlight({ code: source, lang: null });

export type ReservationInput = {
  readonly classification: Classification;
  readonly floor: number;
  readonly source: string;
};

/**
 * Covered: a floor, a silent pending node, and the source kept for copy and for
 * a runtime failure. The source appears twice on the wire (payload and hidden
 * `<pre>`) because both readers read the DOM (D19).
 */
export const reservationBody = (
  highlighting: SourceHighlighter,
  input: ReservationInput,
): Effect.Effect<ElementContent[], HighlightError> =>
  Effect.gen(function* () {
    const source = yield* sourceShell(highlighting, input.source);

    return [
      element(
        "div",
        {
          dataMdvDiagram: input.classification.family,
          dataMdvDiagramSyntax: input.classification.syntax,
          dataMdvDiagramCoverage: input.classification.coverage,
          dataMdvReservation: String(input.floor),
          style: `min-height:${input.floor}px`,
        },
        [
          element("div", { dataMdvDiagramState: "pending" }),
          { ...source, properties: { ...source.properties, hidden: true } },
        ],
      ),
    ];
  });

export type FallbackInput = {
  readonly classification: Classification;
  readonly source: string;
  readonly failure: DiagramFailure;
  readonly line?: number;
};

/** Uncovered, undrawn, or untranslatable: the source, then exactly one sentence. */
export const fallbackBody = (
  highlighting: SourceHighlighter,
  input: FallbackInput,
): Effect.Effect<ElementContent[], HighlightError> =>
  Effect.gen(function* () {
    const source = yield* sourceShell(highlighting, input.source);

    return [
      element(
        "div",
        {
          dataMdvDiagramFallback: input.failure,
          dataMdvDiagram: input.classification.family,
          dataMdvDiagramSyntax: input.classification.syntax,
          dataMdvDiagramCoverage: input.classification.coverage,
        },
        [
          source,
          element("p", { dataMdvDiagramError: "true" }, [
            textNode(sentenceFor(input.failure, input.line)),
          ]),
        ],
      ),
    ];
  });
