// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
/**
 * The imperative-DOM role's evidence: one module owns every direct DOM call, its
 * roles are enumerable and counted, and a view that grows a call is reported by
 * file and line. The register and the core-complete proof are tested here too,
 * because both are preconditions a later slice reads.
 */
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Order, Record as Rec, Result, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";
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

/** The repository root, four directories above this file. */
const repoRoot = `${import.meta.dirname}/../../../..`;

/** Every page source: tests are not shipped, so they are not counted. */
const portedSources = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly { readonly file: string; readonly text: string }[],
  never,
  FileSystem.FileSystem | Path.Path
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entries = yield* fileSystem
    .readDirectory(import.meta.dirname, { recursive: true })
    .pipe(Effect.orDie);
  const names = Arr.filter(
    entries,
    (name) => Str.endsWith(name, ".ts") && !Str.endsWith(name, ".test.ts"),
  );
  const sources: { readonly file: string; readonly text: string }[] = [];
  for (const name of names) {
    sources.push({
      file: name,
      text: yield* fileSystem
        .readFileString(path.join(import.meta.dirname, name))
        .pipe(Effect.orDie),
    });
  }
  return sources;
});

/** One document under `docs/`, as the register reads it. */
const docOf = Effect.fnUntraced(function* (
  relative: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(`${repoRoot}/${relative}`).pipe(Effect.orDie);
});

