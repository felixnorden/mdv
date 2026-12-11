import { Effect, String as Str } from "effect";

const TRUNCATION_NOTE = "log truncated\n";

export type LogSink<R = never> = {
  /** One already-formatted line. A failure is swallowed here and nowhere else. */
  readonly write: (line: string) => Effect.Effect<void, never, R>;
};

export type LogSinkDeps<E = never, R = never> = {
  /** An explicit `--log-file`, or `null` to derive `<directory>/<pid>.log`. */
  readonly path: string | null;
  readonly directory: string;
  readonly pid: number;
  readonly capBytes: number;
  readonly append: (path: string, text: string) => Effect.Effect<void, E, R>;
};

/** `<cacheDir>/markdown-viewer/<pid>.log` when no `--log-file` is given. */
export const logFilePath = (deps: { readonly directory: string; readonly pid: number }): string =>
  `${Str.replace(deps.directory, /[\\/]+$/, "")}/${deps.pid}.log`;

/**
 * One writer, one destination, one cap. A line that would push the file past
 * the cap is dropped and replaced by one truncation note, so the file never
 * ends mid-line and never exceeds the cap. A failed append is dropped here.
 */
export const createLogSink = <E, R = never>(deps: LogSinkDeps<E, R>): LogSink<R> => {
  const path = deps.path ?? logFilePath({ directory: deps.directory, pid: deps.pid });
  let written = 0;
  let truncated = false;

  // A logging fault never becomes an editor message.
  const append = (text: string): Effect.Effect<void, never, R> =>
    deps.append(path, text).pipe(Effect.orElseSucceed(() => undefined));

  return {
    write: (line) =>
      Effect.gen(function* () {
        if (truncated) return;

        const text = `${line}\n`;
        // Reserve the note so the last accepted line is always the whole note.
        if (written + text.length + TRUNCATION_NOTE.length > deps.capBytes) {
          truncated = true;
          if (written + TRUNCATION_NOTE.length <= deps.capBytes) {
            yield* append(TRUNCATION_NOTE);
            written += TRUNCATION_NOTE.length;
          }
          return;
        }

        yield* append(text);
        written += text.length;
      }),
  };
};

/** The session's only log lines: a bind timestamp and the end reason. */
export const bindLine = (epochMs: number): string => `bind epochMs=${epochMs}`;

export const endLine = (reason: string): string => `end reason=${reason}`;
