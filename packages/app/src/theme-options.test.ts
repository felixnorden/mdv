import { readdirSync } from "node:fs";
import { Array as Arr, Option, Order, String as Str } from "effect";
import { describe, expect, it } from "vitest";

import { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from "./client/theme-defaults.ts";
import { THEME_OPTIONS } from "./client/theme-options.ts";

const SHEET_DIR = new URL("./client/public/theme-sheets/", import.meta.url);

const shipped = Arr.sort(
  Arr.map(
    Arr.filter(readdirSync(SHEET_DIR), (file) => Str.endsWith(file, ".css")),
    (file) => Str.slice(file, 0, -".css".length),
  ),
  Order.String,
);

describe("THEME_OPTIONS", () => {
  it("ships one option per committed sheet, in both directions", () => {
    const ids = Arr.sort(
      Arr.map(THEME_OPTIONS, (option) => option.id),
      Order.String,
    );

    expect(ids).toEqual(shipped);
  });

  it("carries a label and a mode for every option", () => {
    for (const option of THEME_OPTIONS) {
      expect(Str.trim(option.label).length).toBeGreaterThan(0);
      expect(["light", "dark"]).toContain(option.type);
    }
  });

  it("names the shipped default pair and offers each id for its own mode", () => {
    for (const [id, type] of [
      [DEFAULT_LIGHT_THEME, "light"],
      [DEFAULT_DARK_THEME, "dark"],
    ] as const) {
      const option = Option.getOrUndefined(
        Arr.findFirst(THEME_OPTIONS, (entry) => entry.id === id),
      );
      expect(option).toBeDefined();
      expect(option?.type).toBe(type);
    }
  });
});
