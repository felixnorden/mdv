// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, Result, SchemaAST, Struct } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import {
  EDITOR_PROTOCOL_VERSION,
  EditorMessageSchema,
  decodeEditorMessage,
  encodeEditorMessage,
  type EditorMessage,
} from "./editor-protocol.ts";
import { PROTOCOL_VERSION, decodeServerMessage, encodeServerMessage } from "./protocol.ts";
import { jsonTextOf, jsonValueOf } from "./json-text.ts";
import { additiveViolations } from "./protocol-baseline.ts";
import { PlatformTestLayer } from "./test-platform.ts";

/** The committed manifest, three directories above this file. */
const casesPath = `${import.meta.dirname}/../../../fixtures/generated/editor-frames/cases.json`;

type ManifestCase = {
  readonly tag: string;
  readonly message: EditorMessage;
};

type Manifest = {
  readonly editorProtocolVersion: number;
  readonly tags: readonly string[];
  readonly fields: Readonly<Record<string, readonly string[]>>;
  readonly optionalFields: Readonly<Record<string, readonly string[]>>;
  readonly stages: readonly string[];
  readonly cases: readonly ManifestCase[];
};

const manifestOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  Manifest,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString(casesPath).pipe(Effect.orDie);
  return jsonValueOf(text) as Manifest;
});

const decode = (text: string): EditorMessage => {
  const result = decodeEditorMessage(text);
  if (Result.isFailure(result)) throw new Error(result.failure.message);
  return result.success;
};

const documentFixture: EditorMessage = {
  _tag: "document",
  editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
  path: "",
  text: "# Empty path\n",
};

const fixtures: Readonly<Record<string, EditorMessage>> = {
  document: documentFixture,
  ready: {
    _tag: "ready",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    sessionId: "0f8fad5b-d9cb-469f-a165-70867728950e",
    url: "http://127.0.0.1:4321/",
  },
  error: {
    _tag: "error",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    stage: "protocol",
    message: "invalid editor frame",
  },
  configuration: {
    _tag: "configuration",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    values: [
      { key: "preview.width", source: "setup:preview.width", value: "900px" },
      { key: "preview.auto_start", source: "g:mkdp_auto_start", value: true },
    ],
  },
  cursor: {
    _tag: "cursor",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    line: 12,
    fraction: 0.25,
  },
  open: {
    _tag: "open",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    path: "fixtures/kitchen-sink.md",
  },
  export: {
    _tag: "export",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    path: "/tmp/a/notes.md",
    text: "# Notes\n",
    destination: "/tmp/a/notes.html",
    format: "html",
    browser: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    options: [
      { key: "export.page_size", source: "g:markdown_viewer_export_page_size", value: "A4" },
    ],
  },
  exportProgress: {
    _tag: "exportProgress",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    stage: "launch",
    fraction: 0.12,
  },
  exportResult: {
    _tag: "exportResult",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    outcome: "written",
    path: "/tmp/a/notes.html",
    format: "html",
  },
  exportCancel: {
    _tag: "exportCancel",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
  },
  diagnostics: {
    _tag: "diagnostics",
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    lines: [
      "1 mention not expanded: 1 user did not resolve.",
      "<@123456789012345678> (user): the provider did not answer.",
    ],
  },
};

/** The pinned baseline: a rename, a retype, a reorder, or a removal fails. */
const pinned = {
  version: 1,
  tags: ["document", "ready", "error"],
  fields: {
    document: ["_tag", "editorProtocolVersion", "path", "text"],
    ready: ["_tag", "editorProtocolVersion", "sessionId", "url"],
    error: ["_tag", "editorProtocolVersion", "stage", "message", "clientVersion", "serverVersion"],
  },
  optionalFields: {
    document: [],
    ready: [],
    error: ["clientVersion", "serverVersion"],
  },
  stages: ["bind", "protocol", "render", "client"],
} as const;

/** Every schema addition must be listed here in the same commit, at version 1. */
const ADDITIVE = {
  tags: [
    "configuration",
    "cursor",
    "open",
    "export",
    "exportProgress",
    "exportResult",
    "exportCancel",
    "diagnostics",
  ],
  fields: {
    configuration: ["_tag", "editorProtocolVersion", "values"],
    cursor: ["_tag", "editorProtocolVersion", "line", "fraction"],
    open: ["_tag", "editorProtocolVersion", "path"],
    export: [
      "_tag",
      "editorProtocolVersion",
      "path",
      "text",
      "destination",
      "format",
      "browser",
      "options",
    ],
    exportProgress: ["_tag", "editorProtocolVersion", "stage", "fraction"],
    exportResult: ["_tag", "editorProtocolVersion", "outcome", "path", "format"],
    exportCancel: ["_tag", "editorProtocolVersion"],
    diagnostics: ["_tag", "editorProtocolVersion", "lines"],
  },
  optionalFields: {
    configuration: [],
    cursor: [],
    open: [],
    export: ["browser"],
    exportProgress: [],
    exportResult: [],
    exportCancel: [],
    diagnostics: [],
  },
  stages: ["config", "export"],
} as const;

