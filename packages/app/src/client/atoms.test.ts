// @effect-diagnostics unstableApiUsage:off
// effect/reactivity is @stability unstable API: the atom graph is the page's state.
/**
 * The atom graph's evidence: one fold at the edge, one batch per message, and a
 * derived atom that keeps its value object when its inputs did not move.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Array as Arr, Option, String as Str } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import {
  MENTION_ATTR_KIND,
  MENTION_ATTR_REASON,
  MENTION_ATTR_SOURCE,
  type BlockId,
  type PatchMessage,
  type SessionMessage,
  type SnapshotMessage,
  type WireBlock,
} from "@mdv/core/protocol";

import { documentAtom, identityAtom, issuesAtom, outlineAtom } from "./atoms.ts";
import { ingest, type IngestDeps } from "./ingest.ts";
import { environmentStub } from "./test-environment.ts";

const here = fileURLToPath(new URL(".", import.meta.url));

const blockOf = (id: string, tagName: string, text: string): WireBlock => ({
  id: id as BlockId,
  hash: `hash-${id}`,
  kind: Str.startsWith(tagName, "h") ? "heading" : "paragraph",
  range: { startLine: 1, endLine: 1 },
  hast: [
    {
      type: "element",
      tagName,
      properties: Str.startsWith(id, "h") ? { id } : {},
      children: [{ type: "text", value: text }],
    },
  ],
});

/** A paragraph carrying one mention diagnostic, at the given scope. */
const mentionBlock = (id: string, reason: string, kind = "user", source = "@a"): WireBlock => ({
  id: id as BlockId,
  hash: `hash-${id}`,
  kind: "paragraph",
  range: { startLine: 1, endLine: 1 },
  hast: [
    {
      type: "element",
      tagName: "p",
      properties: {
        [MENTION_ATTR_REASON]: reason,
        [MENTION_ATTR_KIND]: kind,
        [MENTION_ATTR_SOURCE]: source,
      },
      children: [{ type: "text", value: "hello" }],
    },
  ],
});

const snapshotOf = (blocks: readonly WireBlock[]): SnapshotMessage => ({
  _tag: "snapshot",
  seq: 1,
  title: "Reading",
  blocks,
});

const patchOf = (seq: number, upserts: readonly WireBlock[]): PatchMessage => ({
  _tag: "patch",
  seq,
  title: "Reading",
  upserts,
  removed: [],
});

const sessionOf = (overrides: Partial<SessionMessage> = {}): SessionMessage => ({
  _tag: "session",
  fileName: "notes.md",
  title: "Reading",
  showFileName: false,
  width: "640px",
  fontSize: "16px",
  markdownCss: null,
  codeCss: null,
  scrollMode: "middle",
  smoothScroll: true,
  themeMode: "dark",
  ...overrides,
});

const depsOf = (registry: AtomRegistry.AtomRegistry = AtomRegistry.make()): IngestDeps => ({
  registry,
  environment: environmentStub(),
  captureAnchor: () => {},
});

/** Every source under the effect page, as the writer scan reads them. */
const sourcesUnder = (dir: string): readonly { readonly file: string; readonly text: string }[] => {
  const entries = readdirSync(dir, { withFileTypes: true });
  const sources: { file: string; text: string }[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      sources.push(...sourcesUnder(full));
      continue;
    }
    if (!Str.endsWith(entry.name, ".ts") && !Str.endsWith(entry.name, ".tsx")) continue;
    if (Str.endsWith(entry.name, ".test.ts") || Str.endsWith(entry.name, ".test.tsx")) continue;
    sources.push({ file: full, text: readFileSync(full, "utf8") });
  }
  return sources;
};

