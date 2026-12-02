#!/usr/bin/env bun
/**
 * Derive one mode-scoped theme sheet per offerable bundled Shiki theme.
 *
 * A theme is offerable when its foreground and every role value reach 4.5:1
 * against its own background. The committed sheets and the typed list are the
 * input to `bun run check`; the drift check recomputes this derivation.
 */
import {
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
} from "../packages/app/src/client/theme-defaults.ts";
import { contrastRatio } from "../packages/app/src/contrast.ts";
import {
  ROLE_EXEMPLARS,
  ROLES,
  ROLE_SCOPES,
  type Role,
} from "../packages/core/src/render/highlight.ts";
import { roleValuesFrom, sheetCss } from "../packages/core/src/render/theme-sheets.ts";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHighlighterCore } from "shiki/core";
import { createOnigurumaEngine } from "shiki/engine/oniguruma";
import { bundledThemes, bundledThemesInfo } from "shiki/themes";

const LIMIT = 4.5;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(root, "packages/app/src/client/public/theme-sheets");
const listPath = path.join(root, "packages/app/src/client/theme-options.ts");
const registryPath = path.join(root, "packages/core/src/theme/registry.ts");
mkdirSync(path.dirname(registryPath), { recursive: true });
const entryCssPath = path.join(root, "packages/app/src/client/daisyui.css");
const appRequire = createRequire(path.join(root, "packages/app/package.json"));

const matchesScope = (scope: string, target: string): boolean =>
  scope === target || scope.startsWith(`${target}.`);

const highlighter = await createHighlighterCore({
  themes: [],
  langs: [],
  engine: await createOnigurumaEngine(import("shiki/wasm")),
});

for (const lang of new Set(Object.values(ROLE_EXEMPLARS).map((exemplar) => exemplar.lang))) {
  const grammar = await import(`shiki/langs/${lang}.mjs`);
  await highlighter.loadLanguage(grammar.default);
}

type Token = {
  readonly content: string;
  readonly offset: number;
  readonly color?: string;
  readonly explanation?: readonly {
    readonly scopes: readonly { readonly scopeName: string }[];
  }[];
};

const roleValues = (themeId: string, foreground: string): Record<Role, string> => {
  const values = {} as Record<Role, string>;

  for (const role of ROLES) {
    const exemplar = ROLE_EXEMPLARS[role];
    const result = highlighter.codeToTokens(exemplar.code, {
      lang: exemplar.lang,
      theme: themeId,
      includeExplanation: true,
    }) as { tokens: Token[][] };
    const index = exemplar.code.indexOf(exemplar.token);
    const token = result.tokens
      .flat()
      .find(
        (candidate) =>
          index >= candidate.offset && index < candidate.offset + candidate.content.length,
      );

    if (token === undefined) {
      throw new Error(`${themeId} ${role}: no token at ${exemplar.token}`);
    }

    const scopes = (token.explanation ?? []).flatMap((entry) =>
      entry.scopes.map((scope) => scope.scopeName),
    );
    const paintsRole = ROLE_SCOPES[role].some((target) =>
      scopes.some((scope) => matchesScope(scope, target)),
    );
    if (!paintsRole) {
      throw new Error(
        `${themeId} ${role}: exemplar ${exemplar.token} is not painted by ${ROLE_SCOPES[role].join(", ")}`,
      );
    }

    values[role] = token.color ?? foreground;
  }

  return values;
};

type Offered = {
  readonly id: string;
  readonly label: string;
  readonly type: "light" | "dark";
  readonly sheet: ReturnType<typeof roleValuesFrom>;
};

const offered: Offered[] = [];

for (const info of bundledThemesInfo) {
  const loaded = (await bundledThemes[info.id]()).default;
  await highlighter.loadTheme(loaded);

  const background = loaded.colors?.["editor.background"] ?? "#ffffff";
  const foreground = loaded.colors?.["editor.foreground"] ?? "#000000";
  const values = roleValues(info.id, foreground);
  const passes = [foreground, ...Object.values(values)].every((value) => {
    const ratio = contrastRatio(value, background);
    return ratio !== null && ratio >= LIMIT;
  });
  if (!passes) continue;

  const mode = loaded.type;
  if (mode !== "light" && mode !== "dark") {
    throw new Error(`${info.id}: theme has no mode`);
  }
  offered.push({
    id: info.id,
    label: info.displayName,
    type: mode,
    sheet: roleValuesFrom({ id: info.id, type: mode }, values, background, foreground),
  });
}

