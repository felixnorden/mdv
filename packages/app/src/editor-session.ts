// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import type { CursorBlock, DocumentModel, RenderError, RenderOptions } from "@mdv/core";
import { previewTitle } from "@mdv/core";
import {
  configClassOf,
  configKeys,
  configurationErrorMessage,
  projectRenderOptions,
  validateConfiguration,
  type NormalizedConfiguration,
} from "@mdv/core/config";
import { createFrameDecoder, type FrameRead } from "@mdv/core/editor-frame";
import { exportOptionEntries } from "@mdv/core/export";
import {
  EDITOR_PROTOCOL_VERSION,
  EditorErrorMessageSchema,
  type ConfigurationMessage,
  type CursorMessage as EditorCursorMessage,
  type DocumentMessage,
  type EditorMessage,
  type ErrorMessage,
  type ExportMessage,
  type ServerToEditorMessage,
} from "@mdv/core/editor-protocol";
import type {
  CursorMessage as PageCursorMessage,
  DiagnosticsLevel,
  ServerMessage,
  SessionMessage,
} from "@mdv/core/protocol";
import { EMPTY_MENTION_DIAGNOSTICS, ErrorMessageSchema, diagnosticLines } from "@mdv/core/protocol";
import {
  Deferred,
  Effect,
  Equal,
  Fiber,
  FileSystem,
  Match,
  Path,
  Queue,
  Result,
  Schema,
  Stream,
} from "effect";
import { Digest } from "effect/crypto";

import type { ExportFailure } from "./export/build.ts";
import {
  type ExportObservation,
  type ExportServices,
  type ExportSlotRequest,
} from "./export/slot.ts";
import type { BuildError } from "./lifecycle.ts";
import { bindLine, endLine, type LogSink } from "./log-sink.ts";

/** The published page face of the export slot; `null` clears it at teardown. */
export type PageExportHandlers = {
  readonly request: (input: {
    readonly format: "pdf" | "html";
    /** The page's resolved code slots; an older page omits both. */
    readonly codeThemeLight?: string | null;
    readonly codeThemeDark?: string | null;
    readonly send: (message: ServerMessage) => void;
  }) => Effect.Effect<void>;
  readonly cancel: (send: (message: ServerMessage) => void) => Effect.Effect<void>;
};

/** The bound page: its one address, and the channels to its sources. */
export type PageHandle = {
  readonly url: string;
  readonly push: (document: DocumentMessage, force?: boolean) => Effect.Effect<void>;
  readonly pushSession: (member: SessionMessage) => Effect.Effect<void>;
  readonly pushCursor: (member: PageCursorMessage) => Effect.Effect<void>;
  /** The document sequence the page has applied; `0` before the first document. */
  readonly currentSeq: Effect.Effect<number>;
  /** The blocks of the applied document, identities included. */
  readonly currentBlocks: Effect.Effect<readonly CursorBlock[]>;
  /** The file the next stylesheet request for this slot may serve. */
  readonly setStylesheet: (
    slot: "markdown" | "code",
    file: { readonly path: string } | null,
  ) => Effect.Effect<void>;
  /** Publishes the page's face of the export slot, or clears it at teardown. */
  readonly publishPageExport: (handlers: PageExportHandlers | null) => Effect.Effect<void>;
};

export class PageError extends Schema.TaggedError<PageError, { readonly brand: unique symbol }>()(
  "PageError",
  {
    message: Schema.String,
  },
) {}

