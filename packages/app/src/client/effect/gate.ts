/**
 * The ported arm's dev gate. The condition is a query flag: the page is
 * reachable while the experiment runs, and every other request mounts nothing.
 * The predicate is pure and the wiring fails closed, so a wrong address cannot
 * paint a second arm.
 */
export const ARM_PARAM = "arm";
export const ARM_VALUE = "effect";
export const GATE_NOTICE = `arm=effect is a development gate: append ?${ARM_PARAM}=${ARM_VALUE}`;

export type GateLocation = {
  readonly search: string;
};

export type PortedBootDeps = {
  readonly location: GateLocation;
  readonly container: HTMLElement;
  readonly mount: (container: HTMLElement) => void;
  readonly notice: (text: string) => void;
};

export type PortedBootResult = "gated" | "mounted";

/** Exactly `arm=effect`; a near match is a closed gate, not a guess. */
export const portedArmRequested = (location: GateLocation): boolean =>
  new URLSearchParams(location.search).get(ARM_PARAM) === ARM_VALUE;

/**
 * The region an open gate mounts. The ported subtree renders into it, so this
 * slice proves the gate and claims nothing about paint.
 */
export const mountEmptyRegion = (container: HTMLElement): void => {
  const region = container.ownerDocument.createElement("main");
  region.dataset["effectRoot"] = "";
  container.append(region);
};

export const bootPorted = (deps: PortedBootDeps): PortedBootResult => {
  if (!portedArmRequested(deps.location)) {
    deps.notice(GATE_NOTICE);
    return "gated";
  }

  deps.mount(deps.container);
  return "mounted";
};
