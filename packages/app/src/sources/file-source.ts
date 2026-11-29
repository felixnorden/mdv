// @effect-diagnostics unstableApiUsage:off
import { Effect, Path, type Stream } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";

import { coalesce, type CoalesceEvent, type SourceSnapshot } from "../coalesce.ts";
import { watchDirectory, watchErrorOf, WatchError } from "../watch.ts";

/** The content hash: the digest service's hex, never a second hash implementation. */
export const hashSource = (source: string): Effect.Effect<string, never, Digest.Digest> =>
  Effect.gen(function* () {
    const digest = yield* Digest.Digest;
    return yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(source));
  });

/** The file source: always the target file, never the event path. */
export const readSnapshot = (
  file: string,
): Effect.Effect<SourceSnapshot, WatchError, FileSystem.FileSystem | Digest.Digest> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const source = yield* fileSystem.readFileString(file).pipe(Effect.mapError(watchErrorOf(file)));

    return { source, contentHash: yield* hashSource(source) };
  });

export type FileSource = {
  readonly events: Stream.Stream<CoalesceEvent, WatchError, FileSystem.FileSystem | Digest.Digest>;
  readonly read: () => Effect.Effect<
    SourceSnapshot,
    WatchError,
    FileSystem.FileSystem | Digest.Digest
  >;
  readonly localRoot: string;
};

/** The standalone command's one producer: watch the directory and read the file. */
export const fileSource = (file: string): Effect.Effect<FileSource, never, Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const directory = path.dirname(file);
    const read = () => readSnapshot(file);

    return { events: coalesce(watchDirectory(directory), read), read, localRoot: directory };
  });
