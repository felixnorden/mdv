// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { NodeHttpServer } from "@effect/platform-node";
import {
  DocumentSessionLayer,
  RenderError,
  resolveLine,
  type BlockId,
  type CursorBlock,
  type DocumentModel,
  type RenderOptions,
} from "@mdv/core";
import { MAX_FRAME_BYTES, encodeFrame } from "@mdv/core/editor-frame";
import {
  EDITOR_PROTOCOL_VERSION,
  type ConfigurationMessage,
  type DiagnosticsMessage,
  type DocumentMessage,
  type ServerToEditorMessage,
} from "@mdv/core/editor-protocol";
import type {
  CursorMessage,
  MentionDiagnostics,
  ServerMessage,
  SessionMessage,
} from "@mdv/core/protocol";
import { EXPORT_OPTION_KEYS } from "@mdv/core/export";
import {
  Array as Arr,
  Cause,
  Context,
  Deferred,
  Clock,
  Effect,
  Fiber,
  Layer,
  Option,
  Order,
  Path,
  Queue,
  Scope,
  Stream,
  String as Str,
  pipe,
} from "effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpServer from "effect/http/HttpServer";
import { Digest } from "effect/crypto";
import { describe, expect } from "vitest";

import {
  runEditorSession,
  PageError,
  type PageExportHandlers,
  type PageHandle,
} from "./editor-session.ts";
import { ExportFailure } from "./export/build.ts";
import type { ExportObservation, ExportSlotRequest, ExportServices } from "./export/slot.ts";
import { BuildError } from "./lifecycle.ts";
import { PreviewSession, PreviewSessionLayer } from "./preview-session.ts";
import { startServer } from "./server.ts";
import { createFrameSource } from "./sources/frame-source.ts";
import { fetchResponse } from "./test-http.ts";
import { PlatformTestLayer } from "./test-platform.ts";

const documentOf = (text: string, path = "/docs/a.md"): DocumentMessage => ({
  _tag: "document",
  editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
  path,
  text,
});

const configurationOf = (
  values: readonly { readonly key: string; readonly value: unknown; readonly source: string }[],
): ConfigurationMessage => ({
  _tag: "configuration",
  editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
  values,
});

const mentionsOf = (count: number): MentionDiagnostics => ({
  counts: { lookup_failed: count },
  identities: [{ raw: "<@123456789012345678>", kind: "user", reason: "lookup_failed" }],
  documentLevel: [],
});

const diagnosticsFrames = (
  written: readonly ServerToEditorMessage[],
): readonly DiagnosticsMessage[] =>
  Arr.filter(written, (message): message is DiagnosticsMessage => message._tag === "diagnostics");

const modelOf = (): DocumentModel => ({
  title: null,
  optionsHash: "options",
  headings: [],
  blocks: [],
});

const renderWithMentions =
  (mentionsFor: (text: string) => MentionDiagnostics | undefined) => (text: string) => {
    const mentions = mentionsFor(text);
    return Effect.succeed({
      ...modelOf(),
      ...(mentions === undefined ? {} : { mentions }),
    });
  };

/** The last handler set the session published; a later `null` clears it. */
const lastPublished = (published: readonly (PageExportHandlers | null)[]): PageExportHandlers => {
  const handlers = Option.getOrUndefined(
    Arr.findLast(published, (candidate): candidate is PageExportHandlers => candidate !== null),
  );
  if (handlers === undefined) throw new Error("the session published no page export handlers");
  return handlers;
};

/** Yield until the predicate holds; a forked job reports on its own schedule. */
const until = (predicate: () => boolean): Effect.Effect<void> =>
  Effect.gen(function* () {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (predicate()) return;
      yield* Effect.yieldNow;
    }
    throw new Error("the session never reached the expected state");
  });

const fixtureBlocks = [
  { id: "b1" as BlockId, range: { startLine: 1, endLine: 4 } },
  { id: "b2" as BlockId, range: { startLine: 5, endLine: 9 } },
  { id: "b3" as BlockId, range: { startLine: 10, endLine: 12 } },
];

const modelOfWithText = (text: string): DocumentModel => ({
  title: null,
  optionsHash: "options",
  headings: [],
  blocks: [
    {
      range: { startLine: 1, endLine: 1 },
      kind: "heading",
      hash: "heading",
      hast: [{ type: "text", value: text }],
    },
  ],
});

const textOf = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Arr.isArray(node)) return Arr.join(Arr.map(node, textOf), "");
  if (node === null || typeof node !== "object") return "";
  const value = (node as { readonly value?: unknown }).value;
  if (typeof value === "string") return value;
  const children = (node as { readonly children?: unknown }).children;
  return Arr.isArray(children) ? Arr.join(Arr.map(children, textOf), "") : "";
};

/** The default bound page, for a custom `startPage` that has nothing to record. */
const fakePage = (): PageHandle => ({
  url: "http://127.0.0.1:4321/",
  push: () => Effect.void,
  pushSession: () => Effect.void,
  pushCursor: () => Effect.void,
  currentSeq: Effect.succeed(0),
  currentBlocks: Effect.succeed(fixtureBlocks),
  setStylesheet: () => Effect.void,
  publishPageExport: () => Effect.void,
});

const concat = (frames: readonly Uint8Array[]): Uint8Array => {
  const length = Arr.reduce(frames, 0, (total, frame) => total + frame.length);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const frame of frames) {
    result.set(frame, offset);
    offset += frame.length;
  }
  return result;
};

/** The page surface a custom `startPage` receives. */
type StartPageOptions = {
  readonly fileName: string;
  readonly path: string;
  readonly render: (text: string) => Effect.Effect<DocumentModel, RenderError, Digest.Digest>;
  readonly open: (path: string) => Effect.Effect<void>;
};

/** The slot's reporter: an export sends what it observed through it. */
type ReportObservation = (observation: ExportObservation) => Effect.Effect<void>;

type HarnessOptions = {
  readonly chunks?: readonly (readonly Uint8Array[])[];
  readonly startPage?: (options: StartPageOptions) => Effect.Effect<PageHandle, PageError>;
  readonly render?: (
    text: string,
    options: RenderOptions,
  ) => Effect.Effect<DocumentModel, import("@mdv/core").RenderError, Digest.Digest>;
  readonly ensureClient?: Effect.Effect<void, BuildError>;
  readonly stylesheet?: (slot: "markdown" | "code", path: string) => Effect.Effect<string | null>;
  readonly export?: (
    request: ExportSlotRequest,
    report: ReportObservation,
    cancel: Effect.Effect<void>,
  ) => Effect.Effect<ExportObservation, ExportFailure, ExportServices>;
  readonly sinkSuffix?: string;
  readonly sinkGate?: (line: string) => Effect.Effect<void>;
  readonly sessionId?: string;
};

