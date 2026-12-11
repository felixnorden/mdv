import { Array as Arr, Order, String as Str } from "effect";
import { describe, expect, it } from "vitest";

import { themeNames } from "../theme/registry.ts";
import {
  CONFIG_ERROR_FORMAT,
  configAliasOf,
  configClassOf,
  configDefaults,
  configKeys,
  configVimNameOf,
  configurationErrorMessage,
  validateConfigValue,
} from "./declaration.ts";

const byName = new Map(Arr.map(configKeys(), (key) => [key.name, key]));

const key = (name: string) => {
  const value = byName.get(name);
  if (value === undefined) throw new Error(`no declared key ${name}`);
  return value;
};

describe("configuration declaration", () => {
  it("declares each key once, with a default, a class, a Vim name and its alias", () => {
    const keys = configKeys();
    const names = Arr.map(keys, (entry) => entry.name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(Arr.sort(names, Order.String));

    for (const entry of keys) {
      expect(typeof entry.vimName, entry.name).toBe("string");
      expect(Str.startsWith(entry.vimName, "g:markdown_viewer_"), entry.name).toBe(true);
      if (entry.container) {
        expect(entry.class, entry.name).toBeNull();
        expect("default" in entry, entry.name).toBe(false);
      } else {
        expect(entry.class === null, entry.name).toBe(false);
        expect(entry.name in configDefaults, entry.name).toBe(true);
      }
    }
  });

  it("declares the §5 keys by their documented names", () => {
    const names = new Set(Arr.map(configKeys(), (entry) => entry.name));

    expect(key("preview.options").container).toBe(true);
    expect(key("preview.content_editable").name).toBe("preview.content_editable");
    expect(key("scroll.mode").name).toBe("scroll.mode");
    expect(key("scroll.smooth").name).toBe("scroll.smooth");
    expect(names.has("preview.options.sync_scroll_type")).toBe(false);
    expect(names.has("server.path")).toBe(false);
  });

  it("treats a non-literal default as a declared sentinel", () => {
    expect(key("theme.code_light").default).toBeNull();
    expect(key("theme.code_dark").default).toBeNull();
    expect(key("render.markdown_it").default).toEqual({});
    expect(key("preview.options").container).toBe(true);
    expect(key("browser.open_function").default).toBeNull();
    expect(key("preview.filetypes").default).toEqual(["markdown"]);
  });

  it("classifies a key by where its value goes", () => {
    expect(configClassOf("render.markdown_it")).toBe("render");
    expect(configClassOf("preview.filetypes")).toBe("editor");
    expect(configClassOf("server.port")).toBe("endpoint");
    expect(configClassOf("preview.width")).toBe("page-display");
    expect(configClassOf("export.format")).toBe("process");
    expect(configClassOf("theme.print")).toBe("process");
    expect(configClassOf("scroll.enabled")).toBe("editor");
    expect(configClassOf("assets.allow_remote")).toBe("render");
    expect(configClassOf("preview.options")).toBeNull();
  });

  it("a container row has no class and no value", () => {
    const container = key("preview.options");
    const children = Arr.map(
      Arr.filter(
        configKeys(),
        (entry) => !entry.container && Str.split(entry.name, ".")[0] !== "export",
      ),
      (entry) => entry.name,
    );

    expect(container.container).toBe(true);
    expect(container.class).toBeNull();
    expect("default" in container).toBe(false);
    expect(
      Arr.map(
        Arr.filter(configKeys(), (entry) => Str.startsWith(entry.name, "render.")),
        (entry) => entry.name,
      ),
    ).toEqual([
      "render.flowchart",
      "render.hide_front_matter",
      "render.katex",
      "render.markdown_it",
      "render.mermaid",
      "render.plantuml",
      "render.sequence_diagrams",
      "render.toc",
    ]);
    expect(children.length).toBeGreaterThan(0);
  });

  it("carries each key's baseline alias, scope and enumeration", () => {
    expect(configAliasOf("scroll.mode")).toBe("sync_scroll_type");
    expect(key("scroll.mode").values).toEqual(["middle", "top", "relative"]);
    expect(key("scroll.mode").aliasScope).toBe("preview_options");
    expect(key("scroll.smooth").default).toBe(true);
    expect(key("preview.font_size").default).toBe("16px");
    expect(configAliasOf("preview.auto_start")).toBe("auto_start");
    expect(key("preview.auto_start").aliasScope).toBe("global");
    expect(configAliasOf("preview.width")).toBeNull();
    expect(configVimNameOf("preview.width")).toBe("g:markdown_viewer_preview_width");
    expect(configVimNameOf("preview.auto_start")).toBe("g:markdown_viewer_auto_start");
  });

  it("declares each appearance key's admitted names from the registry", () => {
    const appearance = [
      ["theme.page_light", "page", "light"],
      ["theme.page_dark", "page", "dark"],
      ["theme.code_light", "code", "light"],
      ["theme.code_dark", "code", "dark"],
    ] as const;

    for (const [name, axis, scheme] of appearance) {
      const declared = key(name);

      expect(declared.values, name).toEqual(themeNames(axis, scheme));
      expect(declared.values.length, name).toBeGreaterThan(0);
      expect(declared.default, name).toBeNull();
      expect(declared.type, name).toBe("string");
    }
  });

  it("admits no name of the other scheme on either light or dark key", () => {
    for (const [light, dark] of [
      ["theme.page_light", "theme.page_dark"],
      ["theme.code_light", "theme.code_dark"],
    ] as const) {
      const lightValues = new Set(key(light).values);

      expect(
        Arr.filter(key(dark).values, (value) => lightValues.has(value)),
        light,
      ).toEqual([]);
    }
  });

  it("classifies all four appearance keys as page-display", () => {
    expect(configClassOf("theme.page_light")).toBe("page-display");
    expect(configClassOf("theme.page_dark")).toBe("page-display");
    expect(configClassOf("theme.code_light")).toBe("page-display");
    expect(configClassOf("theme.code_dark")).toBe("page-display");
  });

  it("leaves the seven process keys in their class", () => {
    for (const configKey of [
      "export.footer",
      "export.format",
      "export.header",
      "export.margins",
      "export.page_size",
      "export.toc",
      "theme.print",
    ]) {
      expect(configClassOf(configKey), configKey).toBe("process");
    }
  });

  it("admits exactly the closed print pair and keeps its default and class", () => {
    const declared = key("theme.print");

    expect(declared.values).toEqual(["light", "dark"]);
    expect(declared.default).toBe("light");
    expect(declared.class).toBe("process");
  });

  it("renders one four-field message from a rejection", () => {
    const message = configurationErrorMessage({
      key: "scroll.mode",
      expected: "middle|top|relative",
      received: "diagonal",
      source: "g:mkdp_preview_options.sync_scroll_type",
    });

    expect(message).toBe(
      "invalid configuration: key scroll.mode, expected middle|top|relative, received diagonal, source g:mkdp_preview_options.sync_scroll_type",
    );
    expect(message).not.toContain("undefined");
    expect(CONFIG_ERROR_FORMAT).toContain("%s");
  });

  it("rejects a value outside a closed enumeration with the four fields", () => {
    const failure = validateConfigValue(
      "scroll.mode",
      "diagonal",
      "g:mkdp_preview_options.sync_scroll_type",
    );

    expect(failure).toEqual({
      key: "scroll.mode",
      expected: "middle|top|relative",
      received: "diagonal",
      source: "g:mkdp_preview_options.sync_scroll_type",
    });
    expect(validateConfigValue("scroll.mode", "top")).toBeNull();
  });

  it("rejects a wrong type and accepts a null for every key", () => {
    expect(validateConfigValue("preview.auto_start", "yes")?.expected).toBe("boolean");
    expect(validateConfigValue("server.port", "3000")?.expected).toBe("number");
    expect(validateConfigValue("preview.width", 42)?.received).toBe("42");
    expect(validateConfigValue("preview.width", true)?.received).toBe("true");
    expect(validateConfigValue("preview.filetypes", "markdown")?.expected).toBe("string-list");
    expect(validateConfigValue("preview.filetypes", ["markdown", 1])?.expected).toBe("string-list");
    expect(validateConfigValue("preview.width", null)).toBeNull();
    expect(validateConfigValue("server.port", null)).toBeNull();
  });

  it("rejects an unknown key", () => {
    expect(validateConfigValue("preview.invented", 1)?.key).toBe("preview.invented");
  });

  it("names a received number and boolean instead of nil", () => {
    expect(validateConfigValue("preview.width", 42)?.received).toBe("42");
    expect(validateConfigValue("preview.width", false)?.received).toBe("false");
  });
});