type MessageShape = {
  readonly tag: string;
  readonly fields: readonly string[];
  readonly optionalFields: readonly string[];
};

const literalValue = (ast: SchemaAST.AST): unknown => {
  if (!SchemaAST.isLiteral(ast)) throw new Error("expected a literal AST");
  return ast.literal;
};

const shapes = (): readonly MessageShape[] => {
  const ast = EditorMessageSchema.ast;
  if (!SchemaAST.isUnion(ast)) throw new Error("expected a union schema");

  return Arr.map(ast.types, (member) => {
    if (!SchemaAST.isObjects(member)) throw new Error("expected an object member");
    const tagProperty = Arr.findFirst(
      member.propertySignatures,
      (property) => property.name === "_tag",
    );
    if (Option.isNone(tagProperty)) throw new Error("message member has no _tag");

    return {
      tag: String(literalValue(tagProperty.value.type)),
      fields: Arr.map(member.propertySignatures, (property) => String(property.name)),
      optionalFields: Arr.map(
        Arr.filter(
          member.propertySignatures,
          (property) => property.type.context?.isOptional === true,
        ),
        (property) => String(property.name),
      ),
    };
  });
};

const withVersion = (message: EditorMessage, version: number): string => {
  const payload = jsonValueOf(encodeEditorMessage(message)) as Record<string, unknown>;
  payload.editorProtocolVersion = version;
  return jsonTextOf(payload) ?? "";
};

const stageValues = (): readonly string[] => {
  for (const shape of shapes()) {
    if (shape.tag !== "error") continue;
    const ast = EditorMessageSchema.ast;
    if (!SchemaAST.isUnion(ast)) continue;
    for (const member of ast.types) {
      if (!SchemaAST.isObjects(member)) continue;
      const stage = Arr.findFirst(
        member.propertySignatures,
        (property) => property.name === "stage",
      );
      if (Option.isNone(stage) || !SchemaAST.isUnion(stage.value.type)) continue;
      return Arr.map(stage.value.type.types, (lit) => String(literalValue(lit)));
    }
  }
  return [];
};

