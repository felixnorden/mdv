// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { layer } from "@effect/vitest";
import { Renderer, RenderError, type DocumentModel } from "@mdv/core";
import { Array as Arr, Effect, Layer, Option, String as Str } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";

import { runRender } from "./render-command.ts";
import { PlatformTestLayer } from "./test-platform.ts";

const document: DocumentModel = {
  title: "Kitchen Sink",
  optionsHash: "0123456789abcdef",
  headings: [],
  blocks: [
    {
      kind: "frontMatter",
      range: { startLine: 1, endLine: 4 },
      hash: "aaaaaaaaaaaaaaaa",
      hast: [],
    },
    {
      kind: "heading",
      range: { startLine: 5, endLine: 5 },
      hash: "bbbbbbbbbbbbbbbb",
      hast: [
        {
          type: "element",
          tagName: "h1",
          properties: { id: "kitchen-sink" },
          children: [{ type: "text", value: "Kitchen Sink" }],
        },
      ],
    },
  ],
};

const RenderPlatformLayer = Layer.merge(Digest.layerWebCrypto, PlatformTestLayer);

const OkRenderLayer = Layer.merge(
  Layer.succeed(
    Renderer,
    Renderer.of({
      render: Effect.fn("Renderer.render")(function* () {
        return yield* Effect.succeed(document);
      }),
    }),
  ),
  RenderPlatformLayer,
);

const failingError = RenderError.make({ stage: "highlight", line: 7, message: "boom" });

const FailingRenderLayer = Layer.merge(
  Layer.succeed(
    Renderer,
    Renderer.of({
      render: Effect.fn("Renderer.render")(function* () {
        return yield* failingError;
      }),
    }),
  ),
  RenderPlatformLayer,
);

const longDocument: DocumentModel = {
  title: null,
  optionsHash: "fedcba9876543210",
  headings: [],
  blocks: [
    {
      kind: "paragraph",
      range: { startLine: 1, endLine: 1 },
      hash: "cccccccccccccccc",
      hast: [{ type: "text", value: "short" }],
    },
    {
      kind: "paragraph",
      range: { startLine: 2, endLine: 2 },
      hash: "dddddddddddddddd",
      hast: [{ type: "text", value: Str.repeat("x", 100) }],
    },
  ],
};

const LongRenderLayer = Layer.merge(
  Layer.succeed(
    Renderer,
    Renderer.of({
      render: Effect.fn("Renderer.render")(function* () {
        return yield* Effect.succeed(longDocument);
      }),
    }),
  ),
  RenderPlatformLayer,
);

const mentionDocument: DocumentModel = {
  ...document,
  mentions: {
    counts: { lookup_failed: 2, credentials_missing: 1 },
    identities: [],
    documentLevel: [],
  },
};

const MentionRenderLayer = Layer.merge(
  Layer.succeed(
    Renderer,
    Renderer.of({
      render: Effect.fn("Renderer.render")(function* () {
        return yield* Effect.succeed(mentionDocument);
      }),
    }),
  ),
  RenderPlatformLayer,
);

layer(OkRenderLayer)("runRender", (tests) => {
  tests.effect("prints title, options hash, block rows, then HTML", () =>
    Effect.gen(function* () {
      const lines: string[] = [];
      const errors: string[] = [];

      yield* runRender({
        file: "a.md",
        write: (line) => lines.push(line),
        writeError: (line) => errors.push(line),
        readFile: () => Effect.succeed("source"),
      });

      expect(errors).toEqual([]);
      expect(lines[0]).toBe("title: Kitchen Sink");
      expect(lines[1]).toBe("optionsHash: 0123456789abcdef");
      expect(lines[2]).toBe("blocks: 2");

      const headingRow = Option.getOrUndefined(
        Arr.findFirst(lines, (line) => Str.includes(line, "heading")),
      );
      expect(headingRow).toContain("5-5");
      expect(headingRow).toContain("bbbbbbbbbbbbbbbb");

      const htmlIndex = lines.indexOf("--- html ---");
      expect(htmlIndex).toBeGreaterThan(3);
      expect(lines[htmlIndex + 1]).toContain('<h1 id="kitchen-sink">');
    }),
  );
});