export type EditorSessionDeps = {
  readonly input: Stream.Stream<Uint8Array>;
  readonly write: (message: ServerToEditorMessage) => Effect.Effect<void>;
  readonly startPage: (options: {
    readonly fileName: string;
    readonly path: string;
    readonly render: (text: string) => Effect.Effect<DocumentModel, RenderError, Digest.Digest>;
    /** The blocking pass behind the page's first fast render. */
    readonly refine: (text: string) => Effect.Effect<DocumentModel, RenderError, Digest.Digest>;
    /** SS-7: the resolved path, handed back to the entrypoint's sink. */
    readonly open: (path: string) => Effect.Effect<void>;
  }) => Effect.Effect<PageHandle, PageError, Digest.Digest | FileSystem.FileSystem | Path.Path>;
  readonly render: (
    text: string,
    options: RenderOptions,
    mentionMode?: "await" | "defer",
  ) => Effect.Effect<DocumentModel, RenderError, Digest.Digest>;
  readonly ensureClient: Effect.Effect<void, BuildError>;
  readonly stylesheet: (slot: "markdown" | "code", path: string) => Effect.Effect<string | null>;
  readonly resolveCursor: (input: {
    readonly blocks: readonly CursorBlock[];
    readonly line: number;
    readonly fraction: number;
    readonly seq: number;
  }) => PageCursorMessage | null;
  /** One wire-neutral export request, its observation sink, and its cancel signal. */
  readonly export: (
    request: ExportSlotRequest,
    report: (observation: ExportObservation) => Effect.Effect<void>,
    cancel: Effect.Effect<void>,
  ) => Effect.Effect<ExportObservation, ExportFailure, ExportServices>;
  readonly sink: LogSink<FileSystem.FileSystem>;
  readonly sessionId: string;
};

/** Only `eof` exits `0`; every other reason exits `1` at the entrypoint. */
export type SessionCompletionReason = "eof" | "fatal" | "mismatch" | "bind" | "client" | "render";

const errorFrame = (
  stage: ErrorMessage["stage"],
  message: string,
  versions?: { readonly clientVersion: number; readonly serverVersion: number },
): ServerToEditorMessage =>
  EditorErrorMessageSchema.make({
    editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
    stage,
    message,
    ...versions,
  });

/** The slot's neutral observations, carried back as the editor wire's frames. */
const observationFrame = (
  observation: ExportObservation,
  destination: string,
): ServerToEditorMessage =>
  Match.value(observation).pipe(
    Match.tag("progress", (progress) => ({
      _tag: "exportProgress" as const,
      editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
      stage: progress.stage,
      fraction: progress.fraction,
    })),
    Match.tag("result", (result) => ({
      _tag: "exportResult" as const,
      editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
      outcome: result.outcome,
      // The editor's copy names the written path; the page's never learns one.
      path: destination,
      format: result.format,
    })),
    Match.exhaustive,
  );

/** The slot's neutral observations, carried back as the page wire's frames. */
const pageObservationFrame = (observation: ExportObservation): ServerMessage =>
  Match.value(observation).pipe(
    Match.tag("progress", (progress) => ({
      _tag: "exportProgress" as const,
      stage: progress.stage,
      fraction: progress.fraction,
    })),
    Match.tag("result", (result) => ({
      _tag: "exportResult" as const,
      outcome: result.outcome,
      // The page never learns a path: the destination's base name is all it gets.
      fileName: result.fileName,
      format: result.format,
    })),
    Match.exhaustive,
  );

/** The page wire's one error shape; the editor's `errorFrame` carries its own version. */
const pageErrorFrame = (message: string, failureStage?: string): ServerMessage =>
  ErrorMessageSchema.make({
    stage: "export",
    message,
    ...(failureStage === undefined ? {} : { failureStage }),
  });

/** Clears the published handlers; a session that never bound a page has none. */
const clearPageExport = (handle: PageHandle | null): Effect.Effect<void> =>
  handle === null ? Effect.void : handle.publishPageExport(null);

/**
 * Signals one carrier's live exports. Each job's own result frame answers
 * its requester, so a cancel sends nothing itself; each job removes its
 * entry when it finishes, which makes a repeated signal harmless.
 */
const cancelAll = (cancels: ReadonlySet<Deferred.Deferred<void>>): Effect.Effect<void> =>
  Effect.forEach([...cancels], (cancel) => Deferred.succeed(cancel, undefined), {
    discard: true,
    concurrency: 1,
  });

const defaults = (): NormalizedConfiguration => {
  const validated = validateConfiguration([]);
  if (!validated.ok) throw new Error("the declaration produced no defaults");
  return validated.config;
};

const valueOf = (config: NormalizedConfiguration, key: string): unknown =>
  config.values[key]?.value;

const stringOf = (config: NormalizedConfiguration, key: string): string | null => {
  const value = valueOf(config, key);
  return typeof value === "string" ? value : null;
};

const booleanOf = (config: NormalizedConfiguration, key: string, fallback: boolean): boolean => {
  const value = valueOf(config, key);
  return typeof value === "boolean" ? value : fallback;
};

