import type { SessionMessage } from "@mdv/core/protocol";
import { jsonTextOf } from "@mdv/core/json-text";
import { Array as Arr } from "effect";

/**
 * The appearance a page can know before its first frame: the mode and the four
 * theme names a session configures. The server writes it into the served HTML,
 * because a value the page cannot read yet is a value it cannot paint.
 *
 * `null` means "no session has been seen", which is not the same as a session
 * that configures nothing: an absent seed keeps a stamped pick painting.
 */
export type AppearanceSeed = {
  readonly mode: "system" | "light" | "dark" | null;
  readonly page: { readonly light: string | null; readonly dark: string | null };
  readonly code: { readonly light: string | null; readonly dark: string | null };
};

/**
 * The spelling in `index.html`, quotes included. The server swaps the whole
 * token, so an unseeded page keeps this string and every reader treats a
 * non-object as "no seed" — the behaviour the page had before the seed existed.
 */
export const APPEARANCE_SEED_TOKEN = '"__MDV_APPEARANCE__"';

const name = (value: unknown): string | null => (typeof value === "string" ? value : null);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Arr.isArray(value);

const modeOf = (value: unknown): AppearanceSeed["mode"] =>
  value === "system" || value === "light" || value === "dark" ? value : null;

const pairOf = (value: unknown): { light: string | null; dark: string | null } => {
  const record = isRecord(value) ? value : {};
  return { light: name(record["light"]), dark: name(record["dark"]) };
};

/** The configured appearance one session frame carries, or `null` before it arrives. */
export const appearanceSeedOf = (session: SessionMessage | null): AppearanceSeed | null =>
  session === null
    ? null
    : {
        mode: modeOf(session.themeMode),
        page: {
          light: name(session.pageThemeLight),
          dark: name(session.pageThemeDark),
        },
        code: {
          light: name(session.codeThemeLight),
          dark: name(session.codeThemeDark),
        },
      };

/** A seed read back from a page, tolerating whatever a hand-edited page holds. */
export const normalizeSeed = (value: unknown): AppearanceSeed | null => {
  if (!isRecord(value)) return null;
  return {
    mode: modeOf(value["mode"]),
    page: pairOf(value["page"]),
    code: pairOf(value["code"]),
  };
};

/**
 * The served `index.html`, with the token replaced by the seed. The replacement
 * is a function, so a theme name's `$` characters can never be read as a
 * substitution pattern.
 */
export const seedHtml = (html: string, seed: AppearanceSeed | null): string =>
  seed === null
    ? html
    : // oxlint-disable-next-line effecttsgo/prefer-effect-string -- the replacement is a function on purpose; a string replacement would read `$` in a theme name as a pattern
      html.replace(APPEARANCE_SEED_TOKEN, () => jsonTextOf(seed) ?? "null");
