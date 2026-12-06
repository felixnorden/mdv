// @effect-diagnostics asyncFunction:off
/**
 * The imperative-DOM role's evidence: one module owns every direct DOM call, its
 * roles are enumerable and counted, and a view that grows a call is reported by
 * file and line. The register and the core-complete proof are tested here too,
 * because both are preconditions a later slice reads.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { coreComplete, selectedSurface, surfacesLanded } from "./core-complete.ts";
import { divergencesValid, parseDivergences } from "./divergences.ts";
import { imperativeCalls, infrastructureItems } from "./infrastructure.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = path.resolve(here, "../../../../..");

/** Every ported production source: tests are not shipped, so they are not counted. */
const portedSources = (): readonly { readonly file: string; readonly text: string }[] =>
  readdirSync(here, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => ({ file: name, text: readFileSync(path.join(here, name), "utf8") }));

describe("the imperative-DOM role", () => {
  it("is one module, and its roles are enumerable and counted", () => {
    const items = infrastructureItems();

    expect(items.map((item) => item.role)).toEqual([
      "focus",
      "scroll",
      "inert",
      "theme-link",
      "clipboard",
      "gate-chrome",
    ]);
    // Six roles, and the scan below pins the calls that exist today.
    expect(items).toHaveLength(6);
    // A role is a behaviour, never a rendered tree: nothing here takes nodes.
    for (const item of items) expect(Object.keys(item)).toEqual(["role", "purpose"]);
  });

  it("owns every direct DOM call in the ported sources", () => {
    const hits = imperativeCalls(portedSources());

    // The citable count: a lookup and two writes, in `byId` and `showNotice`.
    expect(hits).toHaveLength(3);
    for (const hit of hits) {
      expect(hit.file, `${hit.file}:${String(hit.line)} ${hit.call}`).toBe("infrastructure.ts");
    }
  });

  it("reports a view that grows a call, by file and line", () => {
    const hits = imperativeCalls([
      { file: "view/frame.ts", text: "line one\n  element.focus();\n" },
    ]);

    expect(hits).toEqual([{ file: "view/frame.ts", line: 2, call: "element.focus();" }]);
  });
});

describe("the core-complete proof", () => {
  const core = {
    shell: true,
    surface: true,
    blocks: 0,
    rail: false,
    chrome: false,
    exportSheet: false,
  } as const;

  it("reads a page with no surface landed as a complete core", () => {
    expect(coreComplete(core)).toEqual({ complete: true, surfaces: [] });
    expect(selectedSurface(core)).toBeNull();
  });

  it("names the surfaces the page paints, in register order", () => {
    expect(coreComplete({ ...core, blocks: 2 })).toEqual({
      complete: true,
      surfaces: ["block-list"],
    });
    expect(surfacesLanded({ ...core, blocks: 2, rail: true, chrome: true })).toEqual([
      "block-list",
      "outline-rail",
      "chrome",
    ]);
  });

  it("reports an incomplete core when the shell or the reading surface is missing", () => {
    // The two facts a page cannot fake: without them nothing is mounted.
    expect(coreComplete({ ...core, shell: false, blocks: 3 })).toEqual({
      complete: false,
      surfaces: [],
    });
    expect(coreComplete({ ...core, surface: false }).complete).toBe(false);
    expect(selectedSurface({ ...core, shell: false, rail: true })).toBeNull();
  });

  it("claims no surface without a fact behind it", () => {
    expect(coreComplete({ ...core, exportSheet: true }).surfaces).toEqual(["export-sheet"]);
  });
});

describe("the divergence register", () => {
  const register = (): string =>
    readFileSync(path.join(repoRoot, "docs/effect-ui/divergences.md"), "utf8");

  it("holds entries that each name a reason and a browser assertion", () => {
    const entries = parseDivergences(register());

    expect(entries.length).toBeGreaterThan(0);
    expect(divergencesValid(entries)).toEqual({ ok: true, entries });
    for (const entry of entries) {
      expect(entry.source).toMatch(/^e2e-effect\/[a-z-]+\.spec\.ts$/u);
    }
  });

  it("transcribes every entry's assertion into its named suite", () => {
    const entries = parseDivergences(register());

    for (const entry of entries) {
      const source = readFileSync(path.join(repoRoot, "packages/app", entry.source), "utf8");
      const spelling = (text: string): string => text.replaceAll(/\s+/gu, "");
      expect(spelling(source), `${entry.source} asserts ${entry.assertion}`).toContain(
        spelling(entry.assertion),
      );
    }
  });

  it("fails an entry with a reason and no assertion", () => {
    const check = divergencesValid([
      { id: "no-assertion", area: "x", reason: "because", assertion: "", source: "a.spec.ts" },
    ]);

    expect(check).toEqual({ ok: false, reason: "assertion-missing", id: "no-assertion" });
  });
});
