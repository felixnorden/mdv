// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { layer } from "@effect/vitest";
import { DocumentSessionLayer, type DocumentModel } from "@mdv/core";
import { EDITOR_PROTOCOL_VERSION, type DocumentMessage } from "@mdv/core/editor-protocol";
import { Array as Arr, Effect, Fiber, Layer, Number as Num, Ref, Stream } from "effect";
import { expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";
import { PreviewSession, PreviewSessionLayer } from "../preview-session.ts";
import { createFrameSource } from "./frame-source.ts";

const documentOf = (text: string, path = "/docs/a.md"): DocumentMessage => ({
  _tag: "document",
  editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
  path,
  text,
});

const modelOf = (source: string): DocumentModel => ({
  title: null,
  optionsHash: "options",
  headings: [],
  blocks: [
    {
      range: { startLine: 1, endLine: 1 },
      kind: "heading",
      hash: `hash-${source.length}`,
      hast: [{ type: "text", value: source }],
    },
  ],
});

layer(PlatformTestLayer)("createFrameSource", (tests) => {
  tests.effect("emits one snapshot per pushed document and reads nothing", () =>
    Effect.gen(function* () {
      const source = yield* createFrameSource({
        render: (text) => Effect.succeed(modelOf(text)),
        refine: (text) => Effect.succeed(modelOf(text)),
      });

      yield* source.push(documentOf("# one\n"));
      yield* source.push(documentOf("# two\n"));

      const events = yield* source.deps.events.pipe(Stream.take(2), Stream.runCollect);

      expect(
        Arr.map(events, (event) => (event._tag === "source" ? event.snapshot.source : "")),
      ).toEqual(["# one\n", "# two\n"]);
    }),
  );

  tests.effect("drops a push whose text is unchanged", () =>
    Effect.gen(function* () {
      const source = yield* createFrameSource({
        render: (text) => Effect.succeed(modelOf(text)),
        refine: (text) => Effect.succeed(modelOf(text)),
      });
      const seen = yield* Ref.make(0);
      const fiber = yield* source.deps.events.pipe(
        Stream.runForEach(() => Ref.update(seen, Num.increment)),
        Effect.forkChild,
      );

      yield* source.push(documentOf("# same\n"));
      yield* source.push(documentOf("# same\n"));
      yield* Effect.forEach(Array.from({ length: 20 }), () => Effect.yieldNow, {
        concurrency: "unbounded",
        discard: true,
      });

      const seenCount = yield* Ref.get(seen);
      expect(seenCount).toBe(1);
      yield* Fiber.interrupt(fiber);
    }),
  );

  tests.effect("renders pushed text instead of the file on disk", () =>
    Effect.gen(function* () {
      const renders: string[] = [];
      let reads = 0;
      const source = yield* createFrameSource({
        render: (text) => {
          renders.push(text);
          return Effect.succeed(modelOf(text));
        },
        refine: (text) => Effect.succeed(modelOf(text)),
      });

      const FramePreviewLayer = PreviewSessionLayer({
        ...source.deps,
        read: () =>
          Effect.sync(() => {
            reads += 1;
            return { source: "from disk", contentHash: "disk" };
          }),
      }).pipe(Layer.provide(Layer.merge(DocumentSessionLayer, PlatformTestLayer)));

      const updates = yield* Effect.gen(function* () {
        const preview = yield* PreviewSession;
        const fiber = yield* preview.updates.pipe(
          Stream.take(1),
          Stream.runCollect,
          Effect.forkChild,
        );
        yield* source.push(documentOf("# from the buffer\n"));
        return yield* Fiber.join(fiber);
      }).pipe(Effect.provide(FramePreviewLayer));

      expect(updates[0]?._tag).toBe("snapshot");
      expect(renders).toEqual(["# from the buffer\n"]);
      expect(reads).toBe(0);
    }),
  );

  tests.effect("tolerates an empty path and binds no local root", () =>
    Effect.gen(function* () {
      const source = yield* createFrameSource({
        render: (text) => Effect.succeed(modelOf(text)),
        refine: (text) => Effect.succeed(modelOf(text)),
      });

      yield* source.push(documentOf("# unnamed\n", ""));

      const events = yield* source.deps.events.pipe(Stream.take(1), Stream.runCollect);
      expect(events).toHaveLength(1);
      const localRoot = yield* source.localRoot;
      expect(localRoot).toBeNull();
    }),
  );

  tests.effect("a rebound document moves the local root", () =>
    Effect.gen(function* () {
      const source = yield* createFrameSource({
        render: (text) => Effect.succeed(modelOf(text)),
        refine: (text) => Effect.succeed(modelOf(text)),
      });

      yield* source.push(documentOf("# one\n", "/docs/a.md"));
      yield* source.push(documentOf("# two\n", "/other/b.md"));

      const localRoot = yield* source.localRoot;
      expect(localRoot).toBe("/other");
    }),
  );
});
