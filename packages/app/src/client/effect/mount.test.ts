// @effect-diagnostics asyncFunction:off
/**
 * The bridge's evidence, with no browser: the Model's derivation, the re-drive
 * that keeps one mount, and the contract's transcription from the browser
 * assertions. The design scans live in `src/client/design-system.test.ts`.
 */
import type { SessionMessage } from "@mdv/core/protocol";
import { Effect, Exit, Scope } from "effect";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import type { AppearanceSeed } from "../../appearance-seed.ts";
import { initModel, type FrameProps } from "./model.ts";
import { FrameMessage, drive, mountFrame, type FrameRoot } from "./mount.ts";
import { initPortModel, withMessage } from "./update.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = path.resolve(here, "../../../../..");
const a11yDir = path.join(repoRoot, "packages/app/e2e-a11y");

const seedServed: AppearanceSeed = {
  mode: "dark",
  page: { light: "github-light", dark: "github-dark" },
  code: { light: "light-plus", dark: "dark-plus" },
};

/** A session frame with the fields the frame reads, and nothing else. */
const sessionOf = (title: string | null): SessionMessage => ({
  _tag: "session",
  fileName: "notes.md",
  title,
  showFileName: false,
  width: "640px",
  fontSize: "16px",
  markdownCss: null,
  codeCss: null,
  scrollMode: "middle",
  smoothScroll: true,
  themeMode: "dark",
});

/**
 * Makes the page's ambient surfaces throw while `run` runs: a Model that read
 * the clock, the DOM or a storage would fail here instead of drifting silently.
 */
const withoutAmbient = <A>(run: () => A): A => {
  const names = ["document", "sessionStorage", "localStorage"] as const;
  const saved = names.map(
    (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  );
  const clock = vi.spyOn(Date, "now").mockImplementation(() => {
    throw new Error("the Model read Date.now");
  });

  for (const name of names) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get: () => {
        throw new Error(`the Model read ${name}`);
      },
    });
  }

  try {
    return run();
  } finally {
    clock.mockRestore();
    for (const [name, descriptor] of saved) {
      if (descriptor === undefined) delete (globalThis as Record<string, unknown>)[name];
      else Object.defineProperty(globalThis, name, descriptor);
    }
  }
};

/** A container that records any write, so a remount could not pass unseen. */
const containerDouble = (): { readonly container: Element; readonly writes: string[] } => {
  const writes: string[] = [];
  const container = {
    replaceChildren: () => {
      writes.push("replaceChildren");
    },
    append: () => {
      writes.push("append");
    },
    set textContent(value: string) {
      writes.push(`textContent=${value}`);
    },
  } as unknown as Element;
  return { container, writes };
};

/** The mounted root, recorded: what a second mount would have to replace. */
const rootDouble = (): {
  readonly root: FrameRoot;
  readonly props: FrameProps[];
  readonly sent: FrameMessage[];
} => {
  const props: FrameProps[] = [];
  const sent: FrameMessage[] = [];
  return {
    props,
    sent,
    root: {
      path: "/PreviewFrame",
      session: "mount-test",
      model: () => undefined,
      send: (message) => {
        sent.push(message);
      },
      setProps: (next) => {
        props.push(next);
      },
      adopted: Effect.void,
    },
  };
};

describe("initModel", () => {
  it("gives the same Model twice for the same seed and session, reading nothing ambient", () => {
    const props: FrameProps = { seed: seedServed, session: sessionOf("Reading"), mode: "light" };

    const [first, second] = withoutAmbient(() => [initModel(props), initModel(props)]);

    expect(second).toEqual(first);
    // The seed wins the appearance it carries, because the page already painted
    // it, and the session fills what a seedless page cannot know.
    expect(first.appearance).toEqual(seedServed);
    expect(first.identity).toEqual({ title: "Reading", heading: "Reading", fileName: null });
    expect(first.states).toEqual({
      chrome: "none",
      exporting: false,
      mode: "light",
      lineNumbers: false,
      outline: false,
    });
  });

  it("derives the appearance from the session when no seed was served", () => {
    const model = withoutAmbient(() =>
      initModel({ seed: null, session: sessionOf(null), mode: "light" }),
    );

    // A session's configured modes, its theme slots, and its hidden file line.
    expect(model.appearance.mode).toBe("dark");
    expect(model.appearance.page).toEqual({ light: null, dark: null });
    // With no title the heading falls back to the file name, as it does today.
    expect(model.identity).toEqual({ title: "notes.md", heading: "notes.md", fileName: null });
  });
});

