import { shippedTheme, THEMES } from "@mdv/core/theme";
import { Array as Arr, pipe } from "effect";

import {
  pageSlotOf,
  resolveAppearanceSlot,
  resolveStoredSlot,
  writeAppearanceSlot,
  type ConfiguredAppearance,
} from "./appearance.ts";

export { PAGE_THEME_DARK_KEY, PAGE_THEME_LIGHT_KEY } from "./appearance.ts";

export type PageThemeScheme = "light" | "dark";

export type PageTheme = {
  /** A daisyUI theme name. */
  readonly name: string;
  /** What the picker shows. */
  readonly label: string;
  readonly scheme: PageThemeScheme;
};

/**
 * The project's default pair, generated from the blocks that declare the
 * shipped markers in daisyui.css.
 */
export const DEFAULT_LIGHT_PAGE_THEME = shippedTheme("page", "light");
export const DEFAULT_DARK_PAGE_THEME = shippedTheme("page", "dark");

/**
 * The one enumeration the pickers, boot, the pre-paint snippet, the plugin
 * configuration test, and the contrast matrix read. Ten names, projected from
 * the generated registry in catalogue order: the light group, then the dark one.
 */
export const PAGE_THEMES: readonly PageTheme[] = pipe(
  THEMES,
  Arr.filter((entry) => entry.axes.includes("page")),
  Arr.map((entry) => ({
    name: entry.name,
    label: entry.label,
    scheme: entry.schemes[0] === "dark" ? "dark" : "light",
  })),
);

export const pageThemesFor = (scheme: PageThemeScheme): readonly PageTheme[] =>
  Arr.filter(PAGE_THEMES, (theme) => theme.scheme === scheme);

/** The project's default pair, declared with the shipped markers in the entry. */
export const defaultPageTheme = (scheme: PageThemeScheme): string =>
  scheme === "light" ? DEFAULT_LIGHT_PAGE_THEME : DEFAULT_DARK_PAGE_THEME;

export const isPageTheme = (name: string, scheme: PageThemeScheme): boolean =>
  Arr.some(pageThemesFor(scheme), (theme) => theme.name === name);

export const COLOR_MODE_KEY = "preview-color-mode";

export type PageThemeSlots = { readonly light: string; readonly dark: string };

type MatchMedia = (query: string) => { readonly matches: boolean };

const isColorMode = (value: string | null): value is PageThemeScheme =>
  value === "light" || value === "dark";

/**
 * One validated name per slot; the stored value never decides the mode. With no
 * configured pair the stamp decides nothing, so a stamped pick still paints;
 * with one, the configured default is the stamp's reference.
 */
export const readPageTheme = (deps: {
  readonly storage: Storage;
  readonly configured?: ConfiguredAppearance;
}): PageThemeSlots => {
  const read = (scheme: PageThemeScheme): string => {
    const slot = pageSlotOf(scheme);
    return deps.configured === undefined
      ? resolveStoredSlot(slot, deps.storage)
      : resolveAppearanceSlot(slot, deps.configured[scheme], deps.storage);
  };
  return { light: read("light"), dark: read("dark") };
};

/**
 * A stored manual choice wins, then the configured mode, then the system
 * preference. `system` names no scheme, so it falls through like an absent one.
 */
export const readColorMode = (deps: {
  readonly storage: Storage;
  readonly matchMedia: MatchMedia;
  readonly configured?: "system" | "light" | "dark" | null;
}): PageThemeScheme => {
  const stored = readStoredColorMode({ storage: deps.storage });
  if (stored !== null) return stored;
  if (deps.configured === "light" || deps.configured === "dark") return deps.configured;
  return systemColorMode(deps);
};

/** The stored manual mode, or null before the first toggle. */
export const readStoredColorMode = (deps: {
  readonly storage: Storage;
}): PageThemeScheme | null => {
  const stored = deps.storage.getItem(COLOR_MODE_KEY);
  return isColorMode(stored) ? stored : null;
};

export const systemColorMode = (deps: { readonly matchMedia: MatchMedia }): PageThemeScheme =>
  deps.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

/** Persist one slot and its stamp, and only when the name belongs to that scheme. */
export const setPageTheme = (
  slots: PageThemeSlots,
  scheme: PageThemeScheme,
  name: string,
  deps: { readonly storage: Storage; readonly configured: string | null },
): PageThemeSlots => {
  if (!isPageTheme(name, scheme)) return slots;
  if (!writeAppearanceSlot(pageSlotOf(scheme), name, deps.configured, deps.storage)) {
    return slots;
  }
  return { ...slots, [scheme]: name };
};

/** Flip the mode; the slot names stay exactly as they are. */
export const toggleColorMode = (
  mode: PageThemeScheme,
  deps: { readonly storage: Storage },
): PageThemeScheme => {
  const next: PageThemeScheme = mode === "dark" ? "light" : "dark";
  deps.storage.setItem(COLOR_MODE_KEY, next);
  return next;
};

export const pageThemeOf = (slots: PageThemeSlots, mode: PageThemeScheme): string => slots[mode];
