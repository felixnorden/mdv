import { Array as Arr, Option } from "effect";

import {
  codeSlotOf,
  resolveAppearanceSlot,
  resolveStoredSlot,
  writeAppearanceSlot,
} from "./appearance.ts";
import { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from "./theme-defaults.ts";
import { THEME_OPTIONS, type ThemeOption } from "./theme-options.ts";

/** The code keys belong to the slot table; these names stay the display's. */
export {
  CODE_THEME_DARK_KEY as DARK_THEME_KEY,
  CODE_THEME_LIGHT_KEY as LIGHT_THEME_KEY,
} from "./appearance.ts";
export const LINE_NUMBERS_KEY = "preview-line-numbers";

export type ThemeSlot = "light" | "dark";

export type Display = {
  readonly light: ThemeOption;
  readonly dark: ThemeOption;
  readonly lineNumbers: boolean;
};

/** Every offered theme of one mode: the one filter a selector and a read share. */
export const optionsForMode = (mode: ThemeSlot): readonly ThemeOption[] =>
  Arr.filter(THEME_OPTIONS, (option) => option.type === mode);

const defaultFor = (mode: ThemeSlot): ThemeOption => {
  const id = mode === "light" ? DEFAULT_LIGHT_THEME : DEFAULT_DARK_THEME;
  const option = Option.getOrUndefined(Arr.findFirst(THEME_OPTIONS, (entry) => entry.id === id));
  if (option === undefined) throw new Error(`default ${mode} theme is not offered: ${id}`);
  return option;
};

export const defaultDisplay = (): Display => ({
  light: defaultFor("light"),
  dark: defaultFor("dark"),
  lineNumbers: false,
});

/**
 * A configured default or a stamped pick, resolved by the one rule. Before the
 * first session member the configured pair is unknown, so a caller omits it and
 * a stamped pick still paints: that is the boot path.
 */
export const readDisplay = (deps: {
  readonly storage: Storage;
  readonly configured?: { readonly light: string | null; readonly dark: string | null };
}): Display => {
  const read = (slot: ThemeSlot): ThemeOption => {
    const id =
      deps.configured === undefined
        ? resolveStoredSlot(codeSlotOf(slot), deps.storage)
        : resolveAppearanceSlot(codeSlotOf(slot), deps.configured[slot], deps.storage);
    return Option.getOrElse(
      Arr.findFirst(optionsForMode(slot), (option) => option.id === id),
      () => defaultFor(slot),
    );
  };

  return {
    light: read("light"),
    dark: read("dark"),
    lineNumbers: deps.storage.getItem(LINE_NUMBERS_KEY) === "on",
  };
};

/** Flip the third display choice and persist exactly that key. */
export const toggleLineNumbers = (
  display: Display,
  deps: { readonly storage: Storage },
): Display => {
  const lineNumbers = !display.lineNumbers;
  deps.storage.setItem(LINE_NUMBERS_KEY, lineNumbers ? "on" : "off");
  return { ...display, lineNumbers };
};

/** The one URL spelling, shared by the links and the tests. */
export const sheetUrl = (id: string): string => `/theme-sheets/${id}.css`;

/** Flip one slot, persist its pick and its stamp, leave the other slot alone. */
export const withTheme = (
  display: Display,
  slot: ThemeSlot,
  id: string,
  deps: { readonly storage: Storage; readonly configured: string | null },
): Display => {
  const option = Option.getOrUndefined(
    Arr.findFirst(optionsForMode(slot), (entry) => entry.id === id),
  );
  if (option === undefined) return display;
  if (!writeAppearanceSlot(codeSlotOf(slot), option.id, deps.configured, deps.storage)) {
    return display;
  }
  return { ...display, [slot]: option };
};
