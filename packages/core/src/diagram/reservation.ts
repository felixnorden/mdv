import { Number as Num } from "effect";

/**
 * The parse-time floor under a drawing. One formula for every family (D13): it
 * is a floor, not a size, and nothing measures it.
 */
const FLOOR = { base: 140, perLine: 26, min: 180, max: 560 } as const;

export const reservationPx = (_family: string, lines: number): number =>
  Num.clamp({ minimum: FLOOR.min, maximum: FLOOR.max })(FLOOR.base + FLOOR.perLine * lines);
