// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { Effect, FileSystem, Path, Schema } from "effect";
import { SecureRandom } from "effect/crypto";

export class WriteError extends Schema.TaggedError<WriteError, { readonly brand: unique symbol }>()(
  "WriteError",
  {
    path: Schema.String,
    message: Schema.String,
  },
) {}

export type WriteDeps = {
  readonly writeFile?: (path: string, bytes: Uint8Array) => Effect.Effect<void, Error>;
  readonly rename?: (from: string, to: string) => Effect.Effect<void, Error>;
  readonly remove?: (path: string) => Effect.Effect<void, Error>;
};

const describe = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

const asError = (cause: unknown): Error =>
  cause instanceof Error ? cause : new Error(String(cause));

/**
 * A temporary file beside the destination, renamed on success and gone on
 * failure. A missing directory is a refusal that names it: creating directories
 * on the user's behalf is not this command's decision.
 */
export const writeOutput = (input: {
  readonly destination: string;
  readonly bytes: Uint8Array;
  readonly deps?: WriteDeps;
}): Effect.Effect<
  { readonly bytes: number },
  WriteError,
  FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom
> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const random = yield* SecureRandom.SecureRandom;

    const write =
      input.deps?.writeFile ??
      ((target: string, bytes: Uint8Array) =>
        fileSystem.writeFile(target, bytes).pipe(Effect.mapError(asError)));
    const move =
      input.deps?.rename ??
      ((from: string, to: string) => fileSystem.rename(from, to).pipe(Effect.mapError(asError)));
    const remove =
      input.deps?.remove ??
      ((target: string) => fileSystem.remove(target).pipe(Effect.mapError(asError)));

    const directory = path.dirname(input.destination);
    const temporary = path.join(
      directory,
      `.mdv-export-${yield* random.uuidV4()}-${path.basename(input.destination)}`,
    );

    const written = yield* Effect.result(
      write(temporary, input.bytes).pipe(
        Effect.mapError((cause) =>
          WriteError.make({ path: input.destination, message: describe(cause) }),
        ),
      ),
    );

    if (written._tag === "Failure") {
      yield* remove(temporary).pipe(Effect.ignore);
      return yield* written.failure;
    }

    const moved = yield* Effect.result(
      move(temporary, input.destination).pipe(
        Effect.mapError((cause) =>
          WriteError.make({
            path: input.destination,
            message: `${describe(cause)} (the destination directory ${directory} may be missing)`,
          }),
        ),
      ),
    );

    if (moved._tag === "Failure") {
      yield* remove(temporary).pipe(Effect.ignore);
      return yield* moved.failure;
    }

    return { bytes: input.bytes.byteLength };
  });