const classChanged = (
  previous: NormalizedConfiguration,
  next: NormalizedConfiguration,
  valueClass: "render" | "page-display",
): boolean =>
  configKeys().some((key) => {
    if (key.container || configClassOf(key.name) !== valueClass) return false;
    return !Equal.equals(valueOf(previous, key.name), valueOf(next, key.name));
  });

const sourceOf = (config: NormalizedConfiguration, key: string): string =>
  config.values[key]?.source ?? "default";

const scrollModeOf = (config: NormalizedConfiguration): "middle" | "top" | "relative" => {
  const value = valueOf(config, "scroll.mode");
  return value === "top" || value === "relative" ? value : "middle";
};

const themeModeOf = (config: NormalizedConfiguration): "system" | "light" | "dark" => {
  const value = valueOf(config, "theme.mode");
  return value === "light" || value === "dark" ? value : "system";
};

const diagnosticsLevelOf = (config: NormalizedConfiguration): DiagnosticsLevel => {
  const value = stringOf(config, "preview.diagnostics");
  return value === "off" || value === "full" ? value : "summary";
};
const missingStylesheet = (key: string, path: string): string =>
  `Markdown Viewer: ${key} names ${path}, which cannot be read. Fix the path or unset the key.`;

const entryKeyOf = (value: unknown): string | null =>
  value !== null && typeof value === "object" && "key" in value && typeof value.key === "string"
    ? value.key
    : null;

const entryValueOf = (value: unknown): unknown =>
  value !== null && typeof value === "object" && "value" in value
    ? (value as { readonly value: unknown }).value
    : null;

/** A small stable id for the once-per-distinct-value report. */
const valueIdOf = (value: unknown): string => {
  if (value === null || value === undefined) return "nil";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return `[${value.length}]`;
  return "{object}";
};

/**
 * The server's one reader and one writer of the frame stream, and the one start
 * order: configuration, document, bind, client build, render, then `ready`. A
 * configuration frame that arrives first is already in effect; a document that
 * arrives first renders with defaults and the later configuration is a live
 * change. A page-display change sends one session member and calls no render; a
 * render change re-renders once from the retained text.
 */
