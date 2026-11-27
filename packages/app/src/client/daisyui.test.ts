import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { PAGE_THEMES } from "./page-theme.ts";

const clientDir = fileURLToPath(new URL(".", import.meta.url));
const entryCss = readFileSync(path.join(clientDir, "daisyui.css"), "utf8");
const entrySource = readFileSync(path.join(clientDir, "main.tsx"), "utf8");

const PLUGIN_BLOCK = /@plugin\s+"daisyui"\s*\{([\s\S]*?)\}/u;
const THEME_BLOCK = /@plugin\s+"daisyui\/theme"\s*\{([\s\S]*?)\}/gu;
const OPTION_STATEMENT = /([a-z-]+)\s*:\s*([\s\S]*?);/gu;
const DECLARATION = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gu;

const PROOF_THEMES = ["mdv-light", "mdv-dark"] as const;
const PRESETS = PAGE_THEMES.map((theme) => theme.name).filter(
  (name) => !PROOF_THEMES.some((proof) => proof === name),
);

const COLOUR_TOKENS = [
  "--color-base-100",
  "--color-base-200",
  "--color-base-300",
  "--color-base-content",
  "--color-primary",
  "--color-primary-content",
  "--color-secondary",
  "--color-secondary-content",
  "--color-accent",
  "--color-accent-content",
  "--color-neutral",
  "--color-neutral-content",
  "--color-info",
  "--color-info-content",
  "--color-success",
  "--color-success-content",
  "--color-warning",
  "--color-warning-content",
  "--color-error",
  "--color-error-content",
] as const;

const SHAPE_TOKENS = [
  "--radius-selector",
  "--radius-field",
  "--radius-box",
  "--size-selector",
  "--size-field",
  "--border",
  "--depth",
  "--noise",
] as const;

type Theme = {
  readonly options: Record<string, string>;
  readonly declarations: Record<string, string>;
};

const optionsOf = (block: string): Record<string, string> =>
  Object.fromEntries(
    [...block.matchAll(OPTION_STATEMENT)].map((match) => [
      match[1] ?? "",
      (match[2] ?? "").replace(/\s+/gu, " ").trim().replace(/^"|"$/gu, ""),
    ]),
  );

const declarationsOf = (block: string): Record<string, string> =>
  Object.fromEntries(
    [...block.matchAll(DECLARATION)].map((match) => [match[1] ?? "", match[2] ?? ""]),
  );

const themes = (): readonly Theme[] =>
  [...entryCss.matchAll(THEME_BLOCK)].map((match) => {
    const block = match[1] ?? "";
    return { options: optionsOf(block), declarations: declarationsOf(block) };
  });

const themeNamed = (name: string): Theme => {
  const found = themes().find((theme) => theme.options["name"] === name);
  if (found === undefined) throw new Error(`no theme block named ${name}`);
  return found;
};

const coloursOutside = (css: string): string =>
  css
    .replace(THEME_BLOCK, "")
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .trim();

const COLOUR_VALUE = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch?\(|\boklab\(/iu;

describe("daisyui.css", () => {
  it("loads the framework before configuring the plugin", () => {
    const framework = entryCss.indexOf('@import "tailwindcss"');
    const plugin = entryCss.indexOf('@plugin "daisyui"');

    expect(framework).toBeGreaterThanOrEqual(0);
    expect(plugin).toBeGreaterThan(framework);
  });

  it("offers the four presets and leaves the two proof themes to their blocks", () => {
    const block = PLUGIN_BLOCK.exec(entryCss)?.[1] ?? "";
    const themes = optionsOf(block)["themes"] ?? "";
    const names = themes
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    expect(names).toEqual(PRESETS);
    expect(names).not.toContain("mdv-light");
    expect(names).not.toContain("mdv-dark");
  });

  it("declares exactly the two project themes, each with every token", () => {
    const declared = themes().map((theme) => theme.options["name"]);

    expect(declared).toEqual([...PROOF_THEMES]);

    for (const name of PROOF_THEMES) {
      const theme = themeNamed(name);
      for (const token of [...COLOUR_TOKENS, ...SHAPE_TOKENS]) {
        expect(theme.declarations[token], `${name} ${token}`).toBeDefined();
      }
      expect(theme.options["color-scheme"]).toBe(name === "mdv-light" ? "light" : "dark");
    }

    expect(themeNamed("mdv-light").options["default"]).toBe("true");
    expect(themeNamed("mdv-dark").options["prefersdark"]).toBe("true");
  });

  it("keeps every colour in the two theme blocks and in oklch", () => {
    const outside = coloursOutside(entryCss);

    expect(outside).not.toMatch(COLOUR_VALUE);
    // Outside the theme blocks only the framework import and the plugin remain.
    expect(outside.replace(PLUGIN_BLOCK, "").trim()).toBe('@import "tailwindcss";');

    for (const theme of themes()) {
      for (const token of COLOUR_TOKENS) {
        expect(theme.declarations[token], `${theme.options["name"]} ${token}`).toMatch(/^oklch\(/u);
      }
    }
  });

  it("excludes the pinned modules", () => {
    const block = PLUGIN_BLOCK.exec(entryCss)?.[1] ?? "";
    const excluded = (optionsOf(block)["exclude"] ?? "")
      .split(",")
      .map((part) => part.trim())
      .toSorted();

    expect(excluded).toEqual(
      ["checkbox", "radio", "rootscrollgutter", "rootscrolllock", "scrollbar"].toSorted(),
    );
  });
});

describe("main.tsx", () => {
  it("imports the app stylesheet after the framework entry and after KaTeX", () => {
    const entry = entrySource.indexOf('"./daisyui.css"');
    const katex = entrySource.indexOf('"katex/dist/katex.min.css"');
    const app = entrySource.indexOf('"./styles.css"');

    expect(entry).toBeGreaterThanOrEqual(0);
    expect(app).toBeGreaterThan(entry);
    expect(app).toBeGreaterThan(katex);
  });
});
