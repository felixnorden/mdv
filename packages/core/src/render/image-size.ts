import { Option, Schema, String as Str } from "effect";
import type { StateInline } from "markdown-it";

export type ImageSize = { readonly width: number | null; readonly height: number | null };

const SIZE_SPEC = /^=\s*(-?\d+)?\s*(?:x\s*(-?\d+)?)?$/u;

/** The native reading of `Str.charCodeAt`: past the end is `NaN`, not `None`. */
const charCodeAt = (source: string, index: number): number =>
  Option.getOrElse(Str.charCodeAt(source, index), () => Number.NaN);

/**
 * A pixel count the code can carry: a positive whole number the number type
 * holds exactly. The digits are unbounded, so a long spec reads as `Infinity`,
 * and a count past `MAX_SAFE_INTEGER` would be rounded — a plain `> 0` would
 * have written both into the attribute.
 */
const PixelsFromString = Schema.FiniteFromString.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
);
const pixelsOf = Schema.decodeOption(PixelsFromString);

const pixelsOrNull = (digits: string | undefined): number | null =>
  digits === undefined ? null : Option.getOrNull(pixelsOf(digits));

/** `=W`, `=WxH`, `=Wx`, `=xH`; a bare number is a width; null for anything else. */
export const parseImageSize = (spec: string): ImageSize | null => {
  const match = SIZE_SPEC.exec(Str.trim(spec));
  if (match === null) return null;

  const width = pixelsOrNull(match[1]);
  const height = pixelsOrNull(match[2]);

  return width === null && height === null ? null : { width, height };
};

/**
 * An inline image rule that reads `![label](dest [title] =spec)`. markdown-it
 * cannot parse the unquoted spec at all, so the rule runs before `image` and
 * falls through whenever the source carries no `=` spec.
 */
export const imageSizeRule = (state: StateInline, silent: boolean): boolean => {
  const max = state.posMax;
  if (charCodeAt(state.src, state.pos) !== 0x21 /* ! */) return false;
  if (charCodeAt(state.src, state.pos + 1) !== 0x5b /* [ */) return false;

  const labelStart = state.pos + 2;
  const labelEnd = state.md.helpers.parseLinkLabel(state, state.pos + 1, false);
  if (labelEnd < 0) return false;

  let pos = labelEnd + 1;
  if (pos >= max || charCodeAt(state.src, pos) !== 0x28 /* ( */) return false;
  pos += 1;

  const isSpace = state.md.utils.isSpace;
  while (pos < max && isSpace(charCodeAt(state.src, pos))) pos += 1;
  if (pos >= max) return false;

  const destination = state.md.helpers.parseLinkDestination(state.src, pos, state.posMax);
  if (!destination.ok) return false;
  const href = state.md.normalizeLink(destination.str);
  if (!state.md.validateLink(href)) return false;
  pos = destination.pos;

  let title = "";
  const afterDestination = pos;
  while (pos < max && isSpace(charCodeAt(state.src, pos))) pos += 1;
  if (pos < max && afterDestination !== pos) {
    const parsed = state.md.helpers.parseLinkTitle(state.src, pos, state.posMax);
    if (parsed.ok) {
      title = parsed.str;
      pos = parsed.pos;
    }
    while (pos < max && isSpace(charCodeAt(state.src, pos))) pos += 1;
  }

  const specStart = pos;
  while (pos < max && charCodeAt(state.src, pos) !== 0x29 /* ) */) pos += 1;
  if (pos >= max) return false;

  const spec = Str.slice(state.src, specStart, pos);
  if (!Str.startsWith(spec, "=")) return false;
  const size = parseImageSize(spec);
  pos += 1;

  if (!silent) {
    const content = Str.slice(state.src, labelStart, labelEnd);
    const children: StateInline["tokens"] = [];
    state.md.inline.parse(content, state.md, state.env, children);

    const token = state.push("image", "img", 0);
    const attrs: [string, string][] = [
      ["src", href],
      ["alt", ""],
    ];
    token.attrs = attrs;
    token.children = children;
    token.content = content;
    if (size?.width !== null && size !== null) attrs.push(["width", String(size.width)]);
    if (size?.height !== null && size !== null) attrs.push(["height", String(size.height)]);
    if (title !== "") attrs.push(["title", title]);
  }

  state.pos = pos;
  state.posMax = max;
  return true;
};
