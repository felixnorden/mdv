import { DocumentSession, type DocumentModel, type ServerMessage } from "@mdv/core";
import { ErrorMessageSchema } from "@mdv/core/protocol";
// @effect-diagnostics unstableApiUsage:off
import { Context, Effect, Layer, Match, Queue, Ref, Result, Stream } from "effect";

import type { CoalesceEvent, SourceSnapshot } from "./coalesce.ts";
import { Digest } from "effect/crypto";

import type { WatchError } from "./watch.ts";

export type PreviewSessionDeps = {
  readonly events: Stream.Stream<
    CoalesceEvent,
    WatchError,
    import("effect/FileSystem").FileSystem | import("effect/crypto").Digest.Digest
  >;
  readonly read: () => Effect.Effect<
    SourceSnapshot,
    WatchError,
    import("effect/FileSystem").FileSystem | import("effect/crypto").Digest.Digest
  >;
  /** The startup render, when one is already available. Source and hash travel with it. */
  readonly initial: {
    readonly document: DocumentModel;
    readonly source: string;
    readonly contentHash: string;
  } | null;
  readonly render: (
    source: string,
  ) => Effect.Effect<
    DocumentModel,
    import("@mdv/core").RenderError,
    import("effect/crypto").Digest.Digest
  >;
  /** The blocking pass: resolves mentions after the first document is on screen. */
  readonly refine: (
    source: string,
  ) => Effect.Effect<
    DocumentModel,
    import("@mdv/core").RenderError,
    import("effect/crypto").Digest.Digest
  >;
};

/**
 * The one place the renderer, the session, and the transport meet. It keeps the
 * last document and the session state in refs so a snapshot request can be
 * answered.
 */
export class PreviewSession extends Context.Service<
  PreviewSession,
  {
    readonly updates: Stream.Stream<ServerMessage>;
    readonly currentSnapshot: Effect.Effect<ServerMessage | null>;
    readonly readOnce: Effect.Effect<void>;
    readonly state: Effect.Effect<import("@mdv/core").SessionState | null>;
    readonly lastDocument: Effect.Effect<DocumentModel | null>;
  }
>()("@mdv/preview/preview-session/PreviewSession") {
  static readonly layer = (
    deps: PreviewSessionDeps,
  ): Layer.Layer<
    PreviewSession,
    never,
    DocumentSession | import("effect/FileSystem").FileSystem | import("effect/crypto").Digest.Digest
  > =>
    Layer.effect(
      PreviewSession,
      Effect.gen(function* () {
        const session = yield* DocumentSession;
        // The platform services the stored effects need, read once at the
        // layer's own edge: a captured effect cannot ask the ambient context.
        const platform = yield* Effect.context<
          import("effect/FileSystem").FileSystem | Digest.Digest
        >();
        const render = (source: string) =>
          deps.render(source).pipe(Effect.provideContext(platform));
        const stateRef = yield* Ref.make<import("@mdv/core").SessionState | null>(null);
        const documentRef = yield* Ref.make<DocumentModel | null>(null);
        const contentHash = yield* Ref.make(deps.initial?.contentHash ?? "");
        const output = yield* Queue.unbounded<ServerMessage>();
        const refineQueue = yield* Queue.sliding<{
          readonly source: string;
          readonly version: string;
        }>(1);

        const applyDocument = Effect.fnUntraced(function* (document: DocumentModel) {
          const previous = yield* Ref.get(stateRef);
          const result = yield* session.apply(previous, document).pipe(
            Effect.catch((error) =>
              Effect.gen(function* () {
                yield* Queue.offer(
                  output,
                  ErrorMessageSchema.make({ stage: "session", message: error.message }),
                );
                return null;
              }),
            ),
          );
          if (result === null) return;

          yield* Ref.set(stateRef, result.state);
          yield* Ref.set(documentRef, document);
          yield* Queue.offer(output, result.update);
        });

        /** The second pass: only the source still current when it finishes is applied. */
        const refine = (source: string, version: string): Effect.Effect<void> =>
          Effect.gen(function* () {
            const before = yield* Ref.get(contentHash);
            if (before !== version) return;

            const refined = yield* Effect.result(
              deps.refine(source).pipe(Effect.provideContext(platform)),
            );
            const current = yield* Ref.get(contentHash);
            if (current !== version) return;
            if (Result.isFailure(refined)) {
              yield* Queue.offer(
                output,
                ErrorMessageSchema.make({ stage: "render", message: refined.failure.message }),
              );
              return;
            }
            yield* applyDocument(refined.success);
          });

        const handleSnapshot = Effect.fnUntraced(function* (snapshot: SourceSnapshot) {
          const previous = yield* Ref.get(contentHash);
          if (snapshot.contentHash === previous) return;
          yield* Ref.set(contentHash, snapshot.contentHash);

          const rendered = yield* Effect.result(render(snapshot.source));

          if (Result.isFailure(rendered)) {
            yield* Queue.offer(
              output,
              ErrorMessageSchema.make({ stage: "render", message: rendered.failure.message }),
            );
            return;
          }

          yield* applyDocument(rendered.success);
          if (rendered.success.mentionsPending === true) {
            yield* Queue.offer(refineQueue, {
              source: snapshot.source,
              version: snapshot.contentHash,
            });
          }
        });

        // One worker: the live pass never overlaps itself, and the version guard
        // drops a result the next save already replaced.
        yield* Effect.forkScoped(
          Stream.runForEach(Stream.fromQueue(refineQueue), (job) =>
            refine(job.source, job.version),
          ),
        );

        yield* Effect.forkScoped(
          Stream.runForEach(deps.events, (event) =>
            Match.value(event).pipe(
              Match.tag("readError", (failure) =>
                Queue.offer(
                  output,
                  ErrorMessageSchema.make({ stage: "watch", message: failure.error.message }),
                ),
              ),
              Match.tag("source", (snapshot) => handleSnapshot(snapshot.snapshot)),
              Match.exhaustive,
            ),
          ).pipe(
            Effect.catch((error) =>
              Queue.offer(
                output,
                ErrorMessageSchema.make({ stage: "watch", message: error.message }),
              ),
            ),
          ),
        );

        const currentSnapshot: Effect.Effect<ServerMessage | null> = Effect.gen(function* () {
          const document = yield* Ref.get(documentRef);
          if (document === null) return null;

          const previous = yield* Ref.get(stateRef);
          const result = yield* session
            .resnapshot(previous, document)
            .pipe(Effect.orElseSucceed(() => null));
          if (result === null) return null;

          yield* Ref.set(stateRef, result.state);
          return result.update;
        });

        const readOnce = Effect.gen(function* () {
          const readResult = yield* Effect.result(deps.read());

          if (Result.isFailure(readResult)) {
            if (readResult.failure.reason !== "missing") {
              yield* Queue.offer(
                output,
                ErrorMessageSchema.make({ stage: "watch", message: readResult.failure.message }),
              );
            }
            return;
          }

          yield* handleSnapshot(readResult.success);
        });

        if (deps.initial !== null) {
          yield* applyDocument(deps.initial.document);
          if (deps.initial.document.mentionsPending === true) {
            yield* Queue.offer(refineQueue, {
              source: deps.initial.source,
              version: deps.initial.contentHash,
            });
          }
        }

        return PreviewSession.of({
          updates: Stream.fromQueue(output),
          currentSnapshot,
          readOnce: readOnce.pipe(Effect.provideContext(platform)),
          state: Ref.get(stateRef),
          lastDocument: Ref.get(documentRef),
        });
      }),
    );
}
