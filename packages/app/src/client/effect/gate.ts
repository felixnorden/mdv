/**
 * The ported arm's dev gate. The condition is a query flag: the page is
 * reachable while the experiment runs, and every other request mounts nothing.
 * The predicate is pure and the wiring fails closed, so a wrong address cannot
 * paint a second arm.
 */
import { ARM_PARAM, ARM_VALUE } from "../../page-arms.ts";

export { ARM_PARAM, ARM_VALUE };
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

/** The design-system page's own flag; it is not the arm, so it carries no gate. */
export const SPECIMEN_PARAM = "specimen";

/** Exactly `arm=effect`; a near match is a closed gate, not a guess. */
export const portedArmRequested = (location: GateLocation): boolean =>
  new URLSearchParams(location.search).get(ARM_PARAM) === ARM_VALUE;

/**
 * The review surface is not the experiment: today's page serves `?specimen`
 * with no flag, so the ported build does too, and the gate below still holds
 * every other address shut.
 */
export const specimenRequested = (location: GateLocation): boolean =>
  new URLSearchParams(location.search).has(SPECIMEN_PARAM);

export const bootPorted = (deps: PortedBootDeps): PortedBootResult => {
  if (!portedArmRequested(deps.location)) {
    deps.notice(GATE_NOTICE);
    return "gated";
  }

  deps.mount(deps.container);
  return "mounted";
};