describe("drive", () => {
  it("re-drives one mount with one message, and never replaces the container", () => {
    const container = containerDouble();
    const recorder = rootDouble();
    const mounts: Array<{ readonly props: FrameProps; readonly container: Element }> = [];
    const first: FrameProps = { seed: null, session: null, mode: "light" };
    const next: FrameProps = { seed: null, session: sessionOf("Reading"), mode: "light" };
    const scope = Scope.makeUnsafe();

    const root = mountFrame({
      container: container.container,
      props: first,
      mount: (props, target) => {
        mounts.push({ props, container: target });
        return Effect.succeed(recorder.root);
      },
    }).pipe(Scope.provide(scope), Effect.runSync);

    drive(root, next.session);
    Effect.runSync(Scope.close(scope, Exit.void));

    expect(mounts).toHaveLength(1);
    expect(mounts[0]?.props).toBe(first);
    // The same node, handed to the one mount that happened.
    expect(mounts[0]?.container).toBe(container.container);
    // No `setProps`: the props never change after mount, so the session travels
    // in the message and no second render is spent on the same fact.
    expect(recorder.props).toEqual([]);
    expect(recorder.sent).toEqual([FrameMessage.Received({ message: next.session })]);
    expect(container.writes).toEqual([]);
  });
});

type ContractEntry = {
  readonly region: string;
  readonly selector: string;
  readonly expectation: string;
  readonly assertion: string;
  readonly source: string;
};

const CELLS = 5;

/**
 * The committed contract, row by row. A row names the file its assertion lives
 * in and quotes that assertion, so the entry can only repeat what a suite
 * already asserts.
 */
export const contractEntries = (markdown: string): readonly ContractEntry[] =>
  markdown
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim().replaceAll("`", "")),
    )
    .filter((cells) => cells.every((cell) => !/^-+$/u.test(cell)))
    .filter((cells) => cells[0] !== "region")
    .map((cells) => {
      if (cells.length !== CELLS) {
        throw new Error(`a contract row has ${String(cells.length)} cells: ${cells.join(" | ")}`);
      }
      const [region, selector, expectation, assertion, source] = cells as [
        string,
        string,
        string,
        string,
        string,
      ];
      return { region, selector, expectation, assertion, source };
    });

/** Whitespace carries no meaning in an assertion's spelling. */
const spelling = (text: string): string => text.replaceAll(/\s+/gu, "");

describe("the page contract", () => {
  it("transcribes every entry from an assertion that already exists", () => {
    const entries = contractEntries(
      readFileSync(path.join(repoRoot, "docs/effect-ui/contract.md"), "utf8"),
    );

    expect(entries.length).toBeGreaterThan(8);
    for (const entry of entries) {
      const source = readFileSync(path.join(a11yDir, entry.source), "utf8");
      expect(spelling(source), `${entry.source} spells ${entry.selector}`).toContain(
        spelling(entry.selector),
      );
      expect(spelling(source), `${entry.source} asserts ${entry.assertion}`).toContain(
        spelling(entry.assertion),
      );
      expect(entry.expectation.length).toBeGreaterThan(0);
    }
  });

  it("names a suite under e2e-a11y for every entry", () => {
    const entries = contractEntries(
      readFileSync(path.join(repoRoot, "docs/effect-ui/contract.md"), "utf8"),
    );

    for (const entry of entries) {
      expect(entry.source, entry.region).toMatch(/^[a-z-]+\.spec\.ts$/u);
      expect(() => readFileSync(path.join(a11yDir, entry.source), "utf8")).not.toThrow();
    }
  });
});

describe("withMessage", () => {
  it("derives the identity a session names, without a host", () => {
    const props: FrameProps = { seed: seedServed, session: null, mode: "light" };

    const model = withoutAmbient(() =>
      withMessage(initPortModel(props), props, sessionOf("Reading")),
    );

    // The seed still wins the appearance; the session names the heading.
    expect(model.frame.appearance).toEqual(seedServed);
    expect(model.frame.identity).toEqual({
      title: "Reading",
      heading: "Reading",
      fileName: null,
    });
  });
});
