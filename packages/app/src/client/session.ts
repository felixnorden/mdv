import type { SessionMessage } from "@mdv/core/protocol";

import { resolveSlot } from "./appearance.ts";
import { sheetUrl, type Display } from "./display.ts";
import type { PageThemeScheme } from "./page-theme.ts";

/** The storage key that records the configured mode a manual choice was made under. */
export const THEME_MODE_KEY = "preview-theme-mode";

export type ThemeChoiceInput = {
  /** The member's configured mode, or `null` before the first member. */
  readonly configured: SessionMessage["themeMode"] | null;
  readonly stored: PageThemeScheme | null;
  readonly storedMode: string | null;
  readonly system: PageThemeScheme;
};

/**
 * Configuration first, then a stored manual toggle chosen under that same mode,
 * then the system preference. One rule, called with the mode axis's own
 * admission: `system` is admitted only as a stamp and as the absent default, so
 * a toggle made with no configured mode still wins; a resolved `system` maps to
 * the system preference, so no consumer ever sees it.
 */
export const resolveSessionTheme = (input: ThemeChoiceInput): PageThemeScheme => {
  const resolved = resolveSlot({
    pick: input.stored,
    stamp: input.storedMode,
    configured: input.configured ?? "system",
    shipped: "system",
    admits: (name) => name === "light" || name === "dark" || name === "system",
  });
  return resolved === "dark" ? "dark" : resolved === "light" ? "light" : input.system;
};

/** The heading is the session title, else the document title, else the file name. */
export const headingOf = (
  session: SessionMessage | null,
  title: string | null,
  fileName: string | null,
): string | null => session?.title ?? title ?? session?.fileName ?? fileName;

/** Header visibility hides the file-name line and leaves the heading. */
export const fileNameLineOf = (
  session: SessionMessage | null,
  title: string | null,
  fileName: string | null,
): string | null => {
  if (session !== null) return session.showFileName ? session.fileName : null;
  return title === null ? null : fileName;
};

/** The two layout values become two custom properties on the content element. */
export const layoutStyleOf = (
  session: SessionMessage | null,
): Record<"--preview-width" | "--preview-font-size", string> | undefined =>
  session === null
    ? undefined
    : {
        "--preview-width": session.width,
        "--preview-font-size": session.fontSize,
      };

export type SheetSlot = "light" | "dark" | "markdown" | "code";

export type SheetLink = {
  readonly slot: SheetSlot;
  readonly href: string;
};

/**
 * The pinned cascade: the mode sheets first, then the configured markdown sheet,
 * then the configured code sheet, which must win over the mode sheet (G-13).
 */
export const sheetLinks = (
  display: Display,
  session: SessionMessage | null,
): readonly SheetLink[] => [
  { slot: "light", href: sheetUrl(display.light.id) },
  { slot: "dark", href: sheetUrl(display.dark.id) },
  ...(session?.markdownCss === null || session?.markdownCss === undefined
    ? []
    : [{ slot: "markdown" as const, href: session.markdownCss }]),
  ...(session?.codeCss === null || session?.codeCss === undefined
    ? []
    : [{ slot: "code" as const, href: session.codeCss }]),
];