layer(MentionRenderLayer)("runRender with a diagnostics record", (tests) => {
  tests.effect("writes the summary line to stderr after the document output", () =>
    Effect.gen(function* () {
      const lines: string[] = [];
      const errors: string[] = [];

      const returned = yield* runRender({
        file: "a.md",
        write: (line) => lines.push(line),
        writeError: (line) => errors.push(line),
        readFile: () => Effect.succeed("source"),
      });

      expect(errors).toEqual([
        "3 mentions not expanded: the provider did not answer (2), DISCORD_TOKEN is not set (1).",
      ]);
      expect(lines.at(-1)).toContain('<h1 id="kitchen-sink">');
      expect(returned).toBe(mentionDocument);
    }),
  );
});

layer(FailingRenderLayer)("runRender with a failing renderer", (tests) => {
  tests.effect("fails with the render error and writes nothing", () =>
    Effect.gen(function* () {
      const lines: string[] = [];

      const error = yield* Effect.flip(
        runRender({
          file: "a.md",
          write: (line) => lines.push(line),
          writeError: () => {},
          readFile: () => Effect.succeed("source"),
        }),
      );

      expect(error).toBe(failingError);
      expect(lines).toEqual([]);
    }),
  );
});

layer(OkRenderLayer)("runRender with a real file", (tests) => {
  tests.effect("uses the disk reader when none is injected", () => {
    const lines: string[] = [];

    return Effect.gen(function* () {
      yield* runRender({
        file: fileURLToPath(new URL("../../../fixtures/kitchen-sink.md", import.meta.url)),
        write: (line) => lines.push(line),
        writeError: () => {},
      });

      expect(lines[0]).toBe("title: Kitchen Sink");
    });
  });
});

layer(OkRenderLayer)("runRender with a missing file", (tests) => {
  tests.effect("fails with the read error and writes nothing", () => {
    const lines: string[] = [];

    return Effect.gen(function* () {
      const error = yield* Effect.flip(
        runRender({
          file: "/mdv-missing-file.md",
          write: (line) => lines.push(line),
          writeError: () => {},
        }),
      );

      if (error._tag !== "ReadError") throw new Error(`expected ReadError, got ${error._tag}`);
      expect(error.path).toBe("/mdv-missing-file.md");
      expect(error.message.length).toBeGreaterThan(0);
      expect(lines).toEqual([]);
    });
  });
});

layer(LongRenderLayer)("runRender with long block HTML", (tests) => {
  tests.effect("shortens only the preview that exceeds sixty characters", () =>
    Effect.gen(function* () {
      const lines: string[] = [];

      yield* runRender({
        file: "a.md",
        write: (line) => lines.push(line),
        writeError: () => {},
        readFile: () => Effect.succeed("source"),
      });

      const short = Option.getOrUndefined(
        Arr.findFirst(lines, (line) => Str.includes(line, "cccccccccccccccc")),
      );
      const long = Option.getOrUndefined(
        Arr.findFirst(lines, (line) => Str.includes(line, "dddddddddddddddd")),
      );
      expect(short).toContain('"short"');
      expect(short).not.toContain("…");
      expect(long).toContain(`"${Str.repeat("x", 60)}…"`);
    }),
  );
});

layer(OkRenderLayer)("runRender with a real file", (tests) => {
  tests.effect("prints the same table when the default reader goes through the file system", () =>
    Effect.gen(function* () {
      const lines: string[] = [];

      yield* runRender({
        file: fileURLToPath(new URL("../../../fixtures/kitchen-sink.md", import.meta.url)),
        write: (line) => lines.push(line),
        writeError: () => {},
      });

      expect(lines[0]).toBe("title: Kitchen Sink");
      expect(lines[1]).toBe("optionsHash: 0123456789abcdef");
      expect(lines[2]).toBe("blocks: 2");
      expect(Arr.some(lines, (line) => Str.includes(line, "heading"))).toBe(true);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  tests.effect("reads through the file-system service, not the process file system", () =>
    Effect.gen(function* () {
      const lines: string[] = [];

      yield* runRender({
        file: "/nope/a.md",
        write: (line) => lines.push(line),
        writeError: () => {},
      });

      expect(lines[0]).toBe("title: Kitchen Sink");
    }).pipe(
      Effect.provide(
        Layer.succeed(
          FileSystem.FileSystem,
          FileSystem.makeNoop({ readFileString: () => Effect.succeed("source") }),
        ),
      ),
    ),
  );
});
