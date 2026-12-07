/**
 * What the two preset axes are called and how each one is drawn. The inspector
 * renders them and the ported panel needs the same words, so the table lives
 * here rather than in either arm: one spelling, two readers.
 */
import type { ScalePreset, WidthPreset } from "./view-presets.ts";

export const WIDTH_LABELS: Record<WidthPreset, string> = {
  narrow: "Narrow",
  normal: "Normal",
  wide: "Wide",
};

export const SCALE_LABELS: Record<ScalePreset, string> = {
  small: "Small",
  normal: "Normal",
  large: "Large",
};

/** Three rules whose middle grows with the preset: a width as a picture. */
export const WIDTH_GLYPHS: Record<WidthPreset, readonly [number, number, number]> = {
  narrow: [9, 12, 9],
  normal: [13, 17, 13],
  wide: [17, 21, 17],
};

export const SCALE_GLYPHS: Record<ScalePreset, string> = {
  small: "A−",
  normal: "A",
  large: "A+",
};