describe("editor protocol", () => {
  it("round-trips every message in the set, including an empty path", () => {
    for (const [name, message] of Rec.toEntries(fixtures)) {
      expect(decode(encodeEditorMessage(message)), name).toEqual(message);
    }

    const document = decode(encodeEditorMessage(documentFixture));
    expect(document._tag === "document" ? document.path : null).toBe("");
    expect(Rec.keys(fixtures)).toHaveLength(11);
    expect(new Set(Arr.map(Rec.values(fixtures), (message) => message._tag)).size).toBe(11);
  });

  it("carries a path on open and no placement instruction", () => {
    const open = decode(encodeEditorMessage(fixtures.open));

    expect(open).toEqual(fixtures.open);
    expect(Struct.keys(open)).toEqual(["_tag", "editorProtocolVersion", "path"]);
  });

  it("reports both versions when the payload version differs", () => {
    const result = decodeEditorMessage(withVersion(documentFixture, EDITOR_PROTOCOL_VERSION + 1));

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.reason).toBe("version");
      expect(result.failure.message).toContain(String(EDITOR_PROTOCOL_VERSION + 1));
      expect(result.failure.message).toContain(String(EDITOR_PROTOCOL_VERSION));
      expect(result.failure.clientVersion).toBe(EDITOR_PROTOCOL_VERSION + 1);
      expect(result.failure.serverVersion).toBe(EDITOR_PROTOCOL_VERSION);
    }
  });

  it("rejects an unknown tag, and a document frame without text", () => {
    const unknownTag = decodeEditorMessage(
      `{"_tag":"nope","editorProtocolVersion":${EDITOR_PROTOCOL_VERSION}}`,
    );
    const missingText = decodeEditorMessage(
      `{"_tag":"document","editorProtocolVersion":${EDITOR_PROTOCOL_VERSION},"path":""}`,
    );

    expect(Result.isFailure(unknownTag)).toBe(true);
    expect(Result.isFailure(missingText)).toBe(true);
  });

  it("keeps editorProtocolVersion and the page's protocolVersion apart", () => {
    const pageReady = encodeServerMessage({
      _tag: "ready",
      protocolVersion: PROTOCOL_VERSION,
      title: null,
      fileName: "a.md",
    });
    const editorReady = encodeEditorMessage(fixtures.ready);

    expect(Result.isFailure(decodeEditorMessage(pageReady))).toBe(true);
    expect(Result.isFailure(decodeServerMessage(editorReady))).toBe(true);
  });

  it.effect("pins the tag, field, and version table against a regenerate", () =>
    Effect.gen(function* () {
      const committed = yield* manifestOf();
      const schemaShapes = shapes();

      expect(EDITOR_PROTOCOL_VERSION).toBe(pinned.version);
      expect(committed.editorProtocolVersion).toBe(pinned.version);
      expect(additiveViolations(pinned, ADDITIVE, schemaShapes, stageValues())).toEqual([]);
      expect(additiveViolations(pinned, ADDITIVE, schemaShapes, committed.stages)).toEqual([]);

      const expectedTags = new Set([...pinned.tags, ...ADDITIVE.tags]);
      expect(new Set(committed.tags)).toEqual(expectedTags);
      expect(new Set(Arr.map(schemaShapes, (shape) => shape.tag))).toEqual(expectedTags);
      expect(new Set(Arr.map(committed.cases, (entry) => entry.tag))).toEqual(expectedTags);

      for (const shape of schemaShapes) {
        const expected = (pinned.tags as readonly string[]).includes(shape.tag)
          ? pinned.fields[shape.tag as keyof typeof pinned.fields]
          : ADDITIVE.fields[shape.tag as keyof typeof ADDITIVE.fields];
        expect(shape.fields, shape.tag).toEqual(expected);
        expect(committed.fields[shape.tag], shape.tag).toEqual(expected);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("fails a breaking baseline edit and an unlisted additive field", () => {
    const schemaShapes = shapes();

    const renamed = structuredClone(ADDITIVE) as unknown as {
      tags: string[];
      fields: Record<string, string[]>;
      optionalFields: Record<string, string[]>;
      stages: string[];
    };
    renamed.fields.cursor = ["_tag", "editorProtocolVersion", "cursorLine", "fraction"];
    expect(additiveViolations(pinned, renamed, schemaShapes, stageValues())).toHaveLength(1);

    const baseline = structuredClone(pinned) as unknown as {
      version: number;
      tags: string[];
      fields: Record<string, string[]>;
      optionalFields: Record<string, string[]>;
      stages: string[];
    };
    baseline.fields.document = ["_tag", "editorProtocolVersion", "content", "text"];
    expect(additiveViolations(baseline, ADDITIVE, schemaShapes, stageValues())).toHaveLength(1);
  });

  it("accepts each closed stage value and rejects an unknown one", () => {
    const stages = ["bind", "protocol", "render", "client", "config", "export"];

    for (const stage of stages) {
      const message = decode(
        encodeEditorMessage({
          _tag: "error",
          editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
          stage: stage as "bind" | "protocol" | "render" | "client" | "config" | "export",
          message: stage,
        }),
      );
      expect(message._tag === "error" ? message.stage : null).toBe(stage);
    }

    const unknown = decodeEditorMessage(
      `{"_tag":"error","editorProtocolVersion":${EDITOR_PROTOCOL_VERSION},"stage":"export-ish","message":"x"}`,
    );
    expect(Result.isFailure(unknown)).toBe(true);
  });

  it.effect("decodes each export member and lists it as additive while the baseline holds", () =>
    Effect.gen(function* () {
      for (const tag of ["export", "exportProgress", "exportResult", "exportCancel"] as const) {
        expect(decode(encodeEditorMessage(fixtures[tag])), tag).toEqual(fixtures[tag]);
      }

      const schemaShapes = shapes();
      const committed = yield* manifestOf();

      expect(additiveViolations(pinned, ADDITIVE, schemaShapes, stageValues())).toEqual([]);
      expect(additiveViolations(pinned, ADDITIVE, schemaShapes, committed.stages)).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("rejects an export request whose format is not the closed pair", () => {
    const invalid = `{"_tag":"export","editorProtocolVersion":${EDITOR_PROTOCOL_VERSION},"path":"/tmp/a.md","text":"# a\n","destination":"/tmp/a.docx","format":"docx","options":[]}`;

    expect(Result.isFailure(decodeEditorMessage(invalid))).toBe(true);
  });
});
