// @effect-diagnostics unstableApiUsage:off
import type { DocumentModel, RenderError } from "@mdv/core";
import type { DocumentMessage } from "@mdv/core/editor-protocol";
import { Effect, Path, Queue, Ref, Stream } from "effect";
import { Digest } from "effect/crypto";

import type { CoalesceEvent, SourceSnapshot } from "../coalesce.ts";
import type { PreviewSessionDeps } from "../preview-session.ts";
import { hashSource } from "./file-source.ts";

type RootState = {
  readonly set: boolean;
  readonly dir: string | null;
};

export type FrameSource = {
  readonly deps: PreviewSessionDeps;
  /** One push per document frame. Identical text pushes nothing unless forced. */
  readonly push: (document: DocumentMessage, force?: boolean) => Effect.Effect<void>;
  /** Follows the last push's path; `null` when that path is empty. */
  readonly localRoot: Effect.Effect<string | null>;
};

/**
 * An editor session reads nothing and watches nothing: frames are the only
 * events. The content-hash gate is the same one the file source gets from
 * `coalesce`.
 */
export const createFrameSource = (options: {
  readonly render: (
    source: string,
  ) => Effect.Effect<DocumentModel, RenderError, import("effect/crypto").Digest.Digest>;
  readonly refine: (
    source: string,
  ) => Effect.Effect<DocumentModel, RenderError, import("effect/crypto").Digest.Digest>;
}): Effect.Effect<FrameSource, never, Path.Path | Digest.Digest> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    // The one hash the document path needs, captured so the push effect asks
    // for nothing from the ambient context.
    const digest = yield* Digest.Digest;
    const events = yield* Queue.unbounded<CoalesceEvent>();
    const snapshot = yield* Ref.make<SourceSnapshot | null>(null);
    const root = yield* Ref.make<RootState>({ set: false, dir: null });

    const deps: PreviewSessionDeps = {
      events: Stream.fromQueue(events),
      read: () =>
        Effect.gen(function* () {
          const held = yield* Ref.get(snapshot);
          return held ?? { source: "", contentHash: "" };
        }),
      // The first push is always a change.
      initial: null,
      render: options.render,
      refine: options.refine,
    };

    const push = (document: DocumentMessage, force = false): Effect.Effect<void> =>
      Effect.gen(function* () {
        const contentHash = yield* hashSource(document.text).pipe(
          Effect.provideService(Digest.Digest, digest),
        );
        yield* Ref.set(root, {
          set: true,
          dir: document.path === "" ? null : path.dirname(document.path),
        });
        const previous = yield* Ref.get(snapshot);
        if (!force && previous !== null && previous.contentHash === contentHash) return;

        const next = { source: document.text, contentHash };
        yield* Ref.set(snapshot, next);
        yield* Queue.offer(events, { _tag: "source", snapshot: next });
      });

    return { deps, push, localRoot: Ref.get(root).pipe(Effect.map((state) => state.dir)) };
  });
