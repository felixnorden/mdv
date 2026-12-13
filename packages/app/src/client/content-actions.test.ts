// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import {
  CodeHighlightingBundledLayer,
  defaultRenderOptions,
  MentionResolverOfflineLayer,
  Renderer,
  RendererLayer,
} from "@mdv/core";
import { Array as Arr, Effect, Layer, Option, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";
import { handleContentClick, type ControlDeps } from "./content-actions.ts";

type ClickTarget = Parameters<typeof handleContentClick>[0]["target"];

const targetOf = (control: unknown): ClickTarget => control;

/** A code control: a block-level cluster whose icon flashes the state. */
const fence = (text: string) => {
  const attributes = new Map<string, string>();
  const code = { textContent: text };
  const block = {
    querySelector: (selector: string) => (selector === "code" ? code : null),
  };
  const button: Record<string, unknown> = {
    getAttribute: () => null,
    setAttribute: (name: string, value: string) => {
      attributes.set(name, value);
    },
    removeAttribute: (name: string) => {
      attributes.delete(name);
    },
    querySelector: () => null,
  };
  button["closest"] = (selector: string) =>
    selector === "[data-mdv-copy-code]" ? button : selector === "[data-block-id]" ? block : null;
  return { button, code, block, attributes };
};

const table = (rows: readonly (readonly string[])[]) => {
  const attributes = new Map<string, string>();
  const block = {
    querySelectorAll: (selector: string) =>
      selector === "tr"
        ? Arr.map(rows, (cells) => ({
            querySelectorAll: (inner: string) =>
              inner === "td, th" ? Arr.map(cells, (text) => ({ textContent: text })) : [],
          }))
        : [],
  };
  const button: Record<string, unknown> = {
    getAttribute: () => null,
    setAttribute: (name: string, value: string) => {
      attributes.set(name, value);
    },
    removeAttribute: (name: string) => {
      attributes.delete(name);
    },
    querySelector: () => null,
  };
  button["closest"] = (selector: string) =>
    selector === "[data-mdv-copy-table]" ? button : selector === "[data-block-id]" ? block : null;
  return { button, block, attributes };
};

/** An icon control: the flash swaps the glyph attribute. */
const iconControl = (selector: string, attribute: string, value: string) => {
  const attributes = new Map<string, string>();
  const button: Record<string, unknown> = {
    getAttribute: (name: string) => (name === attribute ? value : (attributes.get(name) ?? null)),
    setAttribute: (name: string, next: string) => {
      attributes.set(name, next);
    },
    removeAttribute: (name: string) => {
      attributes.delete(name);
    },
    querySelector: () => null,
  };
  button["closest"] = (candidate: string) => (candidate === selector ? button : null);
  return { button, attributes };
};

/** A diagram control: its payload is the hidden source `<pre>`'s code text. */
const diagramControl = (text: string, blockElement: boolean = true) => {
  const attributes = new Map<string, string>();
  const code = { textContent: text };
  const block = {
    querySelector: (selector: string) => (selector === "code" ? code : null),
  };
  const button: Record<string, unknown> = {
    getAttribute: () => null,
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    removeAttribute: (name: string) => attributes.delete(name),
    querySelector: () => null,
  };
  button["closest"] = (selector: string) =>
    selector === "[data-mdv-copy-diagram]"
      ? button
      : selector === "[data-block-id]" && blockElement
        ? block
        : null;
  return { button, attributes, code };
};

const clipboardSpy = (fail = false) => {
  const writes: string[] = [];
  return {
    writes,
    clipboard: {
      writeText: (text: string) => {
        writes.push(text);
        return fail ? Promise.reject(new Error("denied")) : Promise.resolve();
      },
    },
  };
};

/** One microtask turn, so the clipboard's own promise settles first. */
const tick = (): Effect.Effect<void> => Effect.promise(() => Promise.resolve());

const fakeTimers = () => {
  const pending = new Map<number, { callback: () => void; ms: number }>();
  let next = 1;
  return {
    pending,
    timers: {
      setTimeout: (callback: () => void, ms: number) => {
        const handle = next;
        next += 1;
        pending.set(handle, {
          callback: () => {
            pending.delete(handle);
            callback();
          },
          ms,
        });
        return handle;
      },
      clearTimeout: (handle: unknown) => {
        pending.delete(handle as number);
      },
    },
  };
};

const depsOf = (
  clipboard: ControlDeps["clipboard"],
  timers: ControlDeps["timers"],
  status: { textContent: string | null } = { textContent: null },
  location: { readonly href: string } = { href: "http://127.0.0.1:1/" },
  sendLink: (href: string) => void = () => {},
): ControlDeps => ({
  clipboard,
  location,
  status,
  timers,
  sendLink,
});

const linkIntent = () => {
  const sent: string[] = [];
  return { sent, sendLink: (href: string) => sent.push(href) };
};

/** A click target that only knows the one anchor selector it is built for. */
const anchorTarget = (getAttribute: (name: string) => string | null) => ({
  closest: (selector: string) =>
    selector === "[data-mdv-link='markdown']" ? { getAttribute } : null,
});

const headingIdsOf = (hast: readonly unknown[]): string[] => {
  const ids: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const record = node as {
      readonly type?: string;
      readonly tagName?: string;
      readonly properties?: { readonly id?: unknown };
      readonly children?: readonly unknown[];
    };
    if (
      record.type === "element" &&
      /^h[2-6]$/u.test(record.tagName ?? "") &&
      typeof record.properties?.id === "string"
    ) {
      ids.push(record.properties.id);
    }
    for (const child of record.children ?? []) walk(child);
  };
  for (const node of hast) walk(node);
  return ids;
};

