// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { Effect, Match, Option, Path, Schema, String as Str } from "effect";

export type ExportFormat = "pdf" | "html";

export type ExportTarget = {
  readonly destination: string;
  readonly format: ExportFormat;
};

export type ExportRefusal = { readonly message: string };

export type ExportTargetInput = {
  readonly argument: string | null;
  /** Required: an unnamed buffer has no directory to place a target beside. */
  readonly sourcePath: string;
  readonly configuredFormat: string;
};

const formatOf = (value: string): ExportFormat | null =>
  Match.value(Str.toLowerCase(value)).pipe(
    Match.when(".pdf", () => "pdf" as const),
    Match.when(".html", () => "html" as const),
    Match.orElse(() => null),
  );

/**
 * The configured format is one of the two names, matched the way an argument's
 * extension is matched: without regard to case. A value that is neither — a
 * stale setting, a typo — falls back to the default rather than guessing, and
 * the fallback is stated here instead of hiding inside `value === "html"`.
 */
const FormatNames = Schema.Literals(["pdf", "html"]);
// The setting is a string the caller cannot vouch for, so the decode takes `unknown`.
const formatNameOf = Schema.decodeUnknownOption(FormatNames);

const configuredOf = (value: string): ExportFormat =>
  Option.getOrElse(formatNameOf(Str.toLowerCase(value)), () => "pdf");

const unnamed = "Markdown Viewer: this buffer has no name. Save it, then export.";

const unknownExtension = (argument: string): string =>
  `Markdown Viewer: ${argument} is neither .pdf nor .html. Give a path ending in one of them.`;

/**
 * An explicit argument wins; an extension decides the format; otherwise the
 * configured default supplies it. The result is a path, never a file operation:
 * the adapter never stat's or opens the destination.
 */
export const resolveExportTarget = Effect.fnUntraced(function* (
  input: ExportTargetInput,
): Effect.fn.Return<ExportTarget | ExportRefusal, never, Path.Path> {
  const path = yield* Path.Path;

  if (input.sourcePath === "") return { message: unnamed };

  const configured = configuredOf(input.configuredFormat);
  const directory = path.dirname(input.sourcePath);

  if (input.argument === null || input.argument === "") {
    const stem = path.basename(input.sourcePath, path.extname(input.sourcePath));
    return {
      destination: path.resolve(directory, `${stem}.${configured}`),
      format: configured,
    };
  }

  const named = path.isAbsolute(input.argument)
    ? path.resolve(input.argument)
    : path.resolve(directory, input.argument);
  const extension = path.extname(named);

  if (extension === "") {
    return {
      destination: path.resolve(directory, `${input.argument}.${configured}`),
      format: configured,
    };
  }

  const format = formatOf(extension);
  if (format === null) return { message: unknownExtension(input.argument) };

  return { destination: named, format };
});
