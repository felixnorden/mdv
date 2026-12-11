// @effect-diagnostics unstableApiUsage:off
import {
  blockToHtml,
  defaultRenderOptions,
  diagnosticLines,
  documentToHtml,
  EMPTY_MENTION_DIAGNOSTICS,
  type DocumentModel,
  Renderer,
  type RenderError,
} from "@mdv/core";
import { Array as Arr, Effect, Schema, String as Str } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";

export class ReadError extends Schema.TaggedError<ReadError, { readonly brand: unique symbol }>()(
  "ReadError",
  {
    path: Schema.String,
    message: Schema.String,
  },
) {}

export type RenderCommandDeps = {
  readonly file: string;
  readonly write: (line: string) => void;
  /** Diagnostics are a trace, so they never share standard output with the document. */
  readonly writeError: (line: string) => void;
  /** Injected by tests so the command never touches the file system. */
  readonly readFile?: (path: string) => Effect.Effect<string, ReadError>;
};

const PREVIEW_LENGTH = 60;

const preview = (html: string): string =>
  html.length <= PREVIEW_LENGTH ? html : `${Str.slice(html, 0, PREVIEW_LENGTH)}…`;

const formatDocument = (document: DocumentModel): string[] => {
  const rows = Arr.map(document.blocks, (block, index) =>
    Arr.join(
      [
        Str.padStart(String(index + 1), 4),
        Str.padEnd(`${block.range.startLine}-${block.range.endLine}`, 9),
        Str.padEnd(block.kind, 13),
        block.hash,
        `"${preview(blockToHtml(block))}"`,
      ],
      "  ",
    ),
  );

  return [
    `title: ${document.title ?? "(none)"}`,
    `optionsHash: ${document.optionsHash}`,
    `blocks: ${document.blocks.length}`,
    Arr.join(
      ["  #", Str.padEnd("range", 9), Str.padEnd("kind", 13), Str.padEnd("hash", 16), "html"],
      "  ",
    ),
    ...rows,
    "--- html ---",
    documentToHtml(document),
  ];
};

export const runRender = Effect.fnUntraced(function* (
  deps: RenderCommandDeps,
): Effect.fn.Return<
  DocumentModel,
  ReadError | RenderError,
  Renderer | Digest.Digest | FileSystem.FileSystem
> {
  const readFile = deps.readFile ?? readFileFromDisk;
  const source = yield* readFile(deps.file);
  const renderer = yield* Renderer;
  const document = yield* renderer.render(source, defaultRenderOptions);

  for (const line of formatDocument(document)) deps.write(line);
  // The CLI has no configuration source, so both printing commands reduce at the default.
  for (const line of diagnosticLines(document.mentions ?? EMPTY_MENTION_DIAGNOSTICS, "summary")) {
    deps.writeError(line);
  }
  return document;
});

const readFileFromDisk = Effect.fnUntraced(function* (
  path: string,
): Effect.fn.Return<string, ReadError, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .readFileString(path)
    .pipe(Effect.mapError((error) => ReadError.make({ path, message: error.message })));
});
