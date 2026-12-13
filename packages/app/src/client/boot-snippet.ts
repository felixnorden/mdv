import { Array as Arr } from "effect";

import { jsonTextOf } from "@mdv/core/json-text";

import { COLOR_MODE_ATTRIBUTE } from "./axes.ts";
import {
  COLOR_MODE_KEY,
  defaultPageTheme,
  PAGE_THEMES,
  type PageThemeScheme,
} from "./page-theme.ts";
import { pageSlotOf } from "./appearance.ts";
import { SCALE_KEY, SCALE_PRESETS, WIDTH_KEY, WIDTH_PRESETS } from "./view-presets.ts";

const json = (value: unknown): string => jsonTextOf(value) ?? "null";

const namesFor = (scheme: PageThemeScheme): readonly string[] =>
  Arr.map(
    Arr.filter(PAGE_THEMES, (theme) => theme.scheme === scheme),
    (theme) => theme.name,
  );

/**
 * The <head> script: no imports, no framework, must run before first paint.
 * Generated from the same constants the readers use, so the names, keys, and
 * presets cannot drift. A broken read falls back per axis.
 *
 * The served page may carry the configured appearance, which is the only way a
 * configured default can paint on the first frame: without it the shipped pair
 * paints and the first `session` frame repaints. An absent seed leaves the
 * stamp out of the rule, so a stamped pick still paints, exactly as `boot.ts`
 * resolves it.
 */
export const prePaintScript = `(function () {
  var read = function (key) {
    try {
      return window.sessionStorage.getItem(key);
    } catch (error) {
      return null;
    }
  };
  var admits = function (allowed, name) {
    return name !== null && allowed.indexOf(name) !== -1;
  };
  var pick = function (stored, allowed, fallback) {
    return allowed.indexOf(stored) === -1 ? fallback : stored;
  };
  var seed = typeof window.__mdvAppearance === "object" ? window.__mdvAppearance : null;
  var themes = ${json({ light: namesFor("light"), dark: namesFor("dark") })};
  var defaults = ${json({ light: defaultPageTheme("light"), dark: defaultPageTheme("dark") })};
  var keys = ${json({ light: pageSlotOf("light").pick, dark: pageSlotOf("dark").pick })};
  var stamps = ${json({ light: pageSlotOf("light").stamp, dark: pageSlotOf("dark").stamp })};
  var configured = function (scheme) {
    if (seed === null || seed.page === null || seed.page === undefined) return null;
    var name = seed.page[scheme];
    return typeof name === "string" ? name : null;
  };
  var resolve = function (scheme) {
    var allowed = themes[scheme];
    var target = configured(scheme);
    var stored = read(keys[scheme]);
    var stamp = seed === null ? null : read(stamps[scheme]);
    if (admits(allowed, stored) && stamp === target && (stamp === null || admits(allowed, stamp))) {
      return stored;
    }
    if (admits(allowed, target)) return target;
    return defaults[scheme];
  };
  var slots = { light: resolve("light"), dark: resolve("dark") };
  var stored = pick(read(${json(COLOR_MODE_KEY)}), ["light", "dark"], null);
  var seeded = seed === null || seed.mode === "system" ? null : seed.mode;
  var mode;
  if (stored !== null) mode = stored;
  else if (seeded === "light" || seeded === "dark") mode = seeded;
  else mode = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  var root = document.documentElement;
  root.setAttribute("data-theme", slots[mode]);
  root.setAttribute(${json(COLOR_MODE_ATTRIBUTE)}, mode);
  root.setAttribute("data-width", pick(read(${json(WIDTH_KEY)}), ${json(WIDTH_PRESETS)}, "normal"));
  root.setAttribute("data-scale", pick(read(${json(SCALE_KEY)}), ${json(SCALE_PRESETS)}, "normal"));
})();`;
