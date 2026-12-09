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
import {
  debtsValid,
  divergencesValid,
  parseDebts,
  parseDivergences,
  parseScopeLines,
  scopeLinesValid,
} from "./divergences.ts";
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
      "root-axes",
      "content-clicks",
      "tooltip",
      "scroll-box",
      "image-fallback",
      "layer-placement",
      "layer-trigger",
      "layer-dismissal",
      "rail-keys",
      "rail-active",
      "sheet",
      "diagram-region",
    ]);
    // Eighteen roles, and the scan below pins the calls that exist today.
    expect(items).toHaveLength(18);
    // A role is a behaviour, never a rendered tree: nothing here takes nodes.
    for (const item of items) expect(Object.keys(item)).toEqual(["role", "purpose"]);
  });

  it("owns every direct DOM call in the ported sources", () => {
    const hits = imperativeCalls(portedSources());

    // The citable count: a lookup, two writes in `showNotice`, the content
    // click listener's status lookup, the tooltip's two attribute writes and
    // its revealed-node lookup, the trigger's two row lookups, the layer's two
    // focus lookups and its scroll lookup (two hits on one line), the trigger a
    // dismissal returns focus to, and the rail row's focus. The modal sheet
    // adds six: its close control's focus on open, the tab order's two edges
    // and their wrap, and the scroll lock's three reads and writes of the
    // root's inline overflow. `writeAxes` calls the page's own `applyView`, the
    // stored presets go through `Storage.setItem`, the heading scroll reuses
    // today's `scrollToHeading`, the sheet's return focus reuses
    // `focusSelector`, and every listener is added rather than touching the
    // tree, so none adds a hit here. The diagram region adds one: the element
    // constructor a painted line needs, because the source's `hidden` write is
    // the shared `paint.ts`'s and the scan only reads this subtree. The
    // export's announcement is the page's polite region now, written through
    // the atom, so it adds no call here.
    expect(hits).toHaveLength(29);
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
  const debtsSource = (): string =>
    readFileSync(path.join(repoRoot, "docs/effect-ui/divergence-debts.md"), "utf8");

  it("holds entries that each name a reason and a browser assertion", () => {
    const entries = parseDivergences(register());

    // Zero is the target, not a smell: slice 15e paid both signed entries. The
    // cap is a comment rather than an assertion, because `toHaveLength(0)` above
    // already refuses a new entry; the parsed cap would be a check that cannot
    // fail. Raising it is still a decision in the diff, next to this sentence.
    expect(entries).toHaveLength(0);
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

  it("keeps every unpaid absence in the debts file, with an owner, a fixture and a price", () => {
    const debts = parseDebts(debtsSource());

    // No debts and two scope lines: the count is a record, not a description.
    // All seven rows left this table when slice 15e paid them; a row that
    // returns without a decisions entry fails here.
    expect(debts).toHaveLength(0);
    expect(debtsValid(debts)).toEqual({ ok: true, entries: debts });
    // A debt names the slice that pays it; an unnamed owner is how a debt rots.
    for (const debt of debts) expect(debt.owner).toMatch(/^\d+/u);
    // A debt already in the register would be counted twice; the same holds
    // inside the file, so the ids are compared across both tables too.
    const registered = new Set(parseDivergences(register()).map((entry) => entry.id));
    for (const debt of debts) expect(registered.has(debt.id)).toBe(false);

    const scope = parseScopeLines(debtsSource());
    // No ruling outside the register either: slice 19 built the two features
    // the plan had ruled out, so the diagram region and the export sheet's
    // generation both left this table.
    expect(scope).toHaveLength(0);
    expect(scopeLinesValid(scope)).toEqual({ ok: true, entries: scope });
    // A scope line already in the register would record the same absence twice.
    for (const line of scope) expect(registered.has(line.id)).toBe(false);
    expect(new Set([...debts.map((debt) => debt.id), ...scope.map((line) => line.id)]).size).toBe(
      debts.length + scope.length,
    );
  });

  it("names a row whose column count changed", () => {
    const row = "| `x` | a | b | c | `expect(1).toBe(1)` | extra |";
    expect(() => parseDebts(`| a | b | c | d | e |\n${row}`)).toThrow(/6 cells/u);
    expect(() => parseScopeLines(`## Scope decisions\n| a | b | c | d | e |`)).toThrow(/5 cells/u);
  });

  it("fails a scope line that loses its ruling or its price", () => {
    const line = {
      id: "scope",
      differs: "one thing",
      scope: 'Out of Scope — "Diagrams in the ported arm"',
      assertion: 'expect(await portedPage.locator("[data-x]").count()).toBe(0)',
    };
    expect(scopeLinesValid([line])).toEqual({ ok: true, entries: [line] });
    expect(scopeLinesValid([{ ...line, scope: "" }])).toEqual({ ok: false, id: "scope" });
    expect(scopeLinesValid([{ ...line, assertion: "a sentence" }])).toEqual({
      ok: false,
      id: "scope",
    });
  });

  it("fails a debt that loses its owner, its fixture or its price", () => {
    const base = {
      id: "x",
      differs: "one thing",
      owner: "15 — chrome regions",
      fixture: "kitchen-sink.md",
      assertion: 'expect(await portedPage.locator("[data-x]").count()).toBe(0)',
    };

    expect(debtsValid([base])).toEqual({ ok: true, entries: [base] });
    expect(debtsValid([{ ...base, owner: "" }])).toEqual({
      ok: false,
      reason: "owner-missing",
      id: "x",
    });
    expect(debtsValid([{ ...base, fixture: "" }])).toEqual({
      ok: false,
      reason: "fixture-missing",
      id: "x",
    });
    expect(debtsValid([{ ...base, assertion: "" }])).toEqual({
      ok: false,
      reason: "assertion-missing",
      id: "x",
    });
    // A sentence about an assertion is not an assertion.
    expect(debtsValid([{ ...base, assertion: "hover the tooltip" }])).toEqual({
      ok: false,
      reason: "assertion-not-code",
      id: "x",
    });
  });

  it("fails an entry with a reason and no assertion", () => {
    const check = divergencesValid([
      { id: "no-assertion", area: "x", reason: "because", assertion: "", source: "a.spec.ts" },
    ]);

    expect(check).toEqual({ ok: false, reason: "assertion-missing", id: "no-assertion" });
  });
});
