/**
 * The address one measured window opens.
 *
 * One table, no query-string guessing: after the rename the bench label is the
 * page arm name, so the mapping is a guard and one call. A label outside the
 * two arms throws rather than falling back, because a wrong address would
 * measure the same page twice and call it a comparison.
 */
import { pageAddress } from "../page-arms.ts";
import type { Arm } from "./schedule.ts";

export const armAddress = (base: string, arm: Arm): string => {
  if (arm !== "react" && arm !== "effect") throw new Error(`unknown arm: ${String(arm)}`);
  return pageAddress(base, arm);
};
