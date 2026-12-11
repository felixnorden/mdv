import { DateTime, Option, pipe, String as Str } from "effect";

import type { InstantStyle } from "./adapters.ts";

/** Wall-clock time has exactly one owner inside the render: this formatter. */
export const formatInstant = (input: {
  /** Seconds, read from the token. */
  readonly instant: number;
  readonly style: InstantStyle;
  /** The batch's one clock reading, in milliseconds. */
  readonly nowMillis: number;
}): string => {
  const at = DateTime.make(input.instant * 1000);
  if (Option.isNone(at)) {
    throw new RangeError(
      `a mention's instant must be a finite number, got ${String(input.instant)}`,
    );
  }
  if (input.style === "R") return relative(input.instant * 1000, input.nowMillis);

  return absolute(at.value, input.style);
};

/** `en-US` in UTC, so the phrase depends on the instant and the style only. */
const absolute = (at: DateTime.DateTime, style: Exclude<InstantStyle, "R">): string => {
  const format = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...PARTS[style] });
  // Some ICU builds separate the day period with a narrow no-break space; the
  // phrase is pinned with a plain space.
  return pipe(DateTime.formatIntl(at, format), Str.replaceAll(/[\u00a0\u202f]/gu, " "));
};

type Parts = Intl.DateTimeFormatOptions;

const TIME = { hour: "numeric", minute: "2-digit", hour12: true } as const;

const PARTS: Record<Exclude<InstantStyle, "R">, Parts> = {
  t: TIME,
  T: { ...TIME, second: "2-digit" },
  d: { year: "numeric", month: "2-digit", day: "2-digit" },
  D: { year: "numeric", month: "long", day: "numeric" },
  f: { year: "numeric", month: "long", day: "numeric", ...TIME },
  F: {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    ...TIME,
    second: "2-digit",
  },
};

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Four buckets, phrase granularity, singular forms, and `in …` for the future. */
const relative = (thenMillis: number, nowMillis: number): string => {
  const future = thenMillis > nowMillis;
  const delta = Math.abs(thenMillis - nowMillis);

  if (delta < MINUTE_MS) return future ? "in a few seconds" : "a few seconds ago";

  if (delta < HOUR_MS) {
    const minutes = Math.floor(delta / MINUTE_MS);
    if (future) return minutes === 1 ? "in a minute" : `in ${String(minutes)} minutes`;
    return `${String(minutes)} minute${minutes === 1 ? "" : "s"} ago`;
  }

  if (delta < DAY_MS) {
    const hours = Math.floor(delta / HOUR_MS);
    if (future) return hours === 1 ? "in an hour" : `in ${String(hours)} hours`;
    return hours === 1 ? "an hour ago" : `${String(hours)} hours ago`;
  }

  const days = Math.floor(delta / DAY_MS);
  if (future) return days === 1 ? "in a day" : `in ${String(days)} days`;
  return days === 1 ? "a day ago" : `${String(days)} days ago`;
};