for (const required of [DEFAULT_LIGHT_THEME, DEFAULT_DARK_THEME]) {
  if (!offered.some((entry) => entry.id === required)) {
    throw new Error(`default theme ${required} is not offerable`);
  }
}

mkdirSync(outputDir, { recursive: true });
const wanted = new Set(offered.map((entry) => `${entry.id}.css`));
for (const file of readdirSync(outputDir)) {
  if (file.endsWith(".css") && !wanted.has(file)) rmSync(path.join(outputDir, file));
}
for (const entry of offered) {
  writeFileSync(path.join(outputDir, `${entry.id}.css`), sheetCss(entry.sheet));
}

const list = offered
  .toSorted((a, b) => a.id.localeCompare(b.id))
  .map(
    (entry) =>
      `  {\n    id: ${JSON.stringify(entry.id)},\n    label: ${JSON.stringify(entry.label)},\n    type: ${JSON.stringify(entry.type)},\n  },`,
  )
  .join("\n");

writeFileSync(
  listPath,
  `// Generated by scripts/generate-theme-sheets.ts. Do not edit.\n\nexport type ThemeMode = "light" | "dark";\n\nexport type ThemeOption = {\n  readonly id: string;\n  readonly label: string;\n  readonly type: ThemeMode;\n};\n\nexport const THEME_OPTIONS: readonly ThemeOption[] = [\n${list}\n];\n`,
);

/*
 * The theme registry: the one name authority. The page half is read from the
 * blocks daisyui.css declares and the presets the plugin lists; each preset's
 * scheme comes from daisyUI's own theme file, so nothing is copied by hand.
 */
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

const entryCss = readFileSync(entryCssPath, "utf8");

const blocks = [...entryCss.matchAll(THEME_BLOCK)].map((match) => {
  const options = optionsOf(match[1] ?? "");
  const name = options["name"];
  const scheme = options["color-scheme"];
  if (name === undefined) throw new Error("a theme block has no name");
  if (scheme !== "light" && scheme !== "dark") {
    throw new Error(`${name}: a theme block has no color-scheme`);
  }
  return {
    name,
    scheme,
    shipped:
      options["default"] === "true" ? "light" : options["prefersdark"] === "true" ? "dark" : null,
  };
});

const pluginBlock = PLUGIN_BLOCK.exec(entryCss)?.[1] ?? "";
const presetNames = (optionsOf(pluginBlock)["themes"] ?? "")
  .split(",")
  .map((part) => part.trim())
  .filter((part) => part.length > 0);

const presetScheme = (name: string): "light" | "dark" => {
  const file = appRequire.resolve(`daisyui/theme/${name}.css`);
  const found = /color-scheme:\s*(light|dark)/u.exec(readFileSync(file, "utf8"))?.[1];
  if (found !== "light" && found !== "dark") {
    throw new Error(`bundled preset ${name} has no color-scheme`);
  }
  return found;
};

const LABEL_OVERRIDES: Readonly<Record<string, string>> = {
  "catppuccin-latte": "Catppuccin Latte",
  "catppuccin-frappe": "Catppuccin Frappé",
  "catppuccin-macchiato": "Catppuccin Macchiato",
  "catppuccin-mocha": "Catppuccin Mocha",
};

/** Drop a leading `mdv-` and title-case each hyphen-separated word. */
const labelOf = (name: string): string =>
  LABEL_OVERRIDES[name] ??
  name
    .replace(/^mdv-/u, "")
    .split("-")
    .filter((word) => word.length > 0)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

type PageEntry = {
  readonly name: string;
  readonly scheme: "light" | "dark";
  readonly provenance: "declared" | "preset";
};

const declaredEntries: PageEntry[] = blocks.map((block) => ({
  name: block.name,
  scheme: block.scheme,
  provenance: "declared",
}));
const presetEntries: PageEntry[] = presetNames.map((name) => ({
  name,
  scheme: presetScheme(name),
  provenance: "preset",
}));
const pageEntries = (["light", "dark"] as const).flatMap((scheme) =>
  declaredEntries
    .filter((entry) => entry.scheme === scheme)
    .concat(presetEntries.filter((entry) => entry.scheme === scheme)),
);

const shippedPage = (scheme: "light" | "dark"): string => {
  const found = blocks.filter((block) => block.shipped === scheme).map((block) => block.name);
  if (found.length !== 1) {
    throw new Error(
      `expected exactly one ${scheme} shipped page theme, found ${String(found.length)}`,
    );
  }
  return found[0] ?? "";
};