describe("the atom graph's writers", () => {
  it("names one mutation function per atom and keeps every writer used", () => {
    const atoms = readFileSync(path.join(here, "atoms.ts"), "utf8");
    const writers = Arr.map(
      [...Str.matchAll(atoms, /export const (write[A-Za-z]+)/gu)],
      (match) => match[1],
    );
    expect(writers.length).toBeGreaterThan(0);

    const sources = Arr.filter(
      sourcesUnder(here),
      ({ file }) => path.basename(file) !== "atoms.ts",
    );
    for (const writer of writers) {
      const used = Arr.some(sources, ({ text }) => new RegExp(`\\b${writer}\\b`, "u").test(text));
      expect(used, `${writer} has no caller`).toBe(true);
    }
  });

  it("sets no atom outside its own module", () => {
    for (const { file, text } of sourcesUnder(here)) {
      if (path.basename(file) === "atoms.ts") continue;
      // A region writes through the shared key's `set`, never the registry.
      expect(text, path.relative(here, file)).not.toMatch(/registry\.set\(/u);
      expect(text, path.relative(here, file)).not.toMatch(/Atom\.set\(/u);
    }
  });
});

describe("the atom graph", () => {
  it("keeps the same document object and writes nothing for a stale message", () => {
    const deps = depsOf();
    ingest(deps, snapshotOf([blockOf("b1", "h2", "Reading")]));
    const before = deps.registry.get(documentAtom);
    const listener = (): void => {
      throw new Error("a stale message notified a reader");
    };
    deps.registry.subscribe(documentAtom, listener);

    ingest(deps, patchOf(0, [blockOf("b1", "h2", "Stale")]));

    expect(deps.registry.get(documentAtom)).toBe(before);
  });

  it("writes the document atom and notifies its readers once per message", () => {
    const deps = depsOf();
    const documentListener = { count: 0 };
    const identityListener = { count: 0 };
    deps.registry.subscribe(documentAtom, () => {
      documentListener.count += 1;
    });
    deps.registry.subscribe(identityAtom, () => {
      identityListener.count += 1;
    });

    ingest(deps, snapshotOf([blockOf("b1", "h2", "Reading")]));

    expect(deps.registry.get(documentAtom).order).toHaveLength(1);
    // One batch: the derived atom recomputes once, not once per write.
    expect(documentListener.count).toBe(1);
    expect(identityListener.count).toBe(1);
  });

  it("keeps the derived value objects when a patch moves no heading and no issue", () => {
    const deps = depsOf();
    ingest(deps, snapshotOf([blockOf("h1", "h2", "Reading"), blockOf("b2", "p", "first")]));
    const issues = deps.registry.get(issuesAtom);
    const outline = deps.registry.get(outlineAtom);
    const identity = deps.registry.get(identityAtom);

    ingest(deps, patchOf(2, [blockOf("b2", "p", "second")]));

    expect(deps.registry.get(documentAtom).order).toHaveLength(2);
    expect(deps.registry.get(issuesAtom)).toBe(issues);
    expect(deps.registry.get(outlineAtom)).toBe(outline);
    expect(deps.registry.get(identityAtom)).toBe(identity);
  });

  it("re-derives exactly the derived atoms a session's level moves", () => {
    const deps = depsOf();
    ingest(deps, snapshotOf([mentionBlock("m1", "credentials_missing", "user", "@a")]));
    const issues = deps.registry.get(issuesAtom);
    const outline = deps.registry.get(outlineAtom);
    const identity = deps.registry.get(identityAtom);

    // The default level is `summary`: the count moves, the named identity does not.
    ingest(deps, sessionOf({ diagnostics: "full" }));

    expect(deps.registry.get(issuesAtom)).not.toBe(issues);
    expect(deps.registry.get(issuesAtom).total).toBe(1);
    expect(deps.registry.get(outlineAtom)).toBe(outline);
    expect(deps.registry.get(identityAtom)).toBe(identity);
  });

  it("moves the identity when the document's title moves, without a session change", () => {
    const deps = depsOf();
    ingest(deps, snapshotOf([blockOf("b1", "h2", "Reading")]));
    const before = deps.registry.get(identityAtom);

    ingest(deps, { ...snapshotOf([blockOf("b1", "h2", "Reading")]), seq: 2, title: "Renamed" });

    const after = deps.registry.get(identityAtom);
    expect(after).not.toBe(before);
    expect(after.heading).toBe("Renamed");
  });

  it("folds with the shared reducer, imported rather than copied", () => {
    const source = readFileSync(path.join(here, "ingest.ts"), "utf8");

    expect(source).toContain('import { applyServerMessage, type PreviewState } from "./store.ts"');
    // One fold: the edge defines no reducer of its own.
    expect(source).not.toMatch(/const applyServerMessage/u);
    expect(Option.getOrUndefined(Str.match(source, /applyServerMessage\(/gu))).toHaveLength(1);
  });
});
