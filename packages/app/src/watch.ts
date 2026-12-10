// @effect-diagnostics unstableApiUsage:off
import { Effect, Schema, Stream } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as PlatformError from "effect/PlatformError";

export type SaveEvent = {
  readonly path: string;
  readonly event: string;
};

export class WatchError extends Schema.TaggedError<WatchError, { readonly brand: unique symbol }>()(
  "WatchError",
  {
    path: Schema.String,
    reason: Schema.Literals(["missing", "permission", "other"]),
    message: Schema.String,
  },
) {}

/** The platform's normalized reasons, mapped onto the coalescer's three. */
const reasonOf = (error: PlatformError.PlatformError): WatchError["reason"] =>
  error.reason._tag === "NotFound"
    ? "missing"
    : error.reason._tag === "PermissionDenied"
      ? "permission"
      : "other";

/** One mapping for a watch failure and a read failure; both name the same path. */
export const watchErrorOf =
  (path: string) =>
  (error: PlatformError.PlatformError): WatchError =>
    WatchError.make({ path, reason: reasonOf(error), message: error.message });

const saveEventOf = (event: FileSystem.WatchEvent): SaveEvent => ({
  path: event.path,
  event: event._tag,
});

/** The platform's three events become the one shape the coalescer consumes. */
export const saveEventsOf = (
  events: Stream.Stream<FileSystem.WatchEvent, PlatformError.PlatformError>,
  path: string,
): Stream.Stream<SaveEvent, WatchError> =>
  events.pipe(Stream.mapError(watchErrorOf(path)), Stream.map(saveEventOf));

/**
 * Watch the containing directory, because an atomic save is only fully visible
 * there. The event name is diagnostics only; every consumer re-reads the file.
 */
export const watchDirectory = (
  dir: string,
): Stream.Stream<SaveEvent, WatchError, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.map((fileSystem) => saveEventsOf(fileSystem.watch(dir), dir)),
    Stream.unwrap,
  );
