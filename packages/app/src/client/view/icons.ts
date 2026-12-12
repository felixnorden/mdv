// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui/html is @stability unstable API: the port draws its own glyphs here.
/**
 * The system's glyphs for the ported arm: the same stroke frame and the same
 * shapes the system draws, expressed as view builders. `design-system.test.ts`
 * walks these files, so a glyph off the stroke grid is a test failure.
 */
import { Array as Arr } from "effect";
import type { Html } from "effect/ui/html";

/** The frame every glyph shares: one weight, one box, decorative. */
const FRAME = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.5",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true",
} as const;

/** The frame plus the one SVG attribute the builder's typed list does not spell. */
const frameOf = (extra: Readonly<Record<string, string>> | undefined): Record<string, string> => ({
  ...FRAME,
  focusable: "false",
  ...extra,
});

/** One shape inside the frame. */
type Shape =
  | { readonly tag: "path"; readonly d: string }
  | {
      readonly tag: "rect";
      readonly x: string;
      readonly y: string;
      readonly width: string;
      readonly height: string;
      readonly rx?: string;
    }
  | { readonly tag: "circle"; readonly cx: string; readonly cy: string; readonly r: string };

/** The ported `IconFrame`: the shared attributes and the caller's shapes. */
export const iconFrame = <Msg>(
  h: Html.H<Msg>,
  shapes: readonly Shape[],
  extra?: Readonly<Record<string, string>>,
) =>
  h.svg
    // The frame is a plain attribute record, as the mapper's own is: `focusable`
    // is an SVG attribute the builder's typed list does not spell, so the record
    // is named by its own type rather than widened by a cast at the call.
    .attrs(frameOf(extra))
    .children(
      ...Arr.map(shapes, (shape) =>
        shape.tag === "path"
          ? h.path.attr("d", shape.d)
          : shape.tag === "rect"
            ? h.rect.attrs({
                x: shape.x,
                y: shape.y,
                width: shape.width,
                height: shape.height,
                ...(shape.rx === undefined ? {} : { rx: shape.rx }),
              })
            : h.circle.attrs({ cx: shape.cx, cy: shape.cy, r: shape.r }),
      ),
    );

export const GLYPHS = {
  panel: [
    { tag: "rect", x: "3", y: "4", width: "18", height: "16", rx: "2" },
    { tag: "path", d: "M15 4v16" },
  ],
  sun: [
    { tag: "circle", cx: "12", cy: "12", r: "4" },
    {
      tag: "path",
      d: "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
    },
  ],
  moon: [{ tag: "path", d: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" }],
  hash: [{ tag: "path", d: "M9 3 7 21M17 3l-2 18M3 9h18M2 15h18" }],
  close: [{ tag: "path", d: "M6 6l12 12M18 6 6 18" }],
  chevron: [{ tag: "path", d: "m6 9 6 6 6-6" }],
  copy: [
    { tag: "rect", x: "9", y: "9", width: "12", height: "12", rx: "2.5" },
    { tag: "path", d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" },
  ],
  check: [{ tag: "path", d: "M20 6 9 17l-5-5" }],
  alert: [
    { tag: "circle", cx: "12", cy: "12", r: "9" },
    { tag: "path", d: "M12 8v5M12 16h.01" },
  ],
  list: [{ tag: "path", d: "M4 6h.01M4 12h.01M4 18h.01M8 6h12M8 12h12M8 18h12" }],
} as const satisfies Record<string, readonly Shape[]>;

export type GlyphName = keyof typeof GLYPHS;

/** One glyph by name, with any `data-*` the caller needs. */
export const glyph = <Msg>(
  h: Html.H<Msg>,
  name: GlyphName,
  extra?: Readonly<Record<string, string>>,
) => iconFrame(h, GLYPHS[name], extra);

/** Three rules whose middle grows with the preset: a width as a picture. */
export const widthGlyph = <Msg>(h: Html.H<Msg>, lines: readonly [number, number, number]) =>
  iconFrame(
    h,
    Arr.map(lines, (width, index) => ({
      tag: "path",
      d: `M${String((24 - width) / 2)} ${String(6 + index * 6)}h${String(width)}`,
    })),
  );