const runSessionMachine = Effect.fnUntraced(function* (options: HarnessOptions = {}) {
  const queue = yield* Queue.unbounded<Uint8Array, Cause.Done>();
  const written: ServerToEditorMessage[] = [];
  const lines: string[] = [];
  const renders: string[] = [];
  const renderOptions: RenderOptions[] = [];
  const pushes: DocumentMessage[] = [];
  const sessions: SessionMessage[] = [];
  const cursors: CursorMessage[] = [];
  const pages: { fileName: string; path: string }[] = [];
  const published: (import("./editor-session.ts").PageExportHandlers | null)[] = [];
  const order: string[] = [];
  let pageSeq = 0;

  const startPage =
    options.startPage ??
    (() =>
      Effect.succeed({
        url: "http://127.0.0.1:4321/",
        push: (document: DocumentMessage) =>
          Effect.sync(() => {
            pushes.push(document);
            pageSeq += 1;
          }),
        pushSession: (member: SessionMessage) =>
          Effect.sync(() => {
            sessions.push(member);
          }),
        pushCursor: (member: CursorMessage) =>
          Effect.sync(() => {
            cursors.push(member);
          }),
        currentSeq: Effect.sync(() => pageSeq),
        currentBlocks: Effect.succeed(fixtureBlocks),
        setStylesheet: () => Effect.void,
        publishPageExport: (handlers) =>
          Effect.sync(() => {
            published.push(handlers);
          }),
      }));

  const fiber = yield* Effect.forkChild(
    runEditorSession({
      input: Stream.fromQueue(queue),
      write: (message) =>
        Effect.sync(() => {
          written.push(message);
          order.push(message._tag === "ready" ? "ready" : "error");
        }),
      startPage: (pageOptions) =>
        Effect.sync(() => {
          pages.push({ fileName: pageOptions.fileName, path: pageOptions.path });
          order.push("bind");
        }).pipe(Effect.andThen(startPage(pageOptions))),
      render: (text, renderOptionsValue) =>
        Effect.sync(() => {
          renders.push(text);
          renderOptions.push(renderOptionsValue);
          order.push("render");
        }).pipe(
          Effect.andThen(options.render?.(text, renderOptionsValue) ?? Effect.succeed(modelOf())),
        ),
      ensureClient: Effect.sync(() => {
        order.push("build");
      }).pipe(Effect.andThen(options.ensureClient ?? Effect.void)),
      stylesheet: options.stylesheet ?? (() => Effect.succeed("/stylesheet/slot/hash")),
      export:
        options.export ??
        ((_request, report) =>
          Effect.gen(function* () {
            const result = {
              _tag: "result" as const,
              outcome: "written" as const,
              fileName: "a.html",
              format: "html" as const,
            };
            yield* report(result);
            return result;
          })),
      resolveCursor: (input) => {
        const resolved = resolveLine(input);
        return resolved === null ? null : { _tag: "cursor", ...resolved };
      },
      sink: {
        write: (line) => {
          const text = options.sinkSuffix === undefined ? line : `${line} ${options.sinkSuffix}`;
          return Effect.sync(() => {
            lines.push(text);
          }).pipe(Effect.andThen(options.sinkGate?.(text) ?? Effect.void));
        },
      },
      sessionId: options.sessionId ?? "session-1",
    }),
  );

  for (const chunk of options.chunks ?? []) {
    Queue.offerUnsafe(queue, concat(chunk));
  }

  return {
    records: {
      written,
      lines,
      renders,
      renderOptions,
      pushes,
      sessions,
      cursors,
      pages,
      order,
      published,
    },
    push: (chunk: readonly Uint8Array[]): Effect.Effect<void> =>
      Effect.sync(() => {
        Queue.offerUnsafe(queue, concat(chunk));
      }),
    /** Ends the stream and joins the session: its one completion reason. */
    finish: Queue.end(queue).pipe(Effect.andThen(Fiber.join(fiber))),
  };
});

/** One session with the platform layers every export path needs, run to its end. */
const runSession = Effect.fnUntraced(
  function* (options: HarnessOptions) {
    const session = yield* runSessionMachine(options);
    return { ...session.records, reason: yield* session.finish };
  },
  Effect.provide([PlatformTestLayer, NodeHttpServer.layerTest]),
);

/**
 * One session left open, so a test can feed a frame while an export is live and
 * then close it with `end`, which ends the stream and joins the session.
 */
const runOpenSession = Effect.fnUntraced(
  function* (options: HarnessOptions) {
    const session = yield* runSessionMachine(options);
    return { ...session.records, push: session.push, end: session.finish };
  },
  Effect.provide([PlatformTestLayer, NodeHttpServer.layerTest]),
);

