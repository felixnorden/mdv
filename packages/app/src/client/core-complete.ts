/**
 * The precondition every conditional slice reads: the core is complete, and
 * which surfaces have landed on top of it. The facts come from the mounted
 * page, so a missing shell or reading surface reports `complete: false` rather
 * than a list a caller handed in.
 */
export const PORTED_SURFACES = ["block-list", "outline-rail", "chrome", "export-sheet"] as const;

export type PortedSurface = (typeof PORTED_SURFACES)[number];

/** What the page actually paints, as a browser can read it. */
export type CoreFacts = {
  /** The shell element is mounted. */
  readonly shell: boolean;
  /** The reading surface exists inside it. */
  readonly surface: boolean;
  /** Count of `[data-block-id]` inside the reading surface. */
  readonly blocks: number;
  /** A rail region is mounted. */
  readonly rail: boolean;
  /** The inspector region is mounted. */
  readonly chrome: boolean;
  /** The export sheet is mounted. */
  readonly exportSheet: boolean;
};

export type CoreState = {
  /** False when the shell or the reading surface is missing: there is no core. */
  readonly complete: boolean;
  readonly surfaces: readonly PortedSurface[];
};

/** The surfaces the facts show, in the register's order. */
export const surfacesLanded = (facts: CoreFacts): readonly PortedSurface[] => [
  ...(facts.blocks > 0 ? (["block-list"] as const) : []),
  ...(facts.rail ? (["outline-rail"] as const) : []),
  ...(facts.chrome ? (["chrome"] as const) : []),
  ...(facts.exportSheet ? (["export-sheet"] as const) : []),
];

/** A surface on a page with no shell or no reading surface is no core at all. */
export const coreComplete = (facts: CoreFacts): CoreState => {
  if (!facts.shell || !facts.surface) return { complete: false, surfaces: [] };
  return { complete: true, surfaces: surfacesLanded(facts) };
};

/** The register row that selects a surface; `null` while the core is all there is. */
export const selectedSurface = (facts: CoreFacts): PortedSurface | null =>
  coreComplete(facts).surfaces[0] ?? null;