describe("handleContentClick", () => {
  it.effect("copies the code element's exact text", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const source = yield* fileSystem
        .readFileString(
          `${import.meta.dirname}/../../../../fixtures/render-fidelity/code-controls.md`,
        )
        .pipe(Effect.orDie);
      const fences = Arr.map(
        [...Str.matchAll(source, /```ts\n([\s\S]*?)```/gu)],
        (match) => match[1] ?? "",
      );
      const expected = Option.getOrElse(
        Arr.findFirst(fences, (text) => Arr.filter(Str.split(text, "\n"), Boolean).length === 3),
        () => "",
      );
      expect(expected).toBe("const x = 1;\nconst y = 2;\nconst z = 3;\n");

      const { button } = fence(expected);
      const { clipboard, writes } = clipboardSpy();
      const { timers } = fakeTimers();

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers));
      yield* tick();

      expect(writes).toEqual([expected]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("ignores a click that is not on a control", () => {
    const { clipboard, writes } = clipboardSpy();
    const { timers } = fakeTimers();

    handleContentClick({ target: { closest: () => null } }, depsOf(clipboard, timers));

    expect(writes).toEqual([]);
  });

  it("sends one link for a marked reference and prevents navigation", () => {
    const { clipboard, writes } = clipboardSpy();
    const { timers } = fakeTimers();
    const { sent, sendLink } = linkIntent();
    let prevented = 0;
    const target = anchorTarget((name) => (name === "href" ? "/local/doc.md" : null));

    handleContentClick(
      { target: targetOf(target), preventDefault: () => (prevented += 1) },
      depsOf(clipboard, timers, undefined, undefined, sendLink),
    );

    expect(sent).toEqual(["/local/doc.md"]);
    expect(prevented).toBe(1);
    expect(writes).toEqual([]);
  });

  it("leaves a click on an unmarked local reference untouched", () => {
    const { clipboard, writes } = clipboardSpy();
    const { timers } = fakeTimers();
    const { sent, sendLink } = linkIntent();
    let prevented = 0;

    handleContentClick(
      {
        target: { closest: () => null },
        preventDefault: () => (prevented += 1),
      },
      depsOf(clipboard, timers, undefined, undefined, sendLink),
    );

    expect(sent).toEqual([]);
    expect(prevented).toBe(0);
    expect(writes).toEqual([]);
  });

  it.effect("lets a copy control inside a block win over the intent branch", () =>
    Effect.gen(function* () {
      const expected = "const x = 1;";
      const { button } = fence(expected);
      const { clipboard, writes } = clipboardSpy();
      const { timers } = fakeTimers();
      const { sent, sendLink } = linkIntent();
      const target = {
        closest: (selector: string) =>
          selector === "[data-mdv-link='markdown']"
            ? { getAttribute: () => "/local/doc.md" }
            : (button as { closest(selector: string): unknown }).closest(selector),
      };

      handleContentClick(
        { target: targetOf(target) },
        depsOf(clipboard, timers, undefined, undefined, sendLink),
      );
      yield* tick();

      expect(writes).toEqual([expected]);
      expect(sent).toEqual([]);
    }),
  );

  it("sends nothing for a marked reference whose href was removed", () => {
    const { clipboard } = clipboardSpy();
    const { timers } = fakeTimers();
    const { sent, sendLink } = linkIntent();
    let prevented = 0;
    const target = anchorTarget(() => null);

    handleContentClick(
      { target: targetOf(target), preventDefault: () => (prevented += 1) },
      depsOf(clipboard, timers, undefined, undefined, sendLink),
    );

    expect(sent).toEqual([]);
    expect(prevented).toBe(1);
  });

  it.effect("copies a table as tab-separated rows", () =>
    Effect.gen(function* () {
      const { button } = table([
        ["a", "b"],
        ["c", "d"],
      ]);
      const { clipboard, writes } = clipboardSpy();
      const { timers } = fakeTimers();

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers));
      yield* tick();

      expect(writes).toEqual(["a\tb\nc\td"]);
    }),
  );

  it.effect("copies the heading's absolute URL, built from the existing id", () =>
    Effect.gen(function* () {
      const { clipboard, writes } = clipboardSpy();
      const { timers } = fakeTimers();
      const { button } = iconControl("[data-mdv-copy-link]", "data-mdv-copy-link", "same-1");

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers));
      yield* tick();

      expect(writes).toEqual(["http://127.0.0.1:1/#same-1"]);
    }),
  );

  it.effect("keeps a query string and replaces an existing fragment", () =>
    Effect.gen(function* () {
      const { clipboard, writes } = clipboardSpy();
      const { timers } = fakeTimers();
      const { button } = iconControl("[data-mdv-copy-link]", "data-mdv-copy-link", "same-1");

      handleContentClick(
        { target: targetOf(button) },
        depsOf(
          clipboard,
          timers,
          { textContent: null },
          {
            href: "http://127.0.0.1:1/?file=a.md#old",
          },
        ),
      );
      yield* tick();

      expect(writes).toEqual(["http://127.0.0.1:1/?file=a.md#same-1"]);
    }),
  );

  it.effect("gives duplicate headings two different URLs", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const source = yield* fileSystem
        .readFileString(
          `${import.meta.dirname}/../../../../fixtures/render-fidelity/duplicate-headings.md`,
        )
        .pipe(Effect.orDie);
      const document = yield* Effect.gen(function* () {
        const renderer = yield* Renderer;
        return yield* renderer.render(source, defaultRenderOptions);
      }).pipe(
        Effect.provide([
          RendererLayer.pipe(
            Layer.provide(
              Layer.mergeAll(
                CodeHighlightingBundledLayer,
                MentionResolverOfflineLayer,
                PlatformTestLayer,
              ),
            ),
          ),
          PlatformTestLayer,
        ]),
      );
      const ids = headingIdsOf(Arr.flatMap(document.blocks, (block) => block.hast));
      const duplicates = Arr.filter(ids, (id) => Str.startsWith(id, "same"));
      expect(duplicates).toHaveLength(2);

      const { clipboard, writes } = clipboardSpy();
      const { timers } = fakeTimers();
      const deps = depsOf(clipboard, timers);
      for (const id of duplicates) {
        const { button } = iconControl("[data-mdv-copy-link]", "data-mdv-copy-link", id);
        handleContentClick({ target: targetOf(button) }, deps);
      }
      yield* tick();

      expect(writes).toEqual(Arr.map(duplicates, (id) => `http://127.0.0.1:1/#${id}`));
      expect(new Set(writes).size).toBe(2);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("copies only the fence the clicked button belongs to", () =>
    Effect.gen(function* () {
      const first = fence("first\n");
      const second = fence("second\n");
      const { clipboard, writes } = clipboardSpy();
      const { timers } = fakeTimers();

      handleContentClick({ target: targetOf(second.button) }, depsOf(clipboard, timers));
      yield* tick();

      expect(writes).toEqual(["second\n"]);
      expect(first.attributes.has("data-mdv-state")).toBe(false);
    }),
  );

  it.effect("separates a failure from an empty payload", () =>
    Effect.gen(function* () {
      const { button, attributes } = fence("code\n");
      const { clipboard } = clipboardSpy(true);
      const { timers } = fakeTimers();
      const status = { textContent: null };

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers, status));
      yield* tick();
      yield* tick();

      expect(attributes.get("data-mdv-state")).toBe("failed");
      expect(status.textContent).toBe("Copy failed");

      const empty = fence("");
      const emptyClipboard = clipboardSpy();
      const emptyStatus = { textContent: null };
      handleContentClick(
        { target: targetOf(empty.button) },
        depsOf(emptyClipboard.clipboard, timers, emptyStatus),
      );
      yield* tick();

      expect(empty.attributes.get("data-mdv-state")).toBe("empty");
      expect(emptyStatus.textContent).toBe("Nothing to copy");
      expect(emptyClipboard.writes).toEqual([]);
    }),
  );

  it.effect("flashes copied on success and restores it when the timer fires", () =>
    Effect.gen(function* () {
      const { button, attributes } = fence("code\n");
      const { clipboard } = clipboardSpy();
      const { timers, pending } = fakeTimers();

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers));
      yield* tick();

      expect(attributes.get("data-mdv-state")).toBe("copied");
      // The flash and the 4s status clear both schedule a timer.
      expect(pending.size).toBe(2);

      const [entry] = [...pending.values()];
      entry?.callback();
      expect(attributes.has("data-mdv-state")).toBe(false);
    }),
  );

  it.effect("swaps the icon glyph on success and restores it when the timer fires", () =>
    Effect.gen(function* () {
      const { button, attributes } = iconControl(
        "[data-mdv-copy-link]",
        "data-mdv-copy-link",
        "same-1",
      );
      const { clipboard } = clipboardSpy();
      const { timers, pending } = fakeTimers();

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers));
      yield* tick();

      expect(attributes.get("data-mdv-state")).toBe("copied");

      const [entry] = [...pending.values()];
      entry?.callback();
      expect(attributes.has("data-mdv-state")).toBe(false);
    }),
  );

  it.effect("shows the alert state on the icon control when the write fails", () =>
    Effect.gen(function* () {
      const { button, attributes } = iconControl(
        "[data-mdv-copy-link]",
        "data-mdv-copy-link",
        "same-1",
      );
      const { clipboard } = clipboardSpy(true);
      const { timers } = fakeTimers();
      const status = { textContent: null };

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers, status));
      yield* tick();
      yield* tick();

      expect(attributes.get("data-mdv-state")).toBe("failed");
      expect(status.textContent).toBe("Copy failed");
    }),
  );

  it.effect("does not restore a newer flash with an older generation", () =>
    Effect.gen(function* () {
      const { button, attributes } = fence("code\n");
      const { clipboard } = clipboardSpy();
      const { timers, pending } = fakeTimers();
      const deps = depsOf(clipboard, timers);

      handleContentClick({ target: targetOf(button) }, deps);
      yield* tick();
      const [first] = [...pending.values()];

      handleContentClick({ target: targetOf(button) }, deps);
      yield* tick();
      expect(pending.size).toBe(3);

      first?.callback();
      expect(attributes.get("data-mdv-state")).toBe("copied");
    }),
  );

  it.effect("announces copy success and clears the live region after four seconds", () =>
    Effect.gen(function* () {
      const { button } = iconControl("[data-mdv-copy-link]", "data-mdv-copy-link", "same-1");
      const { clipboard } = clipboardSpy();
      const { timers, pending } = fakeTimers();
      const status = { textContent: null as string | null };

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers, status));
      yield* tick();

      expect(status.textContent).toBe("Copied link");

      const clear = Option.getOrUndefined(
        Arr.findFirst([...pending.values()], (entry) => entry.ms === 4000),
      );
      clear?.callback();
      expect(status.textContent).toBe("");
    }),
  );

  it.effect("lets only the latest announcement clear the live region", () =>
    Effect.gen(function* () {
      const { button } = iconControl("[data-mdv-copy-link]", "data-mdv-copy-link", "same-1");
      const { clipboard } = clipboardSpy();
      const { timers, pending } = fakeTimers();
      const status = { textContent: null as string | null };
      const deps = depsOf(clipboard, timers, status);

      handleContentClick({ target: targetOf(button) }, deps);
      yield* tick();
      const firstClear = Option.getOrUndefined(
        Arr.findFirst([...pending.values()], (entry) => entry.ms === 4000),
      );

      handleContentClick({ target: targetOf(button) }, deps);
      yield* tick();
      firstClear?.callback();
      expect(status.textContent).toBe("Copied link");
    }),
  );

  it.effect("writes the hidden source when the diagram control is clicked", () =>
    Effect.gen(function* () {
      const source = "flowchart TD\n  A --> B";
      const { button } = diagramControl(source);
      const { clipboard, writes } = clipboardSpy();
      const { timers } = fakeTimers();

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers));
      yield* tick();

      expect(writes).toEqual([source]);
    }),
  );

  it.effect("reports nothing to copy when the block is gone", () =>
    Effect.gen(function* () {
      const { button } = diagramControl("flowchart TD\n", false);
      const { clipboard, writes } = clipboardSpy();
      const { timers } = fakeTimers();
      const status = { textContent: null as string | null };

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers, status));
      yield* tick();

      expect(writes).toEqual([]);
      expect(status.textContent).toBe("Nothing to copy");
    }),
  );

  it.effect("flashes copied when the clipboard resolves", () =>
    Effect.gen(function* () {
      const { button, attributes } = diagramControl("flowchart TD\n");
      const { clipboard } = clipboardSpy();
      const { timers, pending } = fakeTimers();

      handleContentClick({ target: targetOf(button) }, depsOf(clipboard, timers));
      yield* tick();

      expect(attributes.get("data-mdv-state")).toBe("copied");

      const [entry] = [...pending.values()];
      entry?.callback();
      expect(attributes.has("data-mdv-state")).toBe(false);
    }),
  );
});