type RegistryEntry = {
  readonly name: string;
  readonly label: string;
  readonly axes: ("page" | "code")[];
  readonly schemes: ("light" | "dark")[];
  readonly pageProvenance: "declared" | "preset" | null;
};

/**
 * One entry per theme, in page catalogue order, then the code-only ids. A theme
 * legal on both axes carries both, so `axes` is the whole answer and no name
 * appears twice.
 */
const registry: RegistryEntry[] = pageEntries.map((entry) => ({
  name: entry.name,
  label: labelOf(entry.name),
  axes: ["page"],
  schemes: [entry.scheme],
  pageProvenance: entry.provenance,
}));

for (const offer of offered.toSorted((left, right) => left.id.localeCompare(right.id))) {
  const merged = registry.find((entry) => entry.name === offer.id);
  if (merged === undefined) {
    registry.push({
      name: offer.id,
      label: offer.label,
      axes: ["code"],
      schemes: [offer.type],
      pageProvenance: null,
    });
    continue;
  }
  if (merged.label !== offer.label) {
    throw new Error(
      `label disagrees for ${offer.id}: page "${merged.label}", code "${offer.label}"`,
    );
  }
  merged.axes.push("code");
  if (!merged.schemes.includes(offer.type)) merged.schemes.push(offer.type);
}

const registryEntries = registry
  .map(
    (entry) =>
      `  {\n    name: ${JSON.stringify(entry.name)},\n    label: ${JSON.stringify(entry.label)},\n    axes: [${entry.axes.map((axis) => JSON.stringify(axis)).join(", ")}],\n    schemes: [${entry.schemes.map((scheme) => JSON.stringify(scheme)).join(", ")}],\n    pageProvenance: ${JSON.stringify(entry.pageProvenance)},\n  },`,
  )
  .join("\n");

writeFileSync(
  registryPath,
  `// Generated by scripts/generate-theme-sheets.ts. Do not edit.\n\nexport type ThemeAxis = "page" | "code";\nexport type ThemeScheme = "light" | "dark";\nexport type PageProvenance = "declared" | "preset";\n\nexport type ThemeEntry = {\n  readonly name: string;\n  readonly label: string;\n  readonly axes: readonly ThemeAxis[];\n  readonly schemes: readonly ThemeScheme[];\n  readonly pageProvenance: PageProvenance | null;\n};\n\n/** One entry per theme. Page entries come first, in catalogue order: the light\n *  group, then the dark group; inside a group the declared blocks in file order,\n *  then the bundled presets in plugin-list order. Code-only entries follow in id\n *  order. A theme legal on both axes names both, so PAGE_THEMES is a filter of\n *  this list, never a sort. */\nexport const THEMES: readonly ThemeEntry[] = [\n${registryEntries}\n];\n\nconst SHIPPED: Readonly<Record<ThemeAxis, Readonly<Record<ThemeScheme, string>>>> = {\n  page: { light: ${JSON.stringify(shippedPage("light"))}, dark: ${JSON.stringify(shippedPage("dark"))} },\n  code: { light: ${JSON.stringify(DEFAULT_LIGHT_THEME)}, dark: ${JSON.stringify(DEFAULT_DARK_THEME)} },\n};\n\nconst namesFor = (axis: ThemeAxis, scheme: ThemeScheme): readonly string[] =>\n  THEMES.filter((entry) => entry.axes.includes(axis) && entry.schemes.includes(scheme)).map(\n    (entry) => entry.name,\n  );\n\n/** The names one axis admits in one scheme; the code catalogue is in id order. */\nexport const themeNames = (axis: ThemeAxis, scheme: ThemeScheme): readonly string[] => {\n  const names = namesFor(axis, scheme);\n  return axis === "code" ? names.toSorted((left, right) => left.localeCompare(right)) : names;\n};\n\nexport const shippedTheme = (axis: ThemeAxis, scheme: ThemeScheme): string => SHIPPED[axis][scheme];\n\nexport const pageProvenanceOf = (name: string): PageProvenance | null =>\n  THEMES.find((entry) => entry.name === name)?.pageProvenance ?? null;\n\nexport const admitsTheme = (name: string, axis: ThemeAxis, scheme: ThemeScheme): boolean =>\n  THEMES.some(\n    (entry) => entry.name === name && entry.axes.includes(axis) && entry.schemes.includes(scheme),\n  );\n`,
);

console.log(`wrote ${offered.length} theme sheets and the registry`);
