/**
 * EX-7's oracle: every address a reader would still have to fetch. A resolved
 * data URL, a fragment, or a relative link to a file beside the export is not
 * an address; an `src`, a `<link href>`, a `srcset` entry, or a CSS `url()`
 * that is not inline is.
 */
import { Array as Arr, Option, String as Str } from "effect";

const ADDRESS_ATTRIBUTE =
  /\b(?:src|srcset|poster|data|background)\s*=\s*(?:"([^"]*)"|'([^']*)')/giu;
const LINK_TAG = /<link\b[^>]*>/giu;
const LINK_HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/iu;
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]*))\s*\)/giu;
const CSS_IMPORT = /@import\s+(?:url\()?\s*(?:"([^"]*)"|'([^']*)')/giu;

const unquote = (...values: readonly (string | undefined)[]): string =>
  Option.getOrUndefined(Arr.findFirst(values, (value) => value !== undefined)) ?? "";

const isSurviving = (address: string): boolean => {
  const trimmed = Str.trim(address);
  if (trimmed === "" || Str.startsWith(trimmed, "#") || Str.startsWith(trimmed, "data:"))
    return false;
  if (Str.startsWith(Str.toLowerCase(trimmed), "about:")) return false;
  return true;
};

/**
 * `srcset` carries a comma-separated candidate list. A data URL keeps its own
 * commas, so the list is walked rather than split: an address ends at
 * whitespace or a comma, and a descriptor runs to the next comma.
 */
const candidatesOf = (value: string): readonly string[] => {
  const found: string[] = [];
  let index = 0;

  while (index < value.length) {
    while (index < value.length && (value[index] === "," || /\s/u.test(value[index] ?? ""))) {
      index += 1;
    }
    if (index >= value.length) break;

    const dataUrl = Str.startsWith(value, "data:", index);
    let end = index;
    // oxlint-disable-next-line eslint/no-unmodified-loop-condition -- the URL scheme is loop-invariant.
    while (end < value.length && !/\s/u.test(value[end] ?? "") && (dataUrl || value[end] !== ",")) {
      end += 1;
    }
    found.push(Str.slice(value, index, end));

    while (end < value.length && value[end] !== ",") end += 1;
    index = end;
  }

  return Arr.filter(found, (candidate) => candidate !== "");
};

/** Every surviving address-shaped attribute or `url()` in one document. */
export const survivingAddresses = (html: string): readonly string[] => {
  const found: string[] = [];

  for (const match of Str.matchAll(html, ADDRESS_ATTRIBUTE)) {
    for (const candidate of candidatesOf(unquote(match[1], match[2]))) {
      if (isSurviving(candidate)) found.push(candidate);
    }
  }

  for (const tag of Str.matchAll(html, LINK_TAG)) {
    const href = LINK_HREF.exec(tag[0]);
    if (href === null) continue;
    const address = unquote(href[1], href[2]);
    if (isSurviving(address)) found.push(Str.trim(address));
  }

  for (const match of Str.matchAll(html, CSS_URL)) {
    const address = unquote(match[1], match[2], match[3]);
    if (isSurviving(address)) found.push(Str.trim(address));
  }

  for (const match of Str.matchAll(html, CSS_IMPORT)) {
    const address = unquote(match[1], match[2]);
    if (isSurviving(address)) found.push(Str.trim(address));
  }

  return found;
};
