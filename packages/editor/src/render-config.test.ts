import { Array as Arr, Option, String as Str, pipe } from "effect";
import { describe, expect, it } from "vitest";

import { CONFIG_ERROR_FORMAT, configKeys } from "@mdv/core/config";
import { themeNames } from "@mdv/core/theme";

import { jsonTextOf } from "@mdv/core/json-text";
import { renderConfig } from "./render-config.ts";

const namesIn = (source: string, pattern: RegExp): readonly string[] =>
  Arr.map([...Str.matchAll(source, pattern)], (match) => match[1] ?? "");

const rendered = renderConfig();

describe("rendered configuration tables", () => {
  it("renders the same key set, defaults, aliases, Vim names and classes for both languages", () => {
    expect(Arr.map(rendered.rows, (row) => row.name)).toEqual(
      Arr.map(configKeys(), (entry) => entry.name),
    );

    const luaNames = namesIn(rendered.nvim.source, /[,{] name = "([^"]+)"/g);
    const vimNames = namesIn(rendered.vim.source, /'name': '([^']+)'/g);

    expect(luaNames).toEqual(Arr.map(rendered.rows, (row) => row.name));
    expect(vimNames).toEqual(luaNames);

    for (const row of rendered.rows) {
      expect(rendered.nvim.source).toContain(`vim_name = "${row.vimName}"`);
      expect(rendered.vim.source).toContain(`'vim_name': '${row.vimName}'`);
      expect(rendered.nvim.source).toContain(`default_kind = "${row.defaultKind}"`);
      expect(rendered.vim.source).toContain(`'default_kind': '${row.defaultKind}'`);
      expect(rendered.nvim.source).toContain(
        row.alias === null ? "alias = nil" : `alias = "${row.alias}"`,
      );
      expect(rendered.vim.source).toContain(
        row.alias === null ? "'alias': v:null" : `'alias': '${row.alias}'`,
      );
      expect(rendered.nvim.source).toContain(
        row.class === null ? "class = nil" : `class = "${row.class}"`,
      );
      expect(rendered.vim.source).toContain(
        row.class === null ? "'class': v:null" : `'class': '${row.class}'`,
      );
    }
  });

  it("carries a scheme-scoped values list for every appearance key", () => {
    const rowOf = (name: string) => {
      const row = Option.getOrUndefined(
        Arr.findFirst(rendered.rows, (entry) => entry.name === name),
      );
      if (row === undefined) throw new Error(`no rendered row ${name}`);
      return row;
    };
    const expected = [
      ["theme.page_light", "page", "light"],
      ["theme.page_dark", "page", "dark"],
      ["theme.code_light", "code", "light"],
      ["theme.code_dark", "code", "dark"],
    ] as const;

    for (const [name, axis, scheme] of expected) {
      const values = rowOf(name).values;

      expect(values, name).toEqual(themeNames(axis, scheme));
      expect(values.length, name).toBeGreaterThan(0);
      expect(rendered.nvim.source, name).toContain(
        `values = { ${pipe(
          values,
          Arr.map((value) => `"${value}"`),
          Arr.join(", "),
        )} }`,
      );
      expect(rendered.vim.source, name).toContain(
        `'values': [${pipe(
          values,
          Arr.map((value) => `'${value}'`),
          Arr.join(", "),
        )}]`,
      );
    }

    expect(new Set(rowOf("theme.page_light").values)).not.toEqual(
      new Set(rowOf("theme.page_dark").values),
    );
    expect(new Set(rowOf("theme.code_light").values)).not.toEqual(
      new Set(rowOf("theme.code_dark").values),
    );
    expect(rowOf("theme.print").values).toEqual(["light", "dark"]);
  });

  it("carries one identical error format string", () => {
    expect(rendered.errorFormat).toBe(CONFIG_ERROR_FORMAT);
    expect(rendered.nvim.source).toContain(
      `M.error_format = ${jsonTextOf(CONFIG_ERROR_FORMAT) ?? ""}`,
    );
    expect(rendered.vim.source).toContain(`'error_format': '${CONFIG_ERROR_FORMAT}'`);
  });

  it("renders deterministically from two calls", () => {
    const again = renderConfig();

    expect(again.nvim.source).toBe(rendered.nvim.source);
    expect(again.vim.source).toBe(rendered.vim.source);
    expect(again.rows).toEqual(rendered.rows);
  });

  it("names the generated files", () => {
    expect(rendered.nvim.file).toBe("nvim/lua/markdown_viewer/generated/config.lua");
    expect(rendered.vim.file).toBe("vim/autoload/markdown_viewer/generated/config.vim");
  });
});