describe("runEditorSession", () => {
  it.effect("answers ready after one document frame", () =>
    Effect.gen(function* () {
      const run = yield* runSession({ chunks: [[encodeFrame(documentOf("# hello\n"))]] });

      expect(run.written).toEqual([
        {
          _tag: "ready",
          editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
          sessionId: "session-1",
          url: "http://127.0.0.1:4321/",
        },
      ]);
      expect(run.renders).toEqual(["# hello\n"]);
      expect(run.pages).toEqual([{ fileName: "a.md", path: "/docs/a.md" }]);
      expect(run.reason).toBe("eof");
    }),
  );

  it.effect("returns its reason only after the end-line append resolves", () =>
    Effect.gen(function* () {
      const reached = yield* Deferred.make<void>();
      const gate = yield* Deferred.make<void>();

      const fiber = yield* Effect.forkChild(
        runSession({
          chunks: [[encodeFrame(documentOf("# hello\n"))]],
          sinkGate: (line) =>
            Str.startsWith(line, "end reason=")
              ? Deferred.succeed(reached, undefined).pipe(Effect.andThen(Deferred.await(gate)))
              : Effect.void,
        }),
      );

      yield* Deferred.await(reached);

      expect(fiber.pollUnsafe()).toBeUndefined();

      yield* Deferred.succeed(gate, undefined);
      const run = yield* Fiber.join(fiber);

      expect(run.reason).toBe("eof");
      expect(run.lines.at(-1)).toBe("end reason=eof");
    }),
  );

  it.effect("writes one open frame through the single writer for a resolved path", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))]],
        startPage: Effect.fnUntraced(function* (pageOptions: StartPageOptions) {
          yield* pageOptions.open("/docs/target.md");
          return fakePage();
        }),
      });

      expect(run.written).toEqual([
        {
          _tag: "open",
          editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
          path: "/docs/target.md",
        },
        expect.objectContaining({ _tag: "ready" }),
      ]);
      expect(Arr.filter(run.written, (message) => message._tag === "open")).toHaveLength(1);
    }),
  );

  it.effect("an open frame carries no placement instruction", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))]],
        startPage: Effect.fnUntraced(function* (pageOptions: StartPageOptions) {
          yield* pageOptions.open("/docs/target.md");
          return fakePage();
        }),
      });

      const open = Option.getOrUndefined(
        Arr.findFirst(run.written, (message) => message._tag === "open"),
      );
      expect(open).toBeDefined();
      expect(open !== undefined && "line" in open).toBe(false);
      expect(open !== undefined && "window" in open).toBe(false);
      expect(open !== undefined && "fraction" in open).toBe(false);
      expect(open?.editorProtocolVersion).toBe(EDITOR_PROTOCOL_VERSION);
    }),
  );

  it.effect("a second path writes a second open frame and renders nothing more", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))]],
        startPage: Effect.fnUntraced(function* (pageOptions: StartPageOptions) {
          yield* pageOptions.open("/docs/first.md");
          yield* pageOptions.open("/docs/second.md");
          return fakePage();
        }),
      });

      const opens = Arr.filter(run.written, (message) => message._tag === "open");
      expect(Arr.map(opens, (message) => (message._tag === "open" ? message.path : null))).toEqual([
        "/docs/first.md",
        "/docs/second.md",
      ]);
      expect(Arr.filter(run.written, (message) => message._tag === "ready")).toHaveLength(1);
      expect(Arr.filter(run.written, (message) => message._tag === "error")).toHaveLength(0);
      expect(run.renders).toHaveLength(1);
    }),
  );

  it.effect("writes one bind line with an epoch timestamp and no address", () =>
    Effect.gen(function* () {
      // The bind line's epoch is the runtime's clock, so the test reads the same
      // clock instead of the wall clock the runtime may not be using.
      const before = yield* Clock.currentTimeMillis;
      const run = yield* runSession({ chunks: [[encodeFrame(documentOf("# hello\n"))]] });

      const bindLine = Arr.findFirst(run.lines, (line) => Str.startsWith(line, "bind "));
      const bind = Option.getOrUndefined(bindLine);
      const value = Number(
        pipe(
          bindLine,
          Option.flatMap((line) => Str.match(line, /epochMs=(\d+)/)),
          Option.map((match) => match[1]),
          Option.getOrUndefined,
        ),
      );

      expect(bind).toBeDefined();
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(before);
      expect(Arr.join(run.lines, "\n")).not.toContain("http");
    }),
  );

  it.effect("answers one error for an undecodable line and keeps the stream open", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[new TextEncoder().encode("not json\n")], [encodeFrame(documentOf("# after\n"))]],
      });

      expect(run.written).toHaveLength(2);
      expect(run.written[0]).toMatchObject({ _tag: "error", stage: "protocol" });
      expect(run.written[1]).toMatchObject({ _tag: "ready" });
    }),
  );

  it.effect("answers a server-owned message as a protocol error", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [
            encodeFrame({
              _tag: "ready",
              editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
              sessionId: "session",
              url: "http://127.0.0.1:4321/",
            }),
          ],
        ],
      });

      expect(run.written).toEqual([
        expect.objectContaining({
          _tag: "error",
          stage: "protocol",
          message: "unexpected editor message: ready",
        }),
      ]);
    }),
  );

  it.effect("reports both versions and ends the loop on a mismatch", () =>
    Effect.gen(function* () {
      const mismatched = {
        ...documentOf("# old\n"),
        editorProtocolVersion: EDITOR_PROTOCOL_VERSION + 1,
      };
      const run = yield* runSession({
        chunks: [[encodeFrame(mismatched)], [encodeFrame(documentOf("# new\n"))]],
      });

      expect(run.written).toHaveLength(1);
      const [message] = run.written;
      expect(message?._tag).toBe("error");
      if (message?._tag === "error") {
        expect(message.message).toContain(String(EDITOR_PROTOCOL_VERSION + 1));
        expect(message.message).toContain(String(EDITOR_PROTOCOL_VERSION));
      }
      expect(run.reason).toBe("mismatch");
    }),
  );

  it.effect("ends the loop and the process contract on a cap violation", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[new Uint8Array(MAX_FRAME_BYTES + 1)], [encodeFrame(documentOf("# after\n"))]],
      });

      expect(run.written).toHaveLength(1);
      expect(run.written[0]).toMatchObject({ _tag: "error", stage: "protocol" });
      expect(run.reason).toBe("fatal");
    }),
  );

  it.effect("ends the loop at end-of-input", () =>
    Effect.gen(function* () {
      const run = yield* runSession({});

      expect(run.reason).toBe("eof");
      expect(run.lines.at(-1)).toContain("eof");
    }),
  );

  it.effect("keeps frame order when one chunk holds two documents", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# first\n")), encodeFrame(documentOf("# second\n"))]],
      });

      expect(run.written).toHaveLength(1);
      expect(run.written[0]?._tag).toBe("ready");
      expect(run.renders).toEqual(["# first\n", "# second\n"]);
    }),
  );

  it.effect(
    "session answers an export request with one result frame when the exporter writes",
    () =>
      Effect.gen(function* () {
        const run = yield* runSession({
          chunks: [
            [
              encodeFrame(documentOf("# hello\n")),
              encodeFrame({
                _tag: "export",
                editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
                path: "/docs/a.md",
                text: "# hello\n",
                destination: "/tmp/a.html",
                format: "html",
                options: [],
              }),
            ],
          ],
        });

        expect(Arr.map(run.written, (message) => message._tag)).toEqual(["ready", "exportResult"]);
        const result = run.written.at(-1);
        expect(result?._tag === "exportResult" ? result.outcome : null).toBe("written");
        expect(run.pushes).toHaveLength(1);
      }),
  );

  it.effect("session forwards cancel to the running job without waiting for a report", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [
            encodeFrame(documentOf("# hello\n")),
            encodeFrame({
              _tag: "export",
              editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
              path: "/docs/a.md",
              text: "# hello\n",
              destination: "/tmp/a.html",
              format: "html",
              options: [],
            }),
            encodeFrame({
              _tag: "exportCancel",
              editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
            }),
          ],
        ],
        export: Effect.fnUntraced(function* (
          _input: ExportSlotRequest,
          report: ReportObservation,
          cancel: Effect.Effect<void>,
        ) {
          yield* report({ _tag: "progress", stage: "build", fraction: 0.5 });
          yield* cancel;
          const result = {
            _tag: "result" as const,
            outcome: "cancelled" as const,
            fileName: "a.html",
            format: "html" as const,
          };
          yield* report(result);
          return result;
        }),
      });

      expect(Arr.map(run.written, (message) => message._tag)).toEqual([
        "ready",
        "exportProgress",
        "exportResult",
      ]);
      const result = run.written.at(-1);
      expect(result?._tag === "exportResult" ? result.outcome : null).toBe("cancelled");
    }),
  );

  it.effect(
    "a page request reaches the slot and is mirrored only to the requesting connection",
    () =>
      Effect.gen(function* () {
        const requested: import("./export/slot.ts").ExportSlotRequest[] = [];
        const run = yield* runSession({
          chunks: [[encodeFrame(documentOf("# hello\n"))]],
          export: Effect.fnUntraced(function* (
            request: ExportSlotRequest,
            report: ReportObservation,
          ) {
            requested.push(request);
            yield* report({ _tag: "progress", stage: "print", fraction: 0.5 });
            const result = {
              _tag: "result" as const,
              outcome: "written" as const,
              fileName: "a.html",
              format: "html" as const,
            };
            yield* report(result);
            return result;
          }),
        });

        const handlers = lastPublished(run.published);
        const frames: ServerMessage[] = [];
        yield* handlers
          .request({ format: "html", send: (message) => frames.push(message) })
          .pipe(Effect.provide(PlatformTestLayer));
        yield* until(() => frames.length === 2);

        expect(requested[0]?.source).toBe("# hello\n");
        expect(requested[0]?.sourcePath).toBe("/docs/a.md");
        expect(requested[0]?.format).toBe("html");
        expect(requested[0]?.destination).toBeNull();
        expect(requested[0]?.browser).toBeNull();
        const options = requested[0]?.options as readonly { readonly key: string }[];
        expect(Arr.map(options, (entry) => entry.key)).toContain("export.format");
        expect(Arr.map(frames, (message) => message._tag)).toEqual([
          "exportProgress",
          "exportResult",
        ]);
        expect(frames.at(-1)).toEqual({
          _tag: "exportResult",
          outcome: "written",
          fileName: "a.html",
          format: "html",
        });
      }),
  );

  it.effect("the page export carries the two resolved slots beside the nine-name envelope", () =>
    Effect.gen(function* () {
      const requested: import("./export/slot.ts").ExportSlotRequest[] = [];
      const run = yield* runSession({
        chunks: [
          [
            encodeFrame(
              configurationOf([
                {
                  key: "theme.code_light",
                  value: "light-plus",
                  source: "setup:theme.code_light",
                },
              ]),
            ),
            encodeFrame(documentOf("# hello\n")),
          ],
        ],
        export: Effect.fnUntraced(function* (
          request: ExportSlotRequest,
          report: ReportObservation,
        ) {
          requested.push(request);
          const result = {
            _tag: "result" as const,
            outcome: "written" as const,
            fileName: "a.html",
            format: "html" as const,
          };
          yield* report(result);
          return result;
        }),
      });

      const handlers = lastPublished(run.published);
      const frames: ServerMessage[] = [];
      yield* handlers
        .request({
          format: "html",
          codeThemeLight: "github-light",
          codeThemeDark: "catppuccin-mocha",
          send: (message) => frames.push(message),
        })
        .pipe(Effect.provide(PlatformTestLayer));
      yield* until(() => frames.length === 1);

      const request = requested[0];
      expect(request?.pageCodeThemes).toEqual({
        light: "github-light",
        dark: "catppuccin-mocha",
      });
      const options = request?.options as readonly { readonly key: string }[];
      expect(Arr.map(options, (entry) => entry.key)).toEqual([...EXPORT_OPTION_KEYS]);
      expect(Arr.map(options, (entry) => entry.key)).not.toContain("theme.page_light");
      expect(Arr.some(options, (entry) => entry.key === "pageCodeThemes")).toBe(false);
    }),
  );

  it.effect(
    "a cancel with nothing running answers one cancelled result naming the last request",
    () =>
      Effect.gen(function* () {
        const run = yield* runSession({
          chunks: [[encodeFrame(documentOf("# hello\n"))]],
          export: Effect.fnUntraced(function* (
            _request: ExportSlotRequest,
            report: ReportObservation,
          ) {
            const result = {
              _tag: "result" as const,
              outcome: "written" as const,
              fileName: "a.html",
              format: "html" as const,
            };
            yield* report(result);
            return result;
          }),
        });

        const handlers = lastPublished(run.published);
        const requested: ServerMessage[] = [];
        yield* handlers
          .request({ format: "html", send: (message) => requested.push(message) })
          .pipe(Effect.provide(PlatformTestLayer));
        yield* until(() => requested.length === 1);

        const frames: ServerMessage[] = [];
        yield* handlers
          .cancel((message) => frames.push(message))
          .pipe(Effect.provide(PlatformTestLayer));

        expect(frames).toEqual([
          { _tag: "exportResult", outcome: "cancelled", fileName: "a.html", format: "html" },
        ]);
      }),
  );

  it.effect("a refused second request cannot take the running request's cancel", () =>
    Effect.gen(function* () {
      let attempts = 0;
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))]],
        export: Effect.fnUntraced(function* (
          _request: ExportSlotRequest,
          report: ReportObservation,
          cancel: Effect.Effect<void>,
        ) {
          attempts += 1;
          if (attempts > 1) {
            return yield* ExportFailure.make({
              stage: "busy",
              message: "Markdown Viewer: an export to /docs/a.html as html is already running.",
            });
          }

          yield* report({ _tag: "progress", stage: "build", fraction: 0.5 });
          yield* cancel;
          const result = {
            _tag: "result" as const,
            outcome: "cancelled" as const,
            fileName: "a.html",
            format: "html" as const,
          };
          yield* report(result);
          return result;
        }),
      });

      const handlers = lastPublished(run.published);
      const first: ServerMessage[] = [];
      const second: ServerMessage[] = [];
      yield* handlers
        .request({ format: "html", send: (message) => first.push(message) })
        .pipe(Effect.provide(PlatformTestLayer));
      yield* until(() => first.length === 1);

      // The refused request arrives while the first one is still building.
      yield* handlers
        .request({ format: "pdf", send: (message) => second.push(message) })
        .pipe(Effect.provide(PlatformTestLayer));
      yield* until(() => second.length === 1);

      // The first request's own cancel still reaches its job.
      yield* handlers
        .cancel((message) => first.push(message))
        .pipe(Effect.provide(PlatformTestLayer));
      yield* until(() => first.length === 2);

      expect(second).toEqual([
        {
          _tag: "error",
          stage: "export",
          message: "Markdown Viewer: an export to /docs/a.html as html is already running.",
          failureStage: "busy",
        },
      ]);
      expect(first.at(-1)).toEqual({
        _tag: "exportResult",
        outcome: "cancelled",
        fileName: "a.html",
        format: "html",
      });
      expect(Arr.map(run.written, (message) => message._tag)).toEqual(["ready"]);
    }),
  );

  it.effect("a second editor export cannot take the running export's cancel", () =>
    Effect.gen(function* () {
      const attempts: { cancelled: boolean }[] = [];
      const run = yield* runSession({
        chunks: [
          [
            encodeFrame(documentOf("# hello\n")),
            encodeFrame({
              _tag: "export",
              editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
              path: "/docs/a.md",
              text: "# hello\n",
              destination: "/docs/a.html",
              format: "html",
              options: [],
            }),
            encodeFrame({
              _tag: "export",
              editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
              path: "/docs/a.md",
              text: "# hello\n",
              destination: "/docs/a.pdf",
              format: "pdf",
              options: [],
            }),
            encodeFrame({
              _tag: "exportCancel",
              editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
            }),
          ],
        ],
        export: Effect.fnUntraced(function* (
          _input: ExportSlotRequest,
          report: ReportObservation,
          cancel: Effect.Effect<void>,
        ) {
          const record = { cancelled: false };
          attempts.push(record);
          // The slot's admission refuses the second request; it must answer
          // its own frame and leave the first request's cancel alone.
          if (attempts.length > 1) {
            return yield* ExportFailure.make({
              stage: "busy",
              message: "Markdown Viewer: an export is already running.",
            });
          }

          yield* report({ _tag: "progress", stage: "build", fraction: 0.5 });
          yield* cancel;
          record.cancelled = true;
          const result = {
            _tag: "result" as const,
            outcome: "cancelled" as const,
            fileName: "a.html",
            format: "html" as const,
          };
          yield* report(result);
          return result;
        }),
      });

      expect(attempts).toEqual([{ cancelled: true }, { cancelled: false }]);
      expect(
        Arr.sort(
          Arr.map(run.written, (message) => message._tag),
          Order.String,
        ),
      ).toEqual(Arr.sort(["error", "exportProgress", "exportResult", "ready"], Order.String));
      expect(
        pipe(
          run.written,
          Arr.filter((message) => message._tag === "error"),
          Arr.map((message) => (message._tag === "error" ? message.message : "")),
        ),
      ).toEqual(["Markdown Viewer: an export is already running."]);
      expect(
        pipe(
          run.written,
          Arr.filter((message) => message._tag === "exportResult"),
          Arr.map((message) => (message._tag === "exportResult" ? message.outcome : "")),
        ),
      ).toEqual(["cancelled"]);
    }),
  );

  it.effect("a page cancel answers its own connection and leaves the editor's export", () =>
    Effect.gen(function* () {
      const gate = yield* Deferred.make<void>();
      const outcome: string[] = [];
      const started: string[] = [];
      const run = yield* runOpenSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))]],
        // Held open until the test releases it, so the cancel arrives while the
        // job is live. This job is never the one cancelled, so it reports a
        // written result and no cancel reaches its own signal.
        export: Effect.fnUntraced(function* (_input: ExportSlotRequest, report: ReportObservation) {
          started.push("start");
          yield* Deferred.await(gate);
          outcome.push("released");
          const result = {
            _tag: "result" as const,
            outcome: "written" as const,
            fileName: "a.html",
            format: "html" as const,
          };
          yield* report(result);
          return result;
        }),
      });
      yield* until(() => run.published.length === 1);

      // The editor starts an export, so the slot's one job is not the page's.
      yield* run.push([
        encodeFrame({
          _tag: "export",
          editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
          path: "/docs/a.md",
          text: "# hello\n",
          destination: "/docs/a.html",
          format: "html",
          options: [],
        }),
      ]);
      yield* until(() => started.length === 1);

      // The page has no request of its own. Its cancel settles here, and the
      // editor's job keeps running: its result frame goes to the editor.
      const page: ServerMessage[] = [];
      yield* lastPublished(run.published)
        .cancel((message) => page.push(message))
        .pipe(Effect.provide(PlatformTestLayer));
      yield* Deferred.succeed(gate, undefined);
      yield* until(() => run.written.length === 2);
      yield* run.end;

      expect(page).toEqual([
        {
          _tag: "exportResult",
          outcome: "cancelled",
          fileName: "a.pdf",
          format: "pdf",
        },
      ]);
      expect(outcome).toEqual(["released"]);
      expect(Arr.map(run.written, (message) => message._tag)).toEqual(["ready", "exportResult"]);
      const result = run.written.at(-1);
      expect(result?._tag === "exportResult" ? result.outcome : null).toBe("written");
    }),
  );

  it.effect("an editor cancel answers its own connection and leaves the page's request", () =>
    Effect.gen(function* () {
      const gate = yield* Deferred.make<void>();
      const outcome: string[] = [];
      const started: string[] = [];
      const run = yield* runOpenSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))]],
        // Held open until the test releases it, so the cancel arrives while the
        // job is live. This job is never the one cancelled, so it reports a
        // written result and no cancel reaches its own signal.
        export: Effect.fnUntraced(function* (_input: ExportSlotRequest, report: ReportObservation) {
          started.push("start");
          yield* Deferred.await(gate);
          outcome.push("released");
          const result = {
            _tag: "result" as const,
            outcome: "written" as const,
            fileName: "a.html",
            format: "html" as const,
          };
          yield* report(result);
          return result;
        }),
      });
      yield* until(() => run.published.length === 1);

      const page: ServerMessage[] = [];
      yield* lastPublished(run.published)
        .request({ format: "html", send: (message) => page.push(message) })
        .pipe(Effect.provide(PlatformTestLayer));
      yield* until(() => started.length === 1);

      // The editor has no job of its own, so it is told so, and the page's
      // export is left to finish and answer the page.
      yield* run.push([encodeFrame({ _tag: "exportCancel", editorProtocolVersion: 1 })]);
      yield* until(() => run.written.length === 2);
      yield* Deferred.succeed(gate, undefined);
      yield* until(() => page.length === 1);
      yield* run.end;

      expect(run.written.at(-1)).toEqual({
        _tag: "error",
        editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
        stage: "export",
        message: "Markdown Viewer: no export is running.",
      });
      expect(outcome).toEqual(["released"]);
      expect(Arr.map(page, (message) => message._tag)).toEqual(["exportResult"]);
      const result = page.at(-1);
      expect(result?._tag === "exportResult" ? result.outcome : null).toBe("written");
    }),
  );

  it.effect("a cancel on a fresh connection derives its answer from the live session", () =>
    Effect.gen(function* () {
      const run = yield* runSession({ chunks: [[encodeFrame(documentOf("# hello\n"))]] });

      const frames: ServerMessage[] = [];
      yield* lastPublished(run.published)
        .cancel((message) => frames.push(message))
        .pipe(Effect.provide(PlatformTestLayer));

      expect(frames).toEqual([
        { _tag: "exportResult", outcome: "cancelled", fileName: "a.pdf", format: "pdf" },
      ]);
    }),
  );

  it.effect("never writes a log line to the frame stream", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))], [new TextEncoder().encode("bad\n")]],
        sinkSuffix: "MARKER-7f3a",
      });

      const frames = pipe(
        run.written,
        Arr.map((message) => {
          if (message._tag === "ready")
            return `${message._tag} ${message.sessionId} ${message.url}`;
          if (message._tag === "open") return `${message._tag} ${message.path}`;
          if (message._tag === "error")
            return `${message._tag} ${message.stage} ${message.message}`;
          return message._tag;
        }),
        Arr.join(" "),
      );

      expect(Arr.join(run.lines, "\n")).toContain("MARKER-7f3a");
      expect(frames).not.toContain("MARKER-7f3a");
    }),
  );

  it.effect("answers ready with the page address after the first rendered document", () =>
    Effect.gen(function* () {
      const run = yield* runSession({ chunks: [[encodeFrame(documentOf("# hello\n"))]] });

      const ready = run.written[0];
      expect(ready?._tag).toBe("ready");
      if (ready?._tag === "ready") {
        expect(ready.url).toBe("http://127.0.0.1:4321/");
        expect(ready.sessionId.length).toBeGreaterThan(0);
      }
      expect(run.pages).toEqual([{ fileName: "a.md", path: "/docs/a.md" }]);
      expect(run.order.indexOf("ready")).toBeGreaterThan(run.order.indexOf("render"));
    }),
  );

  it.effect("binds after the first document and builds the client there", () =>
    Effect.gen(function* () {
      const run = yield* runSession({ chunks: [[encodeFrame(documentOf("# hello\n"))]] });

      expect(run.order.slice(0, 4)).toEqual(["bind", "build", "render", "ready"]);
    }),
  );

  it.effect("answers no ready when the first render fails", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))]],
        render: () => Effect.fail(RenderError.make({ stage: "parse", line: 1, message: "boom" })),
      });

      expect(run.written).toHaveLength(1);
      expect(run.written[0]).toMatchObject({ _tag: "error", stage: "render" });
      expect(Arr.some(run.written, (message) => message._tag === "ready")).toBe(false);
      expect(run.reason).toBe("render");
    }),
  );

  it.effect("answers a client error when the build fails", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))]],
        ensureClient: Effect.fail(BuildError.make({ message: "vite failed" })),
      });

      expect(run.written).toHaveLength(1);
      expect(run.written[0]).toMatchObject({ _tag: "error", stage: "client" });
      expect(Arr.some(run.written, (message) => message._tag === "ready")).toBe(false);
      expect(run.reason).toBe("client");
    }),
  );

  it.effect("answers an error when the page cannot bind", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))]],
        startPage: () => Effect.fail(PageError.make({ message: "port busy" })),
      });

      expect(run.written).toHaveLength(1);
      expect(run.written[0]).toMatchObject({ _tag: "error", stage: "bind" });
      expect(run.reason).toBe("bind");
    }),
  );

  it.effect("answers one snapshot and no second ready for a later document", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# first\n"))], [encodeFrame(documentOf("# second\n"))]],
      });

      expect(run.written).toHaveLength(1);
      expect(run.written[0]?._tag).toBe("ready");
      expect(run.pushes).toHaveLength(2);
      expect(run.reason).toBe("eof");
    }),
  );

  it.effect("a rebind pushes one session member with the new file name and title", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# one\n", "/docs/a.md"))],
          [encodeFrame(documentOf("# two\n", "/other/b.md"))],
        ],
        render: (text) =>
          Effect.succeed({
            ...modelOf(),
            title: Str.includes(text, "two") ? "Notes B" : null,
          }),
      });

      const rebound = Arr.filter(run.sessions, (member) => member.fileName === "b.md");
      expect(rebound).toHaveLength(1);
      expect(rebound[0]?.title).toBe("Notes B");
      expect(run.sessions[0]?.fileName).toBe("a.md");
    }),
  );

  it.effect("keeps the row and the page when a later render fails", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# first\n"))], [encodeFrame(documentOf("# boom\n"))]],
        render: (text) =>
          Str.includes(text, "boom")
            ? Effect.fail(RenderError.make({ stage: "parse", line: 1, message: "boom" }))
            : Effect.succeed(modelOf()),
      });

      expect(Arr.map(run.written, (message) => message._tag)).toEqual(["ready", "error"]);
      expect(run.written[1]).toMatchObject({ stage: "render" });
      expect(run.pushes).toHaveLength(1);
      expect(run.reason).toBe("eof");
    }),
  );

  it.effect("a rebound document moves the local root", () =>
    Effect.gen(function* () {
      const source = yield* createFrameSource({
        render: () => Effect.succeed(modelOf()),
        refine: () => Effect.succeed(modelOf()),
      }).pipe(Effect.provide(PlatformTestLayer));
      yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# one\n", "/docs/a.md"))],
          [encodeFrame(documentOf("# two\n", "/other/b.md"))],
        ],
        startPage: () =>
          Effect.succeed({
            url: "http://127.0.0.1:4321/",
            push: source.push,
            pushSession: () => Effect.void,
            pushCursor: () => Effect.void,
            currentSeq: Effect.succeed(1),
            currentBlocks: Effect.succeed(fixtureBlocks),
            setStylesheet: () => Effect.void,
            publishPageExport: () => Effect.void,
          }),
      });

      const localRoot = yield* source.localRoot;
      expect(localRoot).toBe("/other");
    }),
  );

  it.effect("a cursor frame sends one page cursor member and calls no render", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame({
              _tag: "cursor",
              editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
              line: 7,
              fraction: 0.5,
            }),
          ],
        ],
      });

      expect(run.renders).toHaveLength(1);
      expect(run.cursors).toEqual([
        { _tag: "cursor", blockId: "b2", line: 7, fraction: 0.5, seq: 1 },
      ]);
      expect(Arr.map(run.written, (message) => message._tag)).toEqual(["ready"]);
    }),
  );

  it.effect("a cursor outside every block sends nothing", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame({
              _tag: "cursor",
              editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
              line: 40,
              fraction: 0.5,
            }),
          ],
        ],
      });

      expect(run.renders).toHaveLength(1);
      expect(run.cursors).toHaveLength(0);
      expect(Arr.map(run.written, (message) => message._tag)).toEqual(["ready"]);
    }),
  );

  it.effect("serves the pushed text at the page address", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const clientDir = yield* fileSystem
        .makeTempDirectory({ prefix: "mdv-editor-page-" })
        .pipe(Effect.orDie);
      yield* fileSystem
        .writeFileString(path.join(clientDir, "index.html"), "page")
        .pipe(Effect.orDie);

      const httpContext = yield* Effect.context<
        | HttpServer.HttpServer
        | HttpPlatform.HttpPlatform
        | FileSystem.FileSystem
        | Digest.Digest
        | Path.Path
      >();
      let snapshot: Effect.Effect<ServerMessage | null> = Effect.succeed(null);

      const startPage = Effect.fnUntraced(function* (options: {
        fileName: string;
        path: string;
        render: (text: string) => Effect.Effect<DocumentModel, RenderError, Digest.Digest>;
        refine: (text: string) => Effect.Effect<DocumentModel, RenderError, Digest.Digest>;
      }) {
        const source = yield* createFrameSource({
          render: options.render,
          refine: options.refine,
        });
        const pageScope = yield* Scope.make();
        const pageContext = yield* Layer.build(
          PreviewSessionLayer(source.deps).pipe(Layer.provide(DocumentSessionLayer)),
        ).pipe(Effect.provideService(Scope.Scope, pageScope));
        const preview = Context.get(pageContext, PreviewSession);
        snapshot = preview.currentSnapshot;

        const handle = yield* startServer({
          clientDir,
          localRoot: null,
          imageRoot: null,
          fileName: options.fileName,
          title: null,
          currentSnapshot: preview.currentSnapshot,
          currentSession: Effect.succeed(null),
          currentCursor: Effect.succeed(null),
          stylesheets: Effect.succeed({ markdown: null, code: null }),
          updates: preview.updates,
        });

        return {
          url: handle.url,
          push: source.push,
          pushSession: () => Effect.void,
          pushCursor: () => Effect.void,
          currentSeq: preview.state.pipe(Effect.map((state) => state?.seq ?? 0)),
          currentBlocks: preview.state.pipe(
            Effect.map((state): readonly CursorBlock[] => state?.blocks ?? []),
          ),
          setStylesheet: () => Effect.void,
          publishPageExport: () => Effect.void,
        };
      }, Effect.provideContext(httpContext));

      const queue = yield* Queue.unbounded<Uint8Array, Cause.Done>();
      const written: ServerToEditorMessage[] = [];
      const readySignal = yield* Deferred.make<Extract<ServerToEditorMessage, { _tag: "ready" }>>();
      const fiber = yield* runEditorSession({
        input: Stream.fromQueue(queue),
        write: (message) =>
          Effect.sync(() => {
            written.push(message);
            if (message._tag === "ready") {
              Deferred.doneUnsafe(readySignal, Effect.succeed(message));
            }
          }),
        startPage,
        render: (text) => Effect.succeed(modelOfWithText(text)),
        ensureClient: Effect.void,
        stylesheet: () => Effect.succeed("/stylesheet/slot/hash"),
        export: () =>
          Effect.succeed({
            _tag: "result",
            outcome: "written",
            fileName: "a.html",
            format: "html",
          }),
        resolveCursor: () => null,
        sink: { write: () => Effect.void },
        sessionId: "session-1",
      }).pipe(Effect.forkChild);

      Queue.offerUnsafe(queue, encodeFrame(documentOf("# from the buffer\n")));

      const readyOption = yield* Deferred.await(readySignal).pipe(
        Effect.timeoutOption("10 seconds"),
      );
      if (Option.isNone(readyOption)) {
        return yield* Effect.die(new Error("no ready frame"));
      }
      const ready = readyOption.value;

      for (let attempt = 0; attempt < 50; attempt += 1) yield* Effect.yieldNow;
      const current = yield* snapshot;
      const response = yield* fetchResponse(ready.url);

      yield* Queue.end(queue);
      yield* Fiber.await(fiber);
      const body = yield* Effect.promise(() => response.text());
      const run = {
        ready,
        current,
        status: response.status,
        body,
      };

      expect(run.status).toBe(200);
      expect(run.body).toBe("page");
      expect(run.ready._tag).toBe("ready");
      expect(run.current?._tag).toBe("snapshot");
      if (run.current?._tag === "snapshot") {
        expect(
          pipe(
            run.current.blocks,
            Arr.map((block) => textOf(block.hast)),
            Arr.join(" "),
          ),
        ).toContain("from the buffer");
      }

      yield* fileSystem.remove(clientDir, { recursive: true }).pipe(Effect.orDie);
    }).pipe(Effect.provide(Layer.merge(PlatformTestLayer, NodeHttpServer.layerTest))),
  );

  it.effect("renders once with the configuration frame that arrives first", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [
            encodeFrame(
              configurationOf([
                {
                  key: "render.markdown_it",
                  value: { breaks: true },
                  source: "setup:render.markdown_it",
                },
              ]),
            ),
            encodeFrame(documentOf("# hello\n")),
          ],
        ],
      });

      expect(run.renders).toHaveLength(1);
      expect(run.renderOptions[0]?.breaks).toBe(true);
      expect(run.written[0]?._tag).toBe("ready");
      expect(run.sessions).toHaveLength(1);
    }),
  );

  it.effect("carries the configured diagnostics level on the session member", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [
            encodeFrame(
              configurationOf([
                {
                  key: "preview.diagnostics",
                  value: "full",
                  source: "setup:preview.diagnostics",
                },
              ]),
            ),
            encodeFrame(documentOf("# hello\n")),
          ],
        ],
      });

      expect(run.sessions[0]?.diagnostics).toBe("full");
    }),
  );

  it.effect("renders a pending model first and emits diagnostics after the refine", () =>
    Effect.gen(function* () {
      let calls = 0;
      const run = yield* runOpenSession({
        render: () =>
          Effect.sync(() => {
            calls += 1;
            return calls === 1
              ? { ...modelOf(), mentionsPending: true }
              : { ...modelOf(), mentions: mentionsOf(1) };
          }),
        chunks: [[encodeFrame(documentOf("# one\n"))]],
      });

      yield* until(() => diagnosticsFrames(run.written).length === 1);
      expect(run.renders).toHaveLength(2);
      expect(diagnosticsFrames(run.written)[0]?.lines).toEqual([
        "1 mention not expanded: the provider did not answer (1).",
      ]);
      yield* run.end;
    }),
  );

  it.effect("sends a render error when the refine fails", () =>
    Effect.gen(function* () {
      let calls = 0;
      const run = yield* runOpenSession({
        render: () =>
          Effect.suspend(() => {
            calls += 1;
            return calls === 1
              ? Effect.succeed({ ...modelOf(), mentionsPending: true })
              : Effect.fail(RenderError.make({ stage: "parse", line: 1, message: "refine boom" }));
          }),
        chunks: [[encodeFrame(documentOf("# one\n"))]],
      });

      yield* until(() => Arr.some(run.written, (message) => message._tag === "error"));
      expect(
        Option.getOrUndefined(Arr.findFirst(run.written, (message) => message._tag === "error")),
      ).toMatchObject({
        _tag: "error",
        stage: "render",
        message: "refine boom",
      });
      yield* run.end;
    }),
  );

  it.effect("drops a stale model refine after a newer document arrives", () =>
    Effect.gen(function* () {
      const firstStarted = yield* Deferred.make<void>();
      const releaseFirst = yield* Deferred.make<void>();
      const secondSeen = yield* Deferred.make<void>();
      let calls = 0;
      const pending = { ...modelOf(), mentionsPending: true };
      const run = yield* runOpenSession({
        render: Effect.fnUntraced(function* () {
          calls += 1;
          if (calls === 1) return pending;
          if (calls === 2) {
            yield* Deferred.succeed(firstStarted, undefined);
            yield* Deferred.await(releaseFirst);
            return { ...modelOf(), mentions: mentionsOf(1) };
          }
          if (calls === 3) {
            yield* Deferred.succeed(secondSeen, undefined);
            return pending;
          }
          return modelOf();
        }),
        chunks: [[encodeFrame(documentOf("# one\n"))]],
      });

      yield* Deferred.await(firstStarted);
      yield* run.push([encodeFrame(documentOf("# two\n"))]);
      yield* Deferred.await(secondSeen);
      yield* Deferred.succeed(releaseFirst, undefined);
      yield* until(() => run.renders.length === 4);

      expect(diagnosticsFrames(run.written)).toHaveLength(0);
      yield* run.end;
    }),
  );

  it.effect(
    "sends one diagnostics frame when the reason set changes and none when only a count moves",
    () =>
      Effect.gen(function* () {
        const run = yield* runOpenSession({
          render: renderWithMentions((text) =>
            text === "# clean\n" ? undefined : mentionsOf(text === "# twice\n" ? 2 : 1),
          ),
          chunks: [[encodeFrame(documentOf("# one\n"))]],
        });

        yield* until(() => run.renders.length === 1);
        expect(diagnosticsFrames(run.written)).toHaveLength(1);
        expect(diagnosticsFrames(run.written)[0]?.lines).toEqual([
          "1 mention not expanded: the provider did not answer (1).",
        ]);

        yield* run.push([encodeFrame(documentOf("# twice\n"))]);
        yield* until(() => run.renders.length === 2);
        expect(diagnosticsFrames(run.written)).toHaveLength(1);

        yield* run.push([encodeFrame(documentOf("# clean\n"))]);
        yield* until(() => run.renders.length === 3);
        expect(diagnosticsFrames(run.written)).toHaveLength(1);

        yield* run.push([
          encodeFrame(
            configurationOf([
              { key: "preview.diagnostics", value: "off", source: "setup:preview.diagnostics" },
            ]),
          ),
        ]);
        yield* until(() => run.sessions.length === 2);
        expect(diagnosticsFrames(run.written)).toHaveLength(1);

        yield* run.end;
      }),
  );

  it.effect("a level change re-emits the frame without a render", () =>
    Effect.gen(function* () {
      const run = yield* runOpenSession({
        render: renderWithMentions(() => mentionsOf(1)),
        chunks: [[encodeFrame(documentOf("# one\n"))]],
      });

      yield* until(() => diagnosticsFrames(run.written).length === 1);
      const rendersBefore = run.renders.length;
      expect(rendersBefore).toBe(1);

      yield* run.push([
        encodeFrame(
          configurationOf([
            { key: "preview.diagnostics", value: "full", source: "setup:preview.diagnostics" },
          ]),
        ),
      ]);
      yield* until(() => diagnosticsFrames(run.written).length === 2);

      expect(run.renders).toHaveLength(rendersBefore);
      expect(diagnosticsFrames(run.written)[1]?.lines).toEqual([
        "1 mention not expanded: the provider did not answer (1).",
        "<@123456789012345678> (user): the provider did not answer.",
      ]);

      yield* run.end;
    }),
  );

  it.effect(
    "renders with defaults when the document arrives first and applies the later configuration",
    () =>
      Effect.gen(function* () {
        const run = yield* runSession({
          chunks: [
            [encodeFrame(documentOf("# hello\n"))],
            [
              encodeFrame(
                configurationOf([
                  {
                    key: "render.markdown_it",
                    value: { breaks: true },
                    source: "setup:render.markdown_it",
                  },
                ]),
              ),
            ],
          ],
        });

        expect(run.renders).toHaveLength(2);
        expect(run.renderOptions[0]?.breaks).toBe(false);
        expect(run.renderOptions[1]?.breaks).toBe(true);
        expect(run.written[0]?._tag).toBe("ready");
      }),
  );

  it.effect("a page-display change sends one session member and calls no render", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame(
              configurationOf([
                { key: "preview.width", value: "1200px", source: "setup:preview.width" },
              ]),
            ),
          ],
        ],
      });

      expect(run.renders).toHaveLength(1);
      expect(run.sessions).toHaveLength(2);
      expect(run.sessions[1]?.width).toBe("1200px");
    }),
  );

  it.effect("a changed page theme pushes one session member and renders nothing", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame(
              configurationOf([
                {
                  key: "theme.page_dark",
                  value: "catppuccin-mocha",
                  source: "setup:theme.page_dark",
                },
              ]),
            ),
          ],
        ],
      });

      expect(run.renders).toHaveLength(1);
      expect(run.sessions).toHaveLength(2);
      expect(run.sessions[1]?.pageThemeDark).toBe("catppuccin-mocha");
      expect(run.sessions[1]?.pageThemeLight).toBeNull();
    }),
  );

  it.effect("a frame naming the same page themes pushes nothing", () =>
    Effect.gen(function* () {
      const frame = encodeFrame(
        configurationOf([
          {
            key: "theme.page_dark",
            value: "catppuccin-mocha",
            source: "setup:theme.page_dark",
          },
        ]),
      );
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))], [frame], [frame]],
      });

      expect(run.renders).toHaveLength(1);
      expect(run.sessions).toHaveLength(2);
    }),
  );

  it.effect("a changed code theme pushes one session member and renders nothing", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame(
              configurationOf([
                {
                  key: "theme.code_dark",
                  value: "catppuccin-mocha",
                  source: "setup:theme.code_dark",
                },
              ]),
            ),
          ],
        ],
      });

      expect(run.renders).toHaveLength(1);
      expect(run.sessions).toHaveLength(2);
      expect(run.sessions[1]?.codeThemeDark).toBe("catppuccin-mocha");
      expect(run.sessions[1]?.codeThemeLight).toBeNull();
    }),
  );

  it.effect("a configuration frame whose values is not an array answers one config error", () =>
    Effect.gen(function* () {
      const malformed = {
        _tag: "configuration",
        editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
        values: { key: "preview.width" },
      } as unknown as ConfigurationMessage;
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))], [encodeFrame(malformed)]],
      });

      expect(run.written.at(-1)).toMatchObject({
        _tag: "error",
        stage: "config",
        message: "invalid configuration: values is not an array",
      });
    }),
  );

  it.effect("a frame replaces the cell, so a reverted key returns to its default", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame(
              configurationOf([
                { key: "preview.width", value: "1200px", source: "setup:preview.width" },
              ]),
            ),
          ],
          [encodeFrame(configurationOf([]))],
        ],
      });

      expect(run.sessions.at(-1)?.width).toBe("1024px");
      expect(run.sessions.at(-1)?._tag).toBe("session");
    }),
  );

  it.effect("a configured stylesheet path that names no file answers one config error", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame(
              configurationOf([
                {
                  key: "theme.markdown_css",
                  value: "/missing.css",
                  source: "setup:theme.markdown_css",
                },
              ]),
            ),
          ],
          [encodeFrame(documentOf("# again\n"))],
        ],
        stylesheet: () => Effect.succeed(null),
      });

      const errors = Arr.filter(run.written, (message) => message._tag === "error");
      expect(errors).toHaveLength(1);
      const [error] = errors;
      expect(error?._tag === "error" ? error.stage : null).toBe("config");
      expect(error?._tag === "error" ? error.message : "").toContain("theme.markdown_css");
      expect(error?._tag === "error" ? error.message : "").toContain("/missing.css");
      expect(run.sessions.at(-1)?.markdownCss).toBeNull();
      expect(run.renders).toHaveLength(2);
    }),
  );

  it.effect("an endpoint-class value applies only at the next start", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame(
              configurationOf([{ key: "server.port", value: 4789, source: "setup:server.port" }]),
            ),
          ],
        ],
      });

      const errors = Arr.filter(run.written, (message) => message._tag === "error");
      expect(errors).toHaveLength(1);
      expect(errors[0]?._tag === "error" ? errors[0].message : "").toContain("server.port");
      expect(errors[0]?._tag === "error" ? errors[0].message : "").toContain("next start");
      expect(run.renders).toHaveLength(1);
    }),
  );

  it.effect("an editor-class change is reported once and never sent", () =>
    Effect.gen(function* () {
      const frame = encodeFrame(
        configurationOf([{ key: "preview.combine", value: true, source: "setup:preview.combine" }]),
      );
      const run = yield* runSession({
        chunks: [[encodeFrame(documentOf("# hello\n"))], [frame], [frame], [frame]],
      });

      const errors = Arr.filter(run.written, (message) => message._tag === "error");
      expect(errors).toHaveLength(1);
      expect(errors[0]?._tag === "error" ? errors[0].message : "").toContain("preview.combine");
      expect(errors[0]?._tag === "error" ? errors[0].message : "").toContain("next start");
      expect(run.renders).toHaveLength(1);
    }),
  );

  it.effect("a render change re-renders exactly once from the retained text", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame(
              configurationOf([
                {
                  key: "render.markdown_it",
                  value: { breaks: true },
                  source: "setup:render.markdown_it",
                },
              ]),
            ),
          ],
        ],
      });

      expect(run.renders).toEqual(["# hello\n", "# hello\n"]);
      expect(run.renderOptions[1]?.breaks).toBe(true);
      expect(run.pushes).toHaveLength(2);
    }),
  );

  it.effect("a rejected value answers one config error with the four fields", () =>
    Effect.gen(function* () {
      const run = yield* runSession({
        chunks: [
          [encodeFrame(documentOf("# hello\n"))],
          [
            encodeFrame(
              configurationOf([
                { key: "scroll.mode", value: "diagonal", source: "setup:scroll.mode" },
              ]),
            ),
          ],
          [encodeFrame(documentOf("# after\n"))],
        ],
      });

      const errors = Arr.filter(run.written, (message) => message._tag === "error");
      expect(errors).toHaveLength(1);
      expect(errors[0]?._tag === "error" ? errors[0].stage : null).toBe("config");
      expect(errors[0]?._tag === "error" ? errors[0].message : "").toBe(
        "invalid configuration: key scroll.mode, expected middle|top|relative, received diagonal, source setup:scroll.mode",
      );
      expect(run.renders).toHaveLength(2);
    }),
  );
});
