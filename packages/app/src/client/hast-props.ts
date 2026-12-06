/**
 * The React-free half of the HAST mapper: which properties a sanitised tree may
 * paint, how a reference becomes a page route, and the heading demotion. Both
 * arms read this module — React through `toReactProperties`, the port through
 * `domAttributes` — so a fidelity gap is one table, not two.
 *
 * Nothing here imports React or the framework's view layer.
 */
import { isRecord } from "./hast-tree.ts";

/** Properties the page maps. Everything else, including `on*`, is dropped. */
export const ALLOWED_PROPERTIES = new Set([
  "id",
  "href",
  "src",
  "alt",
  "title",
  "width",
  "height",
  "type",
  "checked",
  "disabled",
  "htmlFor",
  "start",
  "colSpan",
  "rowSpan",
  "align",
  "open",
  "tabIndex",
  "hidden",
  "role",
  "xmlns",
  "viewBox",
  "preserveAspectRatio",
  "d",
  "target",
  "rel",
]);

export const BOOLEAN_PROPERTIES = new Set(["checked", "disabled", "hidden"]);

/** dataFootnotes → data-footnotes, ariaHidden → aria-hidden, ariaLabel → aria-label. */
export const toHyphenated = (key: string): string =>
  key.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);

export const parseStyle = (value: string): Record<string, string> => {
  const style: Record<string, string> = {};
  for (const declaration of value.split(";")) {
    const separator = declaration.indexOf(":");
    if (separator === -1) continue;
    const name = declaration.slice(0, separator).trim();
    const raw = declaration.slice(separator + 1).trim();
    if (name === "" || raw === "") continue;
    const property = name.startsWith("--")
      ? name
      : name.replace(/-([a-z])/gu, (_, letter: string) => letter.toUpperCase());
    style[property] = raw;
  }
  return style;
};

/** HAST properties to React props: style strings become objects, class arrays join. */
export const toReactProperties = (
  properties: Record<string, unknown> = {},
): Record<string, unknown> => {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(properties)) {
    if (key.startsWith("on")) continue;

    // The sanitizer emits camelCase for both families, so both are rewritten.
    if (/^(?:aria|data)[A-Z]/u.test(key)) {
      result[toHyphenated(key)] = value;
      continue;
    }

    if (key === "class" || key === "className") {
      const joined = Array.isArray(value) ? value.join(" ") : value;
      if (typeof joined === "string" && joined !== "") result.className = joined;
      continue;
    }

    if (key === "style") {
      if (typeof value === "string") result.style = parseStyle(value);
      else if (isRecord(value)) result.style = value;
      continue;
    }

    if (key.startsWith("data-") || key.startsWith("aria-")) {
      result[key] = value;
      continue;
    }

    // Core emits the HTML spelling; React wants the DOM property name. A fence
    // arrives as `tabindex="0"`, and dropping it would take the scroll box out
    // of the tab order. Only the two authored values pass: a document's raw HTML
    // may not reorder the page's tab walk.
    if (key === "tabindex") {
      if (value === "0" || value === "-1" || value === 0 || value === -1) {
        result.tabIndex = value;
      }
      continue;
    }

    if (key === "htmlFor") {
      result.htmlFor = value;
      continue;
    }

    if (!ALLOWED_PROPERTIES.has(key)) continue;

    if (BOOLEAN_PROPERTIES.has(key)) {
      if (value !== undefined) result[key] = Boolean(value);
      continue;
    }

    result[key] = value;
  }

  return result;
};

/** React stringifies every attribute value; the three primitives are the set a tree carries. */
const attributeText = (value: unknown): string =>
  typeof value === "string"
    ? value
    : typeof value === "number" || typeof value === "boolean"
      ? `${String(value)}`
      : "";

/**
 * The same projection, read back as DOM attribute names. It goes through
 * `toReactProperties` rather than repeating its branches, so the allow-list and
 * every shaping rule are stated once: a fidelity gap is a data diff, not a
 * second table that drifts.
 */
export const domAttributes = (
  properties: Record<string, unknown> = {},
): Record<string, string | undefined> => {
  const result: Record<string, string | undefined> = {};

  for (const [key, value] of Object.entries(toReactProperties(properties))) {
    if (value === undefined || value === null) continue;

    // A React prop name back to the attribute the DOM carries.
    if (key === "className") {
      // `toReactProperties` already dropped an empty class: no second guard.
      result.class = attributeText(value);
      continue;
    }
    if (key === "tabIndex") {
      result.tabindex = attributeText(value);
      continue;
    }
    if (key === "htmlFor") {
      result.for = attributeText(value);
      continue;
    }
    if (key === "style") {
      const declarations = isRecord(value)
        ? Object.entries(value)
            .map(
              ([name, raw]) =>
                `${name.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)}:${attributeText(raw)}`,
            )
            .join(";")
        : "";
      if (declarations !== "") result.style = declarations;
      continue;
    }
    // Presence attributes: `true` is the empty string, `false` removes it.
    if (BOOLEAN_PROPERTIES.has(key)) {
      if (value === true) result[key] = "";
      continue;
    }
    // Everything else is the attribute's text, exactly as React writes it:
    // `aria-hidden="true"`, `width="100"`, `data-x="true"`.
    result[key] = attributeText(value);
  }

  return result;
};

