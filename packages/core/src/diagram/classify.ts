import { Array as Arr, Option, Order, String as Str } from "effect";

import {
  BODY_MARKERS,
  LANGUAGES,
  LEADING_LINES,
  LEADING_PREFIXES,
  PLAIN_LANGUAGES,
  type Coverage,
  type Family,
  type LeadingLineRow,
} from "./families.ts";

export type Classification = {
  readonly family: string;
  readonly coverage: Coverage;
  /** The declared language, or the matched leading-line marker. */
  readonly syntax: string;
};

export type FenceInput = {
  readonly info: string;
  readonly content: string;
  readonly marker?: "open" | null;
};

/** The first word of the info string, which is the only part the fence names. */
const languageOf = (info: string): string => Str.split(Str.trim(info), /\s+/u)[0] ?? "";

/** The first non-empty body line, trimmed; the only body inspection allowed. */
export const leadingLineOf = (content: string): string => {
  for (const line of Str.split(content, "\n")) {
    const trimmed = Str.trim(line);
    if (trimmed !== "") return trimmed;
  }
  return "";
};

/** A marker matches at the start of the line and ends at a non-word character. */
const startsWithMarker = (line: string, marker: string): boolean => {
  if (!Str.startsWith(line, marker)) return false;
  const next = Option.getOrElse(Str.charAt(line, marker.length), () => "");
  return next === "" || !/[\w-]/u.test(next);
};

/** Longest marker first, so `flowchart-elk` never degrades to `flowchart`. */
const LEADING_BY_LENGTH = Arr.sort(
  LEADING_LINES,
  Order.mapInput(Order.Number, (row: LeadingLineRow) => -row.marker.length),
);

const familyOfLeadingLine = (line: string): Family | null => {
  for (const row of LEADING_BY_LENGTH) {
    if (startsWithMarker(line, row.marker)) return row.family;
  }
  for (const row of LEADING_PREFIXES) {
    if (
      Str.startsWith(line, row.prefix) &&
      /^[A-Za-z]/u.test(Option.getOrElse(Str.charAt(line, row.prefix.length), () => ""))
    ) {
      return row.family;
    }
  }
  return null;
};

/** The marker that named the family, so the wire records what the author wrote. */
const familyMarker = (content: string): string => {
  const line = leadingLineOf(content);
  return Str.split(line, /[\s;]/u)[0] ?? line;
};

const markerOfBody = (content: string, marker: FenceInput["marker"]): Classification | null => {
  if (marker !== "open") return null;
  const line = leadingLineOf(content);
  for (const row of BODY_MARKERS) {
    if (line === row.open || startsWithMarker(line, row.open)) {
      return { family: row.family.name, coverage: row.family.coverage, syntax: row.open };
    }
  }
  return null;
};

/**
 * One fence into one classified candidate, or `null` when the fence is an
 * ordinary code block. A language row wins first, so a fence that declared
 * itself is never given a second opinion; a declared diagram language with no
 * family is `uncovered` rather than `null` (C1).
 */
export const classifyFence = (input: FenceInput): Classification | null => {
  const language = languageOf(input.info);
  const declared = language === "" ? undefined : LANGUAGES.get(language);

  if (declared !== undefined) {
    if (declared.resolve === "leading-line") {
      const family = familyOfLeadingLine(leadingLineOf(input.content));
      return family === null
        ? { family: language, coverage: "uncovered", syntax: language }
        : { family: family.name, coverage: family.coverage, syntax: language };
    }
    if (declared.family !== undefined) {
      return {
        family: declared.family.name,
        coverage: declared.family.coverage,
        syntax: language,
      };
    }
  }

  if (language !== "" && !PLAIN_LANGUAGES.has(language)) return null;

  const family = familyOfLeadingLine(leadingLineOf(input.content));
  if (family !== null) {
    return { family: family.name, coverage: family.coverage, syntax: familyMarker(input.content) };
  }
  return markerOfBody(input.content, input.marker);
};