export const runEditorSession = (
  deps: EditorSessionDeps,
): Effect.Effect<SessionCompletionReason, never, ExportServices> =>
  Effect.gen(function* () {
    const paths = yield* Path.Path;
    const decoder = createFrameDecoder();
    let phase: "starting" | "open" = "starting";
    let page: PageHandle | null = null;
    let ended: SessionCompletionReason | null = null;
    let configuration = defaults();
    let retainedText: string | null = null;
    let lastModel: DocumentModel | null = null;
    let lastDocument: DocumentMessage | null = null;
    /**
     * The last reason set the editor was told about. The counts are left out on
     * purpose: a sixth mention of an already-failing id changes the card, not
     * the notification. The level is part of it, so a level change always sends.
     */
    let lastDiagnostics: string | null = null;
    /** Increments on every fast render; a stale refine result is dropped. */
    let renderGeneration = 0;
    let lastFileName = "";
    /**
     * The cancels each carrier raised and has not yet seen finish. A set, not a
     * cell: the slot refuses a second request on its own admission, and the
     * refused one must not take the running one's cancel with it. The carriers
     * are kept apart because only a carrier's own job writes its result frame to
     * that carrier's connection, and a cancel is answered on the connection that
     * sent it.
     */
    const editorCancels = new Set<Deferred.Deferred<void>>();
    const pageCancels = new Set<Deferred.Deferred<void>>();

    /** The page's last request, kept so a cancel that finds nothing running can answer. */
    let pageRequest: { readonly format: "pdf" | "html"; readonly fileName: string } | null = null;
    const exportContext = yield* Effect.context<ExportServices>();
    const exportFibers: Fiber.Fiber<unknown>[] = [];
    const refineQueue = yield* Queue.sliding<{
      readonly text: string;
      readonly options: RenderOptions;
      readonly generation: number;
    }>(1);
    const reported = new Map<string, string>();

    /** The one write call site: one frame, one destination. */
    const send = (message: ServerToEditorMessage): Effect.Effect<void> => deps.write(message);

    const unexpected = (tag: EditorMessage["_tag"]) =>
      send(errorFrame("protocol", `unexpected editor message: ${tag}`));

    // A resolved link is one `open` through the same writer — never a second channel.
    const open = (path: string): Effect.Effect<void> =>
      send({ _tag: "open", editorProtocolVersion: EDITOR_PROTOCOL_VERSION, path });

    // The end line is written before the reason is returned, so a killed
    // process still leaves one reason on disk.
    const end = (
      reason: SessionCompletionReason,
    ): Effect.Effect<void, never, FileSystem.FileSystem> =>
      Effect.gen(function* () {
        ended = reason;
        yield* deps.sink.write(endLine(reason));
      });

    const completion = (): SessionCompletionReason | null => ended;

    const reportOnce = (id: string, message: string): Effect.Effect<void> => {
      if (reported.get(id) === message) return Effect.void;
      reported.set(id, message);
      return send(errorFrame("config", message));
    };

    const pushSession = (): Effect.Effect<void> =>
      Effect.gen(function* () {
        if (page === null) return;

        const markdownPath = stringOf(configuration, "theme.markdown_css");
        const codePath = stringOf(configuration, "theme.code_css");
        let markdownCss: string | null = null;
        let codeCss: string | null = null;

        if (markdownPath !== null) {
          markdownCss = yield* deps.stylesheet("markdown", markdownPath);
          yield* page.setStylesheet(
            "markdown",
            markdownCss === null ? null : { path: markdownPath },
          );
          if (markdownCss === null) {
            yield* send(
              errorFrame("config", missingStylesheet("theme.markdown_css", markdownPath)),
            );
          }
        } else {
          yield* page.setStylesheet("markdown", null);
        }
        if (codePath !== null) {
          codeCss = yield* deps.stylesheet("code", codePath);
          yield* page.setStylesheet("code", codeCss === null ? null : { path: codePath });
          if (codeCss === null) {
            yield* send(errorFrame("config", missingStylesheet("theme.code_css", codePath)));
          }
        } else {
          yield* page.setStylesheet("code", null);
        }

        const template = stringOf(configuration, "preview.page_title") ?? "「${name}」";
        const member: SessionMessage = {
          _tag: "session",
          fileName: lastFileName,
          title: previewTitle({
            template,
            explicit: sourceOf(configuration, "preview.page_title") !== "default",
            name: lastFileName,
            frontMatterTitle: lastModel?.title ?? null,
          }),
          showFileName: booleanOf(configuration, "preview.show_filename", true),
          width: stringOf(configuration, "preview.width") ?? "900px",
          fontSize: stringOf(configuration, "preview.font_size") ?? "16px",
          markdownCss,
          codeCss,
          scrollMode: scrollModeOf(configuration),
          smoothScroll: booleanOf(configuration, "scroll.smooth", true),
          themeMode: themeModeOf(configuration),
          exportFormat: configuredExportFormat(),
          // A buffer with no path has no derivable destination, so no control renders.
          canExport: lastDocument !== null && lastDocument.path !== "",
          pageThemeLight: stringOf(configuration, "theme.page_light"),
          pageThemeDark: stringOf(configuration, "theme.page_dark"),
          codeThemeLight: stringOf(configuration, "theme.code_light"),
          codeThemeDark: stringOf(configuration, "theme.code_dark"),
          diagnostics: diagnosticsLevelOf(configuration),
        };

        yield* page.pushSession(member);
      });

    const applyConfiguration = (
      message: ConfigurationMessage,
    ): Effect.Effect<void, never, Digest.Digest> =>
      Effect.gen(function* () {
        const raw: unknown = message.values;
        if (!Array.isArray(raw)) {
          yield* send(errorFrame("config", "invalid configuration: values is not an array"));
          return;
        }

        const filtered: unknown[] = [];
        for (const entry of raw) {
          const key = entryKeyOf(entry);
          const valueClass = key === null ? null : configClassOf(key);
          if (key !== null && (valueClass === "editor" || valueClass === "endpoint")) {
            const received = valueIdOf(entryValueOf(entry));
            yield* reportOnce(
              `${key}=${received}`,
              `Markdown Viewer: ${key} applies at the next start.`,
            );
            continue;
          }
          filtered.push(entry);
        }

        const validated = validateConfiguration(filtered);
        if (!validated.ok) {
          yield* send(errorFrame("config", configurationErrorMessage(validated.rejection)));
          return;
        }

        const previous = configuration;
        configuration = validated.config;
        const renderChanged = classChanged(previous, configuration, "render");
        const displayChanged = classChanged(previous, configuration, "page-display");

        if (renderChanged && retainedText !== null && lastDocument !== null) {
          const options = projectRenderOptions(configuration);
          const generation = ++renderGeneration;
          const rendered = yield* Effect.result(deps.render(retainedText, options, "defer"));
          if (Result.isFailure(rendered)) {
            yield* send(errorFrame("render", rendered.failure.message));
            return;
          }
          lastModel = rendered.success;
          if (page !== null) {
            yield* page.push({ ...lastDocument, text: retainedText }, true);
          }
          yield* pushDiagnostics();
          if (rendered.success.mentionsPending === true) {
            yield* Queue.offer(refineQueue, { text: retainedText, options, generation });
          }
        }

        if (displayChanged) {
          yield* pushSession();
          yield* pushDiagnostics();
        }
      });

    const pushDiagnostics = (): Effect.Effect<void> =>
      Effect.gen(function* () {
        const record = lastModel?.mentions ?? EMPTY_MENTION_DIAGNOSTICS;
        const level = diagnosticsLevelOf(configuration);
        const lines = diagnosticLines(record, level);
        const signature = [
          level,
          ...Object.keys(record.counts).toSorted(),
          ...record.documentLevel.map((cause) => cause.reason),
        ].join("|");

        if (lines.length === 0) {
          lastDiagnostics = null;
          return;
        }
        if (signature === lastDiagnostics) return;

        lastDiagnostics = signature;
        yield* send({
          _tag: "diagnostics",
          editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
          lines,
        });
      });

    /** The blocking pass behind a fast render; the page refines itself too. */
    const refineModel = (
      text: string,
      options: RenderOptions,
      generation: number,
    ): Effect.Effect<void, never, Digest.Digest> =>
      Effect.gen(function* () {
        if (generation !== renderGeneration) return;
        const refined = yield* Effect.result(deps.render(text, options));
        if (generation !== renderGeneration) return;
        if (Result.isFailure(refined)) {
          yield* send(errorFrame("render", refined.failure.message));
          return;
        }
        lastModel = refined.success;
        yield* pushDiagnostics();
      });

    yield* Effect.forkChild(
      Stream.runForEach(Stream.fromQueue(refineQueue), (job) =>
        refineModel(job.text, job.options, job.generation),
      ),
    );

    const onDocument = (
      message: DocumentMessage,
    ): Effect.Effect<void, never, Digest.Digest | FileSystem.FileSystem | Path.Path> =>
      Effect.gen(function* () {
        if (phase === "starting") {
          const options = projectRenderOptions(configuration);
          const bound = yield* Effect.result(
            deps.startPage({
              fileName: paths.basename(message.path),
              path: message.path,
              render: (text) => deps.render(text, options, "defer"),
              refine: (text) => deps.render(text, options),
              open,
            }),
          );
          if (Result.isFailure(bound)) {
            yield* send(errorFrame("bind", bound.failure.message));
            yield* end("bind");
            return;
          }

          const handle = bound.success;
          page = handle;
          yield* deps.sink.write(bindLine(Date.now()));

          const built = yield* Effect.result(deps.ensureClient);
          if (Result.isFailure(built)) {
            yield* send(errorFrame("client", built.failure.message));
            yield* end("client");
            return;
          }

          const rendered = yield* Effect.result(
            deps.render(message.text, projectRenderOptions(configuration), "defer"),
          );
          if (Result.isFailure(rendered)) {
            yield* send(errorFrame("render", rendered.failure.message));
            yield* end("render");
            return;
          }

          yield* handle.push(message);
          retainedText = message.text;
          lastModel = rendered.success;
          lastDocument = message;
          lastFileName = paths.basename(message.path);

          yield* send({
            _tag: "ready",
            editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
            sessionId: deps.sessionId,
            url: handle.url,
          });
          yield* pushSession();
          yield* pushDiagnostics();
          yield* handle.publishPageExport(pageExportHandlers());
          phase = "open";
          if (rendered.success.mentionsPending === true) {
            yield* Queue.offer(refineQueue, {
              text: message.text,
              options: projectRenderOptions(configuration),
              generation: ++renderGeneration,
            });
          }
          return;
        }

        const generation = ++renderGeneration;
        const rendered = yield* Effect.result(
          deps.render(message.text, projectRenderOptions(configuration), "defer"),
        );
        if (Result.isFailure(rendered)) {
          yield* send(errorFrame("render", rendered.failure.message));
          return;
        }
        yield* page!.push(message);
        const previousName = lastFileName;
        const previousTitle = lastModel?.title ?? null;
        const nextName = paths.basename(message.path);
        retainedText = message.text;
        lastModel = rendered.success;
        lastDocument = message;
        lastFileName = nextName;
        if (nextName !== previousName || (rendered.success.title ?? null) !== previousTitle) {
          yield* pushSession();
        }
        yield* pushDiagnostics();
        if (rendered.success.mentionsPending === true) {
          yield* Queue.offer(refineQueue, {
            text: message.text,
            options: projectRenderOptions(configuration),
            generation,
          });
        }
      });

    const onCursor = (message: EditorCursorMessage): Effect.Effect<void> =>
      Effect.gen(function* () {
        if (page === null) return;

        const seq = yield* page.currentSeq;
        if (seq === 0) return;

        const blocks = yield* page.currentBlocks;
        const resolved = deps.resolveCursor({
          blocks,
          line: message.line,
          fraction: message.fraction,
          seq,
        });
        // A line outside every block is a no-op, not an error frame.
        if (resolved === null) return;

        yield* page.pushCursor(resolved);
      });

    const onExport = (message: ExportMessage): Effect.Effect<void, never, ExportServices> =>
      Effect.gen(function* () {
        const cancel = yield* Deferred.make<void>();
        editorCancels.add(cancel);
        const fiber = yield* deps
          .export(
            {
              source: message.text,
              sourcePath: message.path,
              format: message.format,
              destination: message.destination,
              options: message.options,
              browser: message.browser ?? null,
              configuration,
            },
            (observation) => send(observationFrame(observation, message.destination)),
            Deferred.await(cancel),
          )
          .pipe(
            Effect.matchEffect({
              onFailure: (failure) => send(errorFrame("export", failure.message)),
              // The observation sink already sent the terminal result.
              onSuccess: () => Effect.void,
            }),
            Effect.ensuring(Effect.sync(() => editorCancels.delete(cancel))),
            Effect.forkChild,
          );
        exportFibers.push(fiber);
      });

    const onExportCancel = (): Effect.Effect<void> =>
      Effect.gen(function* () {
        if (editorCancels.size === 0) {
          yield* send(errorFrame("export", "Markdown Viewer: no export is running."));
          return;
        }
        yield* cancelAll(editorCancels);
      });

    const configuredExportFormat = (): "pdf" | "html" =>
      stringOf(configuration, "export.format") === "html" ? "html" : "pdf";

    /** The destination the slot will write: the source's stem with the chosen extension. */
    const destinationNameOf = (sourcePath: string, format: "pdf" | "html"): string => {
      const name = paths.basename(sourcePath);
      const extension = paths.extname(name);
      return `${extension === "" ? name : name.slice(0, -extension.length)}.${format}`;
    };

    /**
     * The page's face of the one export slot. The handlers read the session's
     * values when they run, so an edit made after the page bound is what a page
     * export writes. Each carrier cancels only the exports it started, so the
     * frame that answers a cancel always reaches the connection that sent it.
     */
    const pageExportHandlers = (): PageExportHandlers => ({
      request: (input) =>
        Effect.gen(function* () {
          const source = retainedText;
          const document = lastDocument;
          if (source === null || document === null || document.path === "") {
            input.send(
              pageErrorFrame(
                "Markdown Viewer: this page is not attached to a document, so there is nothing to export.",
              ),
            );
            return;
          }

          const cancel = yield* Deferred.make<void>();
          pageCancels.add(cancel);
          // Remembered even when the slot refuses this one: a later cancel that
          // finds nothing running answers the request the reader last made.
          pageRequest = {
            format: input.format,
            fileName: destinationNameOf(document.path, input.format),
          };

          // Forked, not awaited: the connection's dispatch is sequential, so a
          // blocking request would queue the cancel frame behind the whole job.
          // A defect inside the fork is answered here, because the dispatch has
          // already returned.
          let sent = false;
          const sendPage = (message: ServerMessage): void => {
            sent = true;
            input.send(message);
          };
          const fiber = yield* deps
            .export(
              {
                source,
                sourcePath: document.path,
                format: input.format,
                destination: null,
                options: exportOptionEntries(configuration),
                // The page's resolved slots ride beside the envelope, never in it.
                pageCodeThemes: {
                  light: input.codeThemeLight ?? null,
                  dark: input.codeThemeDark ?? null,
                },
                browser: null,
                configuration,
              },
              (observation) =>
                Effect.sync(() => {
                  sendPage(pageObservationFrame(observation));
                }),
              Deferred.await(cancel),
            )
            .pipe(
              Effect.matchEffect({
                onFailure: (failure) =>
                  Effect.sync(() => {
                    sendPage(pageErrorFrame(failure.message, failure.stage));
                  }),
                onSuccess: () => Effect.void,
              }),
              Effect.catchCause(() =>
                Effect.sync(() => {
                  if (!sent) {
                    sendPage(pageErrorFrame("Markdown Viewer: the export failed."));
                  }
                }),
              ),
              Effect.ensuring(Effect.sync(() => pageCancels.delete(cancel))),
              Effect.forkChild,
            );
          exportFibers.push(fiber);
        }).pipe(Effect.provideContext(exportContext)),
      cancel: (sendPage) =>
        Effect.gen(function* () {
          if (pageCancels.size > 0) {
            // The page's own job answers with its result frame, so the sheet
            // settles on a frame written to this connection. Another carrier's
            // job is left alone: its frame goes to that carrier.
            yield* cancelAll(pageCancels);
            return;
          }

          const document = lastDocument;
          if (document === null || document.path === "") {
            sendPage(
              pageErrorFrame(
                "Markdown Viewer: this page is not attached to a document, so there is nothing to export.",
              ),
            );
            return;
          }

          const remembered = pageRequest ?? {
            format: configuredExportFormat(),
            fileName: destinationNameOf(document.path, configuredExportFormat()),
          };
          sendPage({
            _tag: "exportResult",
            outcome: "cancelled",
            fileName: remembered.fileName,
            format: remembered.format,
          });
        }).pipe(Effect.provideContext(exportContext)),
    });

    const onRead = (read: FrameRead): Effect.Effect<void, never, ExportServices> =>
      Match.value(read).pipe(
        Match.tag("message", (frame) =>
          Match.value(frame.value).pipe(
            Match.tag("document", (message) => onDocument(message)),
            Match.tag("configuration", (message) => applyConfiguration(message)),
            Match.tag("cursor", (message) => onCursor(message)),
            Match.tag("export", (message) => onExport(message)),
            Match.tag("exportCancel", () => onExportCancel()),
            Match.tag("ready", () => unexpected("ready")),
            Match.tag("error", () => unexpected("error")),
            Match.tag("open", () => unexpected("open")),
            Match.tag("diagnostics", () => unexpected("diagnostics")),
            Match.tag("exportProgress", () => unexpected("exportProgress")),
            Match.tag("exportResult", () => unexpected("exportResult")),
            Match.exhaustive,
          ),
        ),
        Match.tag("fatal", (fatal) =>
          Effect.gen(function* () {
            yield* send(errorFrame("protocol", fatal.detail));
            yield* end("fatal");
          }),
        ),
        Match.tag("invalid", (invalid) =>
          Effect.gen(function* () {
            const versions =
              invalid.clientVersion === undefined || invalid.serverVersion === undefined
                ? undefined
                : {
                    clientVersion: invalid.clientVersion,
                    serverVersion: invalid.serverVersion,
                  };
            yield* send(errorFrame("protocol", invalid.detail, versions));
            if (invalid.fault === "version") yield* end("mismatch");
          }),
        ),
        Match.exhaustive,
      );

    yield* Stream.runForEachWhile(deps.input, (chunk) =>
      Effect.gen(function* () {
        for (const read of decoder.push(chunk)) {
          if (completion() !== null) break;
          yield* onRead(read);
        }
        return completion() === null;
      }),
    );

    if (completion() === null) yield* end("eof");
    // An export that outlived the input stream still writes its result frame.
    yield* Effect.forEach(
      exportFibers,
      (fiber) => Fiber.join(fiber).pipe(Effect.orElseSucceed(() => undefined)),
      { concurrency: 1, discard: true },
    );
    yield* clearPageExport(page);
    return completion() ?? "eof";
  });
