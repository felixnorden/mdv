/**
 * The appearance a session frame resolves, in one place.
 *
 * Today's page resolves it in an effect on every session frame: a configured
 * member of the session wins over a pick stamped under another default, the mode
 * axis resolves beside the two theme pairs, and the code display follows the
 * code pair. The ported entry asks this function the same question, so a session
 * that changes a theme repaints both arms from the same rule.
 *
 * It reads storage and the media query, so it belongs to the entry, not to the
 * Model: `withMessage` takes the answer as data.
 */
import type { SessionMessage } from "@mdv/core/protocol";

import { resolveAppearance } from "./appearance.ts";
import { readDisplay } from "./display.ts";
import { readStoredColorMode, systemColorMode } from "./page-theme.ts";
import { THEME_MODE_KEY, resolveSessionTheme } from "./session.ts";

export type SessionAppearance = {
  readonly slots: { readonly light: string; readonly dark: string };
  readonly code: { readonly light: string; readonly dark: string };
  readonly colorMode: "light" | "dark";
  readonly pageTheme: string;
};

export const sessionAppearance = (input: {
  readonly session: SessionMessage;
  readonly storage: Storage;
  readonly matchMedia: (query: string) => { readonly matches: boolean };
}): SessionAppearance => {
  const page = {
    light: input.session.pageThemeLight ?? null,
    dark: input.session.pageThemeDark ?? null,
  };
  const code = {
    light: input.session.codeThemeLight ?? null,
    dark: input.session.codeThemeDark ?? null,
  };
  const appearance = resolveAppearance({ page, code, storage: input.storage });
  const colorMode = resolveSessionTheme({
    configured: input.session.themeMode,
    stored: readStoredColorMode({ storage: input.storage }),
    storedMode: input.storage.getItem(THEME_MODE_KEY),
    system: systemColorMode({ matchMedia: input.matchMedia }),
  });
  const display = readDisplay({ storage: input.storage, configured: code });

  return {
    slots: appearance.page,
    code: { light: display.light.id, dark: display.dark.id },
    colorMode,
    pageTheme: appearance.page[colorMode],
  };
};
