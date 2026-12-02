import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { admitsTheme, pageProvenanceOf, shippedTheme, themeNames, THEMES } from "@mdv/core/theme";

import {
  DEFAULT_DARK_PAGE_THEME,
  DEFAULT_LIGHT_PAGE_THEME,
  PAGE_THEMES,
} from "./client/page-theme.ts";
import { THEME_OPTIONS } from "./client/theme-options.ts";

const clientDir = fileURLToPath(new URL("./client/", import.meta.url));
const entryCss = readFileSync(path.join(clientDir, "daisyui.css"), "utf8");

const THEME_BLOCK = /@plugin\s+"daisyui\/theme"\s*\{([\s\S]*?)\}/gu;
const PLUGIN_BLOCK = /@plugin\s+"daisyui"\s*\{([\s\S]*?)\}/u;
const OPTION_STATEMENT = /([a-z-]+)\s*:\s*([\s\S]*?);/gu;

const optionsOf = (block: string): Record<string, string> =>
  Object.fromEntries(
    [...block.matchAll(OPTION_STATEMENT)].map((match) => [
      match[1] ?? "",
      (match[2] ?? "").replace(/\s+/gu, " ").trim().replace(/^"|"$/gu, ""),
    ]),
  );

type Block = { readonly name: string; readonly scheme: string };

const blocks = (): readonly Block[] =>
  [...entryCss.matchAll(THEME_BLOCK)].map((match) => {
    const options = optionsOf(match[1] ?? "");
    return { name: options["name"] ?? "", scheme: options["color-scheme"] ?? "" };
  });

const pluginPresets = (): readonly string[] => {
  const block = PLUGIN_BLOCK.exec(entryCss)?.[1] ?? "";
  return (optionsOf(block)["themes"] ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
};

/** The documented page label rule and its four spelt overrides. */
const LABEL_OVERRIDES: Readonly<Record<string, string>> = {
  "catppuccin-latte": "Catppuccin Latte",
  "catppuccin-frappe": "Catppuccin Frappé",
  "catppuccin-macchiato": "Catppuccin Macchiato",
  "catppuccin-mocha": "Catppuccin Mocha",
};

const labelOf = (name: string): string =>
  LABEL_OVERRIDES[name] ??
  name
    .replace(/^mdv-/u, "")
    .split("-")
    .filter((word) => word.length > 0)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

const pageEntries = THEMES.filter((entry) => entry.axes.includes("page"));
const codeEntries = THEMES.filter((entry) => entry.axes.includes("code"));

const sheetDir = fileURLToPath(new URL("./client/public/theme-sheets/", import.meta.url));
const shippedSheets = readdirSync(sheetDir)
  .filter((file) => file.endsWith(".css"))
  .map((file) => file.slice(0, -".css".length))
  .toSorted((a, b) => a.localeCompare(b));

describe("the theme registry", () => {
  it("states every declared page block, with its scheme, label, and provenance", () => {
    const declared = blocks();
    const entries = pageEntries.filter((entry) => entry.pageProvenance === "declared");

    expect(entries.map((entry) => entry.name).toSorted()).toEqual(
      declared.map((block) => block.name).toSorted(),
    );

    for (const block of declared) {
      const entry = entries.find((candidate) => candidate.name === block.name);

      expect(entry, block.name).toBeDefined();
      expect(entry?.axes, block.name).toContain("page");
      expect(entry?.schemes, block.name).toEqual([block.scheme]);
      expect(entry?.label, block.name).toBe(labelOf(block.name));
      expect(pageProvenanceOf(block.name), block.name).toBe("declared");
    }
  });

  it("states every bundled preset the plugin lists, with preset provenance", () => {
    const declared = blocks().map((block) => block.name);
    const presets = pageEntries
      .filter((entry) => entry.pageProvenance === "preset")
      .map((entry) => entry.name);

    expect(presets).toEqual(pluginPresets());
    expect(presets.filter((name) => declared.includes(name))).toEqual([]);
    expect([...declared, ...presets].toSorted()).toEqual(
      pageEntries.map((entry) => entry.name).toSorted(),
    );
    for (const name of presets) expect(pageProvenanceOf(name), name).toBe("preset");
  });

  it("ships the page catalogue as a projection of the registry", () => {
    expect(PAGE_THEMES).toEqual(
      pageEntries.map((entry) => ({
        name: entry.name,
        label: entry.label,
        scheme: entry.schemes[0] === "dark" ? "dark" : "light",
      })),
    );
  });

  it("ships the page default pair, each legal for its scheme", () => {
    expect(shippedTheme("page", "light")).toBe(DEFAULT_LIGHT_PAGE_THEME);
    expect(shippedTheme("page", "dark")).toBe(DEFAULT_DARK_PAGE_THEME);
    expect(DEFAULT_LIGHT_PAGE_THEME).toBe("mdv-light");
    expect(DEFAULT_DARK_PAGE_THEME).toBe("mdv-dark");
    expect(admitsTheme(DEFAULT_LIGHT_PAGE_THEME, "page", "light")).toBe(true);
    expect(admitsTheme(DEFAULT_DARK_PAGE_THEME, "page", "dark")).toBe(true);
  });

  it("states every committed code sheet with the sheet's own mode", () => {
    expect(codeEntries.map((entry) => entry.name).toSorted()).toEqual(shippedSheets);

    for (const entry of codeEntries) {
      const option = THEME_OPTIONS.find((candidate) => candidate.id === entry.name);

      expect(option, entry.name).toBeDefined();
      expect(entry.axes, entry.name).toContain("code");
      expect(entry.schemes, entry.name).toEqual([option?.type]);
      // A code-only sheet has no page duty; a shared name keeps its page record.
      expect(entry.pageProvenance === null, entry.name).toBe(!entry.axes.includes("page"));
    }
  });

  it("names each theme once, with every axis it admits", () => {
    const names = THEMES.map((entry) => entry.name);

    expect(new Set(names).size).toBe(names.length);
    for (const name of ["catppuccin-frappe", "catppuccin-macchiato", "catppuccin-mocha"]) {
      expect(THEMES.find((entry) => entry.name === name)?.axes, name).toEqual(["page", "code"]);
    }
    expect(THEMES.find((entry) => entry.name === "mdv-dark")?.axes).toEqual(["page"]);
    expect(THEMES.find((entry) => entry.name === "slack-dark")?.axes).toEqual(["code"]);
  });

  it("ships the generated code catalogue as a projection of the registry", () => {
    expect(THEME_OPTIONS).toEqual(
      codeEntries
        .toSorted((left, right) => left.name.localeCompare(right.name))
        .map((entry) => ({
          id: entry.name,
          label: entry.label,
          type: entry.schemes[0] === "dark" ? "dark" : "light",
        })),
    );
  });

  it("states Latte as page-legal and not code-legal", () => {
    const latte = THEMES.find((entry) => entry.name === "catppuccin-latte");

    expect(latte).toBeDefined();
    expect(latte?.axes).toEqual(["page"]);
    expect(latte?.schemes).toEqual(["light"]);
    expect(admitsTheme("catppuccin-latte", "page", "light")).toBe(true);
    expect(admitsTheme("catppuccin-latte", "code", "light")).toBe(false);
    expect(themeNames("code", "light")).not.toContain("catppuccin-latte");
  });
});
