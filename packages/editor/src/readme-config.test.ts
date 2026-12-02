import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { configKeys } from "@mdv/core/config";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const readme = readFileSync(path.join(packageRoot, "README.md"), "utf8");

type Cell = {
  readonly setupPath: string;
  readonly variable: string;
  readonly values: readonly string[];
  readonly fallback: string;
};

/** One row of the README's configuration table, as a copy-paste reader sees it. */
const cells = (line: string): Cell => {
  const parts = line.split("|").map((part) => part.trim());
  const unquote = (cell: string): string => cell.replaceAll("`", "");
  return {
    setupPath: unquote(parts[1] ?? ""),
    variable: unquote(parts[2] ?? ""),
    values: [...(parts[3] ?? "").matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? ""),
    fallback: unquote(parts[4] ?? ""),
  };
};

const documented = readme
  .split("\n")
  .filter((line) => /^\| `(?:theme|preview|export)\./u.test(line))
  .map(cells);

const declared = new Map(configKeys().map((key) => [key.name, key]));

describe("the README's configuration table", () => {
  it("documents at least the appearance and export keys", () => {
    expect(documented.length).toBeGreaterThanOrEqual(10);
    for (const name of [
      "theme.mode",
      "theme.page_light",
      "theme.page_dark",
      "theme.code_light",
      "theme.code_dark",
      "export.format",
    ]) {
      expect(documented.map((cell) => cell.setupPath)).toContain(name);
    }
  });

  it("names a variable and a key that both exist", () => {
    for (const cell of documented) {
      const key = declared.get(cell.setupPath);
      expect(key, cell.setupPath).toBeDefined();
      expect(key?.vimName, cell.setupPath).toBe(cell.variable);
    }
  });

  it("lists the admitted names exactly, so a reader cannot copy a refused one", () => {
    for (const cell of documented) {
      const values = declared.get(cell.setupPath)?.values ?? [];
      if (values.length === 0) continue;
      expect(cell.values, cell.setupPath).toEqual([...values]);
    }
  });

  it("states the declared default wherever the table states one", () => {
    for (const cell of documented) {
      const key = declared.get(cell.setupPath);
      const declaredDefault = key?.default;
      const spelled = typeof declaredDefault === "string" ? declaredDefault : null;
      if (cell.fallback === "" || cell.fallback.includes(" ")) continue;
      expect(cell.fallback, cell.setupPath).toBe(spelled ?? String(declaredDefault));
    }
  });
});
