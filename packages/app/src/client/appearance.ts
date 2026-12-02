import { admitsTheme, shippedTheme, type ThemeAxis } from "@mdv/core/theme";

/** The two axes' storage keys, one pair per slot. The stamp adds `-stamp`. */
export const PAGE_THEME_LIGHT_KEY = "preview-page-theme-light";
export const PAGE_THEME_DARK_KEY = "preview-page-theme-dark";
export const CODE_THEME_LIGHT_KEY = "preview-code-theme-light";
export const CODE_THEME_DARK_KEY = "preview-code-theme-dark";

export type AppearanceScheme = "light" | "dark";

/** One appearance slot: the keys it owns, its axis, its scheme, its fallback. */
export type AppearanceSlot = {
  readonly pick: string;
  readonly stamp: string;
  readonly axis: ThemeAxis;
  readonly scheme: AppearanceScheme;
  readonly shipped: string;
  readonly admits: (name: string) => boolean;
};

const slot = (pick: string, axis: ThemeAxis, scheme: AppearanceScheme): AppearanceSlot => ({
  pick,
  stamp: `${pick}-stamp`,
  axis,
  scheme,
  shipped: shippedTheme(axis, scheme),
  admits: (name) => admitsTheme(name, axis, scheme),
});

/** Every slot the page resolves: the page pair and the code pair. */
const SLOTS = {
  pageLight: slot(PAGE_THEME_LIGHT_KEY, "page", "light"),
  pageDark: slot(PAGE_THEME_DARK_KEY, "page", "dark"),
  codeLight: slot(CODE_THEME_LIGHT_KEY, "code", "light"),
  codeDark: slot(CODE_THEME_DARK_KEY, "code", "dark"),
} as const;

/**
 * A pick stamped under the configured default wins, else the configured
 * default, else the shipped default. `null` configured means "no configured
 * default", and a pick made then carries a cleared stamp, so `null === null`
 * makes that pick win. No branch adopts, re-stamps, or erases anything.
 */
export const resolveSlot = (input: {
  readonly pick: string | null;
  readonly stamp: string | null;
  readonly configured: string | null;
  readonly shipped: string;
  readonly admits: (name: string) => boolean;
}): string => {
  const stampOk =
    input.stamp === input.configured && (input.stamp === null || input.admits(input.stamp));
  if (input.pick !== null && input.admits(input.pick) && stampOk) return input.pick;
  if (input.configured !== null && input.admits(input.configured)) return input.configured;
  return input.shipped;
};

/** The page slot for one scheme: the table's own entry, not a second copy. */
export const pageSlotOf = (scheme: AppearanceScheme): AppearanceSlot =>
  scheme === "light" ? SLOTS.pageLight : SLOTS.pageDark;

/** The code slot for one scheme: what the display resolver reads. */
export const codeSlotOf = (scheme: AppearanceScheme): AppearanceSlot =>
  scheme === "light" ? SLOTS.codeLight : SLOTS.codeDark;

/** The stored pick for one slot, or null when nothing is stored. */
const storedPick = (target: AppearanceSlot, storage: Storage): string | null =>
  storage.getItem(target.pick);

/** One slot's effective name: the rule, applied to its own two keys. */
export const resolveAppearanceSlot = (
  target: AppearanceSlot,
  configured: string | null,
  storage: Storage,
): string =>
  resolveSlot({
    pick: storedPick(target, storage),
    stamp: storage.getItem(target.stamp),
    configured,
    shipped: target.shipped,
    admits: target.admits,
  });

/**
 * One slot before any session member arrives: no configured default is known,
 * so the pick is read as one made with no default and its stamp cannot retire
 * it. Calling the same rule with `null` in both fields states exactly that.
 */
export const resolveStoredSlot = (target: AppearanceSlot, storage: Storage): string =>
  resolveSlot({
    pick: storedPick(target, storage),
    stamp: null,
    configured: null,
    shipped: target.shipped,
    admits: target.admits,
  });

/** Write one pick and decide its stamp in the same call, so none can lack one. */
export const writeAppearanceSlot = (
  target: AppearanceSlot,
  name: string,
  configured: string | null,
  storage: Storage,
): boolean => {
  if (!target.admits(name)) return false;
  storage.setItem(target.pick, name);
  if (configured === null) storage.removeItem(target.stamp);
  else storage.setItem(target.stamp, configured);
  return true;
};

export type ConfiguredAppearance = {
  readonly light: string | null;
  readonly dark: string | null;
};

const configuredOf = (configured: ConfiguredAppearance, scheme: AppearanceScheme): string | null =>
  configured[scheme];

/** Both axes from one call; the session members are the only configured input. */
export const resolveAppearance = (input: {
  readonly page: ConfiguredAppearance;
  readonly code: ConfiguredAppearance;
  readonly storage: Storage;
}): {
  readonly page: { readonly light: string; readonly dark: string };
  readonly code: { readonly light: string; readonly dark: string };
} => ({
  page: {
    light: resolveAppearanceSlot(SLOTS.pageLight, configuredOf(input.page, "light"), input.storage),
    dark: resolveAppearanceSlot(SLOTS.pageDark, configuredOf(input.page, "dark"), input.storage),
  },
  code: {
    light: resolveAppearanceSlot(SLOTS.codeLight, configuredOf(input.code, "light"), input.storage),
    dark: resolveAppearanceSlot(SLOTS.codeDark, configuredOf(input.code, "dark"), input.storage),
  },
});
