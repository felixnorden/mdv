/**
 * One sentence table, two surfaces.
 *
 * The parse-time fallback (`render/diagram-body.ts`) and the runtime failure
 * (`client/diagram/region.tsx`) print the same sentences and build the same
 * documented shape: the block's source in a code-styled shell, then exactly one
 * `p[data-mdv-diagram-error]` whose whole text is one sentence. No module here
 * imports anything, so the protocol module can re-export it without dragging a
 * renderer into the page.
 */
export const DIAGRAM_FAILURES = {
  uncovered: "This diagram syntax has no renderer here; showing its source",
  undrawn: "This diagram family is supported but not drawn here; showing its source",
  untranslatable: "This diagram uses a construct the translator cannot express; showing its source",
  rejected: "The diagram renderer rejected this source; showing it instead",
  unregistered: "This diagram family is not available in this page; showing its source",
} as const;

export type DiagramFailure = keyof typeof DIAGRAM_FAILURES;

export const sentenceFor = (failure: DiagramFailure, line?: number): string =>
  line === undefined ? DIAGRAM_FAILURES[failure] : `${DIAGRAM_FAILURES[failure]} (line ${line}).`;
