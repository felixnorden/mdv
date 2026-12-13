// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, SchemaAST, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { MAX_FRAME_BYTES, encodeFrame } from "./editor-frame.ts";
import {
  EDITOR_PROTOCOL_VERSION,
  EditorMessageSchema,
  type EditorMessage,
} from "./editor-protocol.ts";
import { jsonValueOf } from "./json-text.ts";
import { PlatformTestLayer } from "./test-platform.ts";

/** The committed frame fixtures, three directories above this file. */
const framesDir = `${import.meta.dirname}/../../../fixtures/generated/editor-frames/`;
/** The generated Lua codec's directory, three directories above this file. */
const nvimGenerated = `${import.meta.dirname}/../../../lua/markdown_viewer/generated/`;
/** The generated Vim codec's directory, three directories above this file. */
const vimGenerated = `${import.meta.dirname}/../../../packages/editor/vim/autoload/markdown_viewer/generated/`;

type GoldenCase = {
  readonly name: string;
  readonly file: string;
  readonly tag: string;
  readonly message: EditorMessage;
};

type GoldenManifest = {
  readonly editorProtocolVersion: number;
  readonly maxFrameBytes: number;
  readonly frameTerminator: number;
  readonly tags: readonly string[];
  readonly stages: readonly string[];
  readonly fields: Readonly<Record<string, readonly string[]>>;
  readonly optionalFields: Readonly<Record<string, readonly string[]>>;
  readonly cases: readonly GoldenCase[];
};

/** The committed manifest: it is the golden the encoders are held to. */
const manifestOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  GoldenManifest,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString(`${framesDir}cases.json`).pipe(Effect.orDie);
  return jsonValueOf(text) as GoldenManifest;
});

const literalValue = (ast: SchemaAST.AST): unknown => {
  if (!SchemaAST.isLiteral(ast)) throw new Error("expected a literal AST");
  return ast.literal;
};

const tagsOfSchema = (): readonly string[] => {
  const ast = EditorMessageSchema.ast;
  if (!SchemaAST.isUnion(ast)) throw new Error("expected a union schema");
  return Arr.map(ast.types, (member) => {
    if (!SchemaAST.isObjects(member)) throw new Error("expected an object member");
    const tag = Option.getOrUndefined(
      Arr.findFirst(member.propertySignatures, (property) => property.name === "_tag"),
    );
    if (tag === undefined) throw new Error("message member has no _tag");
    return String(literalValue(tag.type));
  });
};

/** The two generated codecs, each as the concatenation of its two files. */
const generatedTextOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly { readonly language: string; readonly text: string }[],
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const luaWire = yield* fileSystem.readFileString(`${nvimGenerated}wire.lua`).pipe(Effect.orDie);
  const luaCodec = yield* fileSystem.readFileString(`${nvimGenerated}codec.lua`).pipe(Effect.orDie);
  const vimWire = yield* fileSystem.readFileString(`${vimGenerated}wire.vim`).pipe(Effect.orDie);
  const vimCodec = yield* fileSystem.readFileString(`${vimGenerated}codec.vim`).pipe(Effect.orDie);

  return [
    { language: "lua", text: `${luaWire}${luaCodec}` },
    { language: "vim", text: `${vimWire}${vimCodec}` },
  ];
});

const quoted = (value: string): readonly string[] => [`"${value}"`, `'${value}'`];

describe("editor golden frames", () => {
  it.effect("encodes every committed case byte-for-byte", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const manifest = yield* manifestOf();

      expect(manifest.editorProtocolVersion).toBe(EDITOR_PROTOCOL_VERSION);
      expect(manifest.maxFrameBytes).toBe(MAX_FRAME_BYTES);

      for (const entry of manifest.cases) {
        const committed = yield* fileSystem
          .readFile(`${framesDir}${entry.file}`)
          .pipe(Effect.orDie);
        const encoded = encodeFrame(entry.message);

        expect(Arr.fromIterable(encoded), entry.name).toEqual(Arr.fromIterable(committed));
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("names every schema tag in the manifest", () =>
    Effect.gen(function* () {
      const manifest = yield* manifestOf();

      expect(new Set(manifest.tags)).toEqual(new Set(tagsOfSchema()));
      expect(new Set(Arr.map(manifest.cases, (entry) => entry.tag))).toEqual(
        new Set(tagsOfSchema()),
      );
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect(
    "carries the version, the cap, and every tag and field name in both generated codecs",
    () =>
      Effect.gen(function* () {
        const manifest = yield* manifestOf();
        const fields = Arr.flatten(Rec.values(manifest.fields));

        for (const generated of yield* generatedTextOf()) {
          expect(generated.text, generated.language).toContain(String(EDITOR_PROTOCOL_VERSION));
          expect(generated.text, generated.language).toContain(String(MAX_FRAME_BYTES));

          for (const tag of manifest.tags) {
            expect(
              Arr.some(quoted(tag), (literal) => Str.includes(generated.text, literal)),
              `${generated.language} tag ${tag}`,
            ).toBe(true);
          }

          for (const field of fields) {
            expect(
              Arr.some(quoted(field), (literal) => Str.includes(generated.text, literal)),
              `${generated.language} field ${field}`,
            ).toBe(true);
          }

          for (const stage of manifest.stages) {
            expect(
              Arr.some(quoted(stage), (literal) => Str.includes(generated.text, literal)),
              `${generated.language} stage ${stage}`,
            ).toBe(true);
          }
        }
      }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