describe("the imperative-DOM role", () => {
  it("is one module, and its roles are enumerable and counted", () => {
    const items = infrastructureItems();

    expect(Arr.map(items, (item) => item.role)).toEqual([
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
    for (const item of items) expect(Rec.keys(item)).toEqual(["role", "purpose"]);
  });

  it.effect("confines direct DOM calls to a named set of modules, file by file", () =>
    Effect.gen(function* () {
      const sources = yield* portedSources();
      const hits = imperativeCalls(sources);
      const byFile = new Map<string, number>();
      for (const hit of hits) byFile.set(hit.file, (byFile.get(hit.file) ?? 0) + 1);

      // The page touches the DOM in nine modules, and each one has a reason:
      // `infrastructure` is the imperative role, `content-actions` installs the
      // reading surface's clicks and fallbacks, `axes` and `boot-snippet` write
      // the boot attributes, `theme-sheets` swaps the head links, `placeholder`
      // and `scroll-anchor` resolve geometry, `outline-live` scrolls a heading
      // into place, and `diagram/paint` builds the region's own nodes. The map is
      // the evidence: a module that grows a call, or a new one that touches the
      // tree, changes a number here and is reviewed.
      expect(
        Rec.fromEntries(
          Arr.sort(
            [...byFile],
            Order.mapInput(Order.String, ([file]: readonly [string, number]) => file),
          ),
        ),
      ).toEqual({
        "axes.ts": 4,
        "boot-snippet.ts": 4,
        "content-actions.ts": 19,
        "diagram/paint.ts": 15,
        "infrastructure.ts": 29,
        "outline-live.ts": 4,
        "placeholder.ts": 4,
        "scroll-anchor.ts": 1,
        "theme-sheets.ts": 9,
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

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
  const registerOf = (): Effect.Effect<string, never, FileSystem.FileSystem> =>
    docOf("docs/effect-ui/divergences.md");
  const debtsSourceOf = (): Effect.Effect<string, never, FileSystem.FileSystem> =>
    docOf("docs/effect-ui/divergence-debts.md");

  it.effect("holds entries that each name a reason and a browser assertion", () =>
    Effect.gen(function* () {
      const register = yield* registerOf();
      const entries = parseDivergences(register);

      // Zero is the target, not a smell: slice 15e paid both signed entries. The
      // cap is a comment rather than an assertion, because `toHaveLength(0)` above
      // already refuses a new entry; the parsed cap would be a check that cannot
      // fail. Raising it is still a decision in the diff, next to this sentence.
      expect(entries).toHaveLength(0);
      expect(divergencesValid(entries)).toEqual(Result.succeed(entries));
      for (const entry of entries) {
        expect(entry.source).toMatch(/^e2e\/[a-z-]+\.spec\.ts$/u);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("transcribes every entry's assertion into its named suite", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const register = yield* registerOf();
      const entries = parseDivergences(register);

      for (const entry of entries) {
        const source = yield* fileSystem
          .readFileString(`${repoRoot}/packages/app/${entry.source}`)
          .pipe(Effect.orDie);
        const spelling = (text: string): string => Str.replaceAll(text, /\s+/gu, "");
        expect(spelling(source), `${entry.source} asserts ${entry.assertion}`).toContain(
          spelling(entry.assertion),
        );
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect(
    "keeps every unpaid absence in the debts file, with an owner, a fixture and a price",
    () =>
      Effect.gen(function* () {
        const debtsSource = yield* debtsSourceOf();
        const debts = parseDebts(debtsSource);

        // No debts and two scope lines: the count is a record, not a description.
        // All seven rows left this table when slice 15e paid them; a row that
        // returns without a decisions entry fails here.
        expect(debts).toHaveLength(0);
        expect(debtsValid(debts)).toEqual(Result.succeed(debts));
        // A debt names the slice that pays it; an unnamed owner is how a debt rots.
        for (const debt of debts) expect(debt.owner).toMatch(/^\d+/u);
        // A debt already in the register would be counted twice; the same holds
        // inside the file, so the ids are compared across both tables too.
        const register = yield* registerOf();
        const registered = new Set(Arr.map(parseDivergences(register), (entry) => entry.id));
        for (const debt of debts) expect(registered.has(debt.id)).toBe(false);

        const scope = parseScopeLines(debtsSource);
        // No ruling outside the register either: slice 19 built the two features
        // the plan had ruled out, so the diagram region and the export sheet's
        // generation both left this table.
        expect(scope).toHaveLength(0);
        expect(scopeLinesValid(scope)).toEqual(Result.succeed(scope));
        // A scope line already in the register would record the same absence twice.
        for (const line of scope) expect(registered.has(line.id)).toBe(false);
        expect(
          new Set([...Arr.map(debts, (debt) => debt.id), ...Arr.map(scope, (line) => line.id)])
            .size,
        ).toBe(debts.length + scope.length);
      }).pipe(Effect.provide(PlatformTestLayer)),
  );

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
    expect(scopeLinesValid([line])).toEqual(Result.succeed([line]));
    expect(scopeLinesValid([{ ...line, scope: "" }])).toEqual(Result.fail({ id: "scope" }));
    expect(scopeLinesValid([{ ...line, assertion: "a sentence" }])).toEqual(
      Result.fail({ id: "scope" }),
    );
  });

  it("fails a debt that loses its owner, its fixture or its price", () => {
    const base = {
      id: "x",
      differs: "one thing",
      owner: "15 — chrome regions",
      fixture: "kitchen-sink.md",
      assertion: 'expect(await portedPage.locator("[data-x]").count()).toBe(0)',
    };

    expect(debtsValid([base])).toEqual(Result.succeed([base]));
    expect(debtsValid([{ ...base, owner: "" }])).toEqual(
      Result.fail({ reason: "owner-missing", id: "x" }),
    );
    expect(debtsValid([{ ...base, fixture: "" }])).toEqual(
      Result.fail({ reason: "fixture-missing", id: "x" }),
    );
    expect(debtsValid([{ ...base, assertion: "" }])).toEqual(
      Result.fail({ reason: "assertion-missing", id: "x" }),
    );
    // A sentence about an assertion is not an assertion.
    expect(debtsValid([{ ...base, assertion: "hover the tooltip" }])).toEqual(
      Result.fail({ reason: "assertion-not-code", id: "x" }),
    );
  });

  it("fails an entry with a reason and no assertion", () => {
    const check = divergencesValid([
      { id: "no-assertion", area: "x", reason: "because", assertion: "", source: "a.spec.ts" },
    ]);

    expect(check).toEqual(Result.fail({ reason: "assertion-missing", id: "no-assertion" }));
  });
});
