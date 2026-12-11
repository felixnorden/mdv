import { Array as Arr, String as Str } from "effect";
import { fromHtml } from "hast-util-from-html";
import { sanitize } from "hast-util-sanitize";
import { toHtml } from "hast-util-to-html";
import type { Element } from "hast";

/**
 * The diagram allowlist (D3, D4). This is the only sanitiser for adopted
 * diagram markup; it never replaces the one that guards rendered Markdown.
 *
 * Allowed: SVG shapes, text, fragment references. Dropped: `<script>`,
 * `<style>`, `<foreignObject>`, `<image>`, every `on*` attribute naming, every
 * `href`/`xlink:href` that is not a fragment, and a `style` value whose `url()`
 * leaves the document.
 */

const TAG_NAMES = [
  "svg",
  "g",
  "defs",
  "title",
  "desc",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "use",
  "a",
  "marker",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "pattern",
  "symbol",
];

const ATTRIBUTES = [
  "className",
  "style",
  "id",
  "role",
  "ariaLabel",
  "ariaHidden",
  "ariaRoleDescription",
  "ariaLabelledby",
  "ariaDescribedby",
  "dataId",
  "transform",
  "fill",
  "fillOpacity",
  "fillRule",
  "stroke",
  "strokeWidth",
  "strokeOpacity",
  "strokeLineCap",
  "strokeLineJoin",
  "strokeDashArray",
  "strokeDashOffset",
  "opacity",
  "clipPath",
  "clipRule",
  "markerStart",
  "markerMid",
  "markerEnd",
  "pointerEvents",
  "shapeRendering",
  "vectorEffect",
  "filter",
  "mask",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "letterSpacing",
  "textAnchor",
  "dominantBaseline",
  "alignmentBaseline",
  "textDecoration",
  "whiteSpace",
  "xmlSpace",
  "x",
  "y",
  "dx",
  "dy",
  "width",
  "height",
  "rx",
  "ry",
  "cx",
  "cy",
  "r",
  "x1",
  "y1",
  "x2",
  "y2",
  "points",
  "d",
  "viewBox",
  "xmlns",
  "xmlnsXlink",
  "preserveAspectRatio",
  "href",
  "xlinkHref",
  "target",
  "rel",
  "offset",
  "stopColor",
  "stopOpacity",
  "gradientUnits",
  "gradientTransform",
  "patternUnits",
];

const SCHEMA = {
  tagNames: TAG_NAMES,
  attributes: { "*": ATTRIBUTES },
  strip: [
    "script",
    "style",
    "foreignObject",
    "image",
    "animate",
    "animateTransform",
    "animateMotion",
    "set",
  ],
  clobber: [],
  clobberPrefix: "",
};

const FRAGMENT_ONLY = /^#.*$/u;

/** A CSS reference that leaves the document; `url(#id)` is the allowed form.
 * CSS function names are case-insensitive, so `URL(` counts too (D4). */
const REMOTE_STYLE_URL = /url\(\s*['"]?(?!#)/iu;

const REFERENCES = ["href", "xlink:href", "xlinkHref"] as const;

/** Drop a reference that leaves the document; `#id` is the whole allowed set. */
const dropRemoteReferences = (node: unknown): void => {
  const walk = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    // The sanitizer walker visits hast nodes; only the element shape has a type.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const element = value as Element;
    if (element.type === "element") {
      for (const name of REFERENCES) {
        const reference = element.properties?.[name];
        if (reference !== undefined && !FRAGMENT_ONLY.test(String(reference))) {
          delete element.properties[name];
        }
      }
      // `style` can carry a reference the href rule never sees (D4).
      const style = element.properties?.style;
      if (typeof style === "string" && REMOTE_STYLE_URL.test(style)) {
        delete element.properties.style;
      }
    }
    for (const child of (value as { children?: readonly unknown[] }).children ?? []) walk(child);
  };
  walk(node);
};

/**
 * Parse, reject unless the single root is an `<svg>`, sanitise, and serialise.
 * `null` means "not a drawing", and the caller falls back to the server's body.
 */
export const sanitizeSvg = (markup: string): string | null => {
  const root = fromHtml(markup, { fragment: true });
  const nodes = Arr.filter(
    root.children,
    (child) => !(child.type === "text" && Str.trim(child.value) === ""),
  );
  if (nodes.length !== 1) return null;
  const only = nodes[0];
  if (only?.type !== "element" || only.tagName !== "svg") return null;

  const cleaned = sanitize(root, SCHEMA);
  dropRemoteReferences(cleaned);
  return toHtml(cleaned);
};