export const VOID_ELEMENTS = new Set(["img", "br", "hr", "input", "source", "meta", "link"]);

const PASS_THROUGH_SCHEMES = ["http:", "https:", "mailto:"];

/** SS-6 is about the two schemes the requirement names; `//host` stays as it is. */
const EXTERNAL_SCHEMES = ["http:", "https:"];

const isExternalReference = (href: string): boolean =>
  EXTERNAL_SCHEMES.some((scheme) => href.toLowerCase().startsWith(scheme));

/** SS-7 names `doc.md`; AS-4's non-Markdown cases stay out. */
export const MARKDOWN_EXTENSIONS = [".md", ".markdown"] as const;

export const isMarkdownRoute = (route: string): boolean => {
  const path = route.split("#")[0].split("?")[0].toLowerCase();
  return MARKDOWN_EXTENSIONS.some((extension) => path.endsWith(extension));
};

/** Core owns the reference shape; the page owns the route that serves it. */
const IMAGE_ROOT_PREFIX = "/image-root/";

/**
 * The page's one reference rule, for `img src` and `a href`. A relative
 * reference that normalizes inside the source directory is rewritten onto the
 * local route; an escaping, absolute, or drive-path reference is dropped.
 */
export const mapReference = (attribute: "src" | "href", value: string): string | null => {
  if (value.startsWith("#")) return value;
  if (value.startsWith("//")) return value;
  if (PASS_THROUGH_SCHEMES.some((scheme) => value.toLowerCase().startsWith(scheme))) {
    return value;
  }
  if (attribute === "src" && /^data:image\//iu.test(value)) return value;
  if (value.startsWith(IMAGE_ROOT_PREFIX)) return mapRootReference(value);
  // Any other scheme (`javascript:`, `data:text/html`, `vbscript:`) never
  // becomes a route.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(value)) return null;

  const hashIndex = value.indexOf("#");
  const beforeHash = hashIndex === -1 ? value : value.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : value.slice(hashIndex);
  const queryIndex = beforeHash.indexOf("?");
  const rawPath = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex);
  const query = queryIndex === -1 ? "" : beforeHash.slice(queryIndex);

  if (rawPath === "") return null;
  if (rawPath.startsWith("/")) return null;
  if (/^[a-zA-Z]:[\\/]/u.test(rawPath)) return null;

  const normalized: string[] = [];
  for (const segment of rawPath.replaceAll("\\", "/").split("/")) {
    if (segment === "" || segment === ".") continue;

    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }

    if (decoded.includes("/") || decoded.includes("\\")) return null;
    if (decoded === ".") continue;
    if (decoded === "..") {
      if (normalized.length === 0) return null;
      normalized.pop();
      continue;
    }
    normalized.push(decoded);
  }

  if (normalized.length === 0) return null;
  return `/local/${normalized.join("/")}${query}${fragment}`;
};

/** The same segment rules as a relative source, applied inside the image root. */
const mapRootReference = (value: string): string | null => {
  const hashIndex = value.indexOf("#");
  const beforeHash = hashIndex === -1 ? value : value.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : value.slice(hashIndex);
  const queryIndex = beforeHash.indexOf("?");
  const rawPath = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex);
  const query = queryIndex === -1 ? "" : beforeHash.slice(queryIndex);
  if (rawPath.includes("\\") || /%(?:2f|5c)/iu.test(rawPath)) return null;

  const segments: string[] = [];
  for (const segment of rawPath.slice(IMAGE_ROOT_PREFIX.length).split("/")) {
    if (segment === "" || segment === ".") continue;

    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }

    if (decoded.includes("/") || decoded.includes("\\")) return null;
    if (decoded === ".") continue;
    if (decoded === "..") return null;
    segments.push(decoded);
  }

  if (segments.length === 0) return null;
  return `${IMAGE_ROOT_PREFIX}${segments.join("/")}${query}${fragment}`;
};

export const withMappedReferences = (
  tagName: string,
  properties: Record<string, unknown>,
): Record<string, unknown> => {
  if (tagName !== "img" && tagName !== "a") return properties;

  const next = { ...properties };
  if (tagName === "img" && typeof next.src === "string") {
    const mapped = mapReference("src", next.src);
    if (mapped === null) delete next.src;
    else next.src = mapped;
  }
  if (tagName === "a" && typeof next.href === "string") {
    const mapped = mapReference("href", next.href);
    if (mapped === null) delete next.href;
    else {
      next.href = mapped;
      if (isExternalReference(mapped)) {
        next.target = "_blank";
        next.rel = "noopener noreferrer";
      } else if (mapped.startsWith("/local/") && isMarkdownRoute(mapped)) {
        next["data-mdv-link"] = "markdown";
      }
    }
  }
  return next;
};

/**
 * The toolbar owns the page's h1. A document h1 becomes a section head, so the
 * page never carries two level-one headings and the reading scale starts where
 * the toolbar ends.
 */
export const renderedTag = (tagName: string): string => (tagName === "h1" ? "h2" : tagName);
