// @effect-diagnostics unstableApiUsage:off
// effect/reactivity is @stability unstable API: one batch writes the page's state.
/**
 * The ingest edge's evidence: a session resolves its appearance through the
 * environment and writes it in the fold's batch, and both marks are written at
 * the edge, fold first.
 */
import { AtomRegistry } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import type {
  BlockId,
  ServerMessage,
  SessionMessage,
  SnapshotMessage,
  WireBlock,
} from "@mdv/core/protocol";

import { requestExport } from "../store.ts";
import { appearanceAtom, documentAtom, sessionAtom, writeAppearance } from "./atoms.ts";
import { ingest } from "./ingest.ts";
import { memoryStorage } from "./test-environment.ts";

const wireBlock = (id: string): WireBlock => ({
  id: id as BlockId,
  hash: `hash-${id}`,
  kind: "paragraph",
  range: { startLine: 1, endLine: 1 },
  hast: [
    { type: "element", tagName: "p", properties: {}, children: [{ type: "text", value: "hi" }] },
  ],
});

const snapshot: SnapshotMessage = {
  _tag: "snapshot",
  seq: 1,
  title: "Doc",
  blocks: [wireBlock("b1")],
};

const session = (overrides: Partial<SessionMessage> = {}): SessionMessage => ({
  _tag: "session",
  fileName: "notes.md",
  title: "Doc",
  showFileName: false,
  width: "640px",
  fontSize: "16px",
  markdownCss: null,
  codeCss: null,
  scrollMode: "middle",
  smoothScroll: true,
  themeMode: "light",
  pageThemeLight: "mdv-light",
  pageThemeDark: "mdv-dark",
  codeThemeLight: "github-light",
  codeThemeDark: "dark-plus",
  diagnostics: "summary",
  ...overrides,
});

const depsOf = (registry: AtomRegistry.AtomRegistry = AtomRegistry.make()) => {
  const storage = memoryStorage();
  return {
    storage,
    deps: {
      registry,
      environment: {
        storage,
        persistent: memoryStorage(),
        matchMedia: () => ({ matches: false }),
      },
      captureAnchor: () => {},
    },
  };
};

describe("the ingest edge", () => {
  it("resolves a session's appearance through the environment and writes it with the document", () => {
    const registry = AtomRegistry.make();
    const { deps, storage } = depsOf(registry);

    ingest(deps, snapshot);
    ingest(deps, session());

    // The session's configured pair wins, because nothing is stored for the slot.
    expect(registry.get(sessionAtom)?.fileName).toBe("notes.md");
    expect(registry.get(appearanceAtom)).toEqual({
      slots: { light: "mdv-light", dark: "mdv-dark" },
      code: { light: "github-light", dark: "dark-plus" },
      colorMode: "light",
      pageTheme: "mdv-light",
    });
    // The double records only the writes today's page makes: resolving is a read.
    expect(storage.writes).toEqual([]);
  });

  it("stops writing an appearance once a session is no longer the message", () => {
    const registry = AtomRegistry.make();
    const { deps } = depsOf(registry);
    const seeded = {
      slots: { light: "mdv-light", dark: "mdv-dark" },
      code: { light: "light-plus", dark: "dark-plus" },
      colorMode: "dark" as const,
      pageTheme: "mdv-dark",
    };
    writeAppearance(registry, seeded);

    ingest(deps, snapshot);

    expect(registry.get(appearanceAtom)).toBe(seeded);
  });

  it("writes the fold mark before the patch mark, both after the batch", () => {
    const registry = AtomRegistry.make();
    const { deps } = depsOf(registry);
    const marks: string[] = [];
    const record = (name: string): void => {
      marks.push(name);
    };
    const previous = performance.getEntriesByName("preview:patch").length;
    const original = performance.mark.bind(performance);
    const spy = (name: string): ReturnType<typeof performance.mark> => {
      if (name === "preview:fold" || name === "preview:patch") record(name);
      return original(name);
    };
    performance.mark = spy as typeof performance.mark;
    try {
      marks.length = 0;
      ingest(deps, snapshot);
    } finally {
      performance.mark = original as typeof performance.mark;
    }

    expect(marks).toEqual(["preview:fold", "preview:patch"]);
    const folds = performance.getEntriesByName("preview:fold");
    const patches = performance.getEntriesByName("preview:patch");
    expect(patches.length).toBe(previous + 1);
    expect(folds.at(-1)?.startTime ?? -1).toBeGreaterThanOrEqual(0);
    expect(patches.at(-1)?.startTime ?? -1).toBeGreaterThanOrEqual(folds.at(-1)?.startTime ?? 0);
    expect(patches.at(-1)?.startTime ?? 0).toBeGreaterThan(0);
  });

  it("keeps the client's own transition when the next frame folds over it", () => {
    const registry = AtomRegistry.make();
    const { deps } = depsOf(registry);
    ingest(deps, snapshot);
    // The sheet's press records an export request that no server frame carries.
    registry.set(documentAtom, requestExport(registry.get(documentAtom)));

    const progress: ServerMessage = { _tag: "exportProgress", stage: "build", fraction: 0.4 };
    const after = ingest(deps, progress);

    // The graph is the only copy, so the fold cannot drop the request.
    expect(after.export.pending).toBe("pdf");
    expect(after.export.progress?.fraction).toBe(0.4);
    expect(registry.get(documentAtom)).toBe(after);
  });

  it("marks a session's fold and patch like any other message", () => {
    const registry = AtomRegistry.make();
    const { deps } = depsOf(registry);
    const before = performance.getEntriesByName("preview:patch").length;

    const message: ServerMessage = session();
    ingest(deps, message);

    expect(performance.getEntriesByName("preview:patch").length).toBe(before + 1);
  });
});
