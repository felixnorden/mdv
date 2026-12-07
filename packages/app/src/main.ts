// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics asyncFunction:off
import { BunHttpServer } from "@effect/platform-bun";
import {
  CodeHighlighting,
  defaultRenderOptions,
  diagnosticLines,
  DocumentSession,
  MentionResolver,
  Renderer,
  resolveLine,
  type CursorBlock,
  type DocumentModel,
  type MentionDiagnostics,
} from "@mdv/core";
import { logDirectoryFrom } from "@mdv/core/log-directory";
import { exportOptionsOf, withPageCodeTheme, type ExportOptions } from "@mdv/core/export";
import {
  configurationErrorMessage,
  projectRenderOptions,
  stylesheetAddress,
  validateConfiguration,
  type NormalizedConfiguration,
} from "@mdv/core/config";
import type { CursorMessage, SessionMessage } from "@mdv/core/protocol";
import {
  Cause,
  Clock,
  Config,
  Context,
  Effect,
  Exit,
  Layer,
  Match,
  Option,
  Path,
  Ref,
  Result,
  Scope,
} from "effect";
import * as FileSystem from "effect/FileSystem";
import { Digest, SecureRandom } from "effect/crypto";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpServer from "effect/http/HttpServer";
import { homedir, tmpdir } from "node:os";

import appPackage from "../package.json" with { type: "json" };

import { openBrowser } from "./browser.ts";
import { pageAddress, type PageArm } from "./page-arms.ts";
import { platformLayer } from "./platform.ts";
import { resolveAsset } from "./assets.ts";
import { buildHtmlExport, ExportFailure } from "./export/build.ts";
import { capturePdf } from "./export/capture.ts";
import { discover } from "./export/discovery.ts";
import { runExportSlot, type ExportSlotRequest } from "./export/slot.ts";
import type { RunningExport } from "./export/job.ts";
import { startExportOrigin } from "./export/origin.ts";
import { deadlineMsFor } from "./export/stages.ts";
import { resolveExportTarget } from "./export/target.ts";
import { writeOutput } from "./export/writer.ts";
import type { UserSheetInput, UserSheets } from "./export/resolver.ts";
import { defaultClientDir, isCompiled } from "./client-assets.ts";
import { loopbackOnly, parseArgs, UsageError } from "./cli.ts";
import { currentVersion, formatVersion, VERSION_FAILURE } from "./version-report.ts";
import { DEV_PORT } from "./dev-config.ts";
import { runEditorSession, type PageExportHandlers, type PageHandle } from "./editor-session.ts";
import { stdinChunks, writeStdout } from "./editor-stdio.ts";
import { BuildError, ensureClientBuild, preparePreview } from "./lifecycle.ts";
import { createLogSink, logFilePath } from "./log-sink.ts";
import { PreviewSession } from "./preview-session.ts";
import { ReadError, runRender } from "./render-command.ts";
import { startServer, type StylesheetMap } from "./server.ts";
import { mintSessionId } from "./session-identity.ts";
import { httpMentionTransport } from "./mention-transport.ts";
import { fileSource, hashSource } from "./sources/file-source.ts";
import { createFrameSource } from "./sources/frame-source.ts";

/** The one place the client directory and the Vite configs resolve per command. */
const clientPaths = Effect.gen(function* () {
  const path = yield* Path.Path;
  const clientDir = yield* defaultClientDir;
  const configPath = (name: string) =>
    path
      .fromFileUrl(new URL(`../${name}`, import.meta.url))
      .pipe(Effect.orElseSucceed(() => new URL(`../${name}`, import.meta.url).pathname));
  const viteConfig = yield* configPath("vite.config.ts");
  const viteEffectConfig = yield* configPath("vite.effect.config.ts");

  return {
    clientDir,
    clientIndex: path.join(clientDir, "index.html"),
    // Both pages are one artifact: a probe of `index.html` alone would call a
    // React-only build complete and serve a 404 for the ported page.
    clientEffectIndex: path.join(clientDir, "effect/index.html"),
    viteConfig,
    viteEffectConfig,
  };
});

const compiled = isCompiled(import.meta.url);

const missingClient = (): BuildError =>
  BuildError.make({
    message: `client assets are missing beside ${process.execPath}; reinstall the server`,
  });

/** One megabyte per process; rotation waits for OP-7. */
const LOG_CAP_BYTES = 1024 * 1024;

const buildClient = (
  viteConfig: string,
  viteEffectConfig: string,
): Effect.Effect<void, BuildError> =>
  compiled
    ? Effect.fail(missingClient())
    : Effect.tryPromise({
        try: async () => {
          console.log("building client…");
          const { build } = await import("vite");
          await build({ configFile: viteConfig });
          await build({ configFile: viteEffectConfig });
        },
        catch: (cause) =>
          BuildError.make({
            message: cause instanceof Error ? cause.message : String(cause),
          }),
      });

/** Editor mode's standard output is the frame stream: Vite must stay silent. */
const buildClientQuietly = (
  viteConfig: string,
  viteEffectConfig: string,
): Effect.Effect<void, BuildError> =>
  compiled
    ? Effect.fail(missingClient())
    : Effect.tryPromise({
        try: async () => {
          const { build } = await import("vite");
          await build({ configFile: viteConfig, logLevel: "silent" });
          await build({ configFile: viteEffectConfig, logLevel: "silent" });
        },
        catch: (cause) =>
          BuildError.make({
            message: cause instanceof Error ? cause.message : String(cause),
          }),
      });

const readSource = (file: string): Effect.Effect<string, ReadError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    return yield* fileSystem
      .readFileString(file)
      .pipe(Effect.mapError((error) => ReadError.make({ path: file, message: error.message })));
  });

/** A missing or unreadable file is a null value, never a session fault. */
const readBytes = (file: string): Effect.Effect<Uint8Array | null, never, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const read = yield* Effect.option(fileSystem.readFile(file));
    return Option.isNone(read) ? null : read.value;
  });

const defaultsConfiguration = (): NormalizedConfiguration => {
  const validated = validateConfiguration([]);
  if (!validated.ok) throw new Error("the declaration produced no defaults");
  return validated.config;
};

const userSheetsOf = (
  config: NormalizedConfiguration,
): Effect.Effect<UserSheets, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    const sheet = (
      key: string,
    ): Effect.Effect<UserSheetInput | null, never, FileSystem.FileSystem> =>
      Effect.gen(function* () {
        const value = config.values[key]?.value;
        if (typeof value !== "string") return null;
        const bytes = yield* readBytes(value);
        if (bytes === null) return null;
        return { css: new TextDecoder().decode(bytes), dir: path.dirname(value) };
      });

    return { markdown: yield* sheet("theme.markdown_css"), code: yield* sheet("theme.code_css") };
  });

/** The server's own command edge: one source, one destination, no adapter. */
const runExportCommand = (file: string, destination: string) =>
  Effect.gen(function* () {
    const renderer = yield* Renderer;
    const path = yield* Path.Path;
    const { clientDir, clientIndex, clientEffectIndex, viteConfig, viteEffectConfig } =
      yield* clientPaths;
    const source = yield* readSource(file);
    const sourcePath = path.resolve(file);
    const target = yield* resolveExportTarget({
      argument: destination,
      sourcePath,
      configuredFormat: "pdf",
    });

    if ("message" in target) return yield* UsageError.make({ message: target.message });

    const config = defaultsConfiguration();
    const options = yield* Effect.fromResult(exportOptionsOf([])).pipe(
      Effect.mapError((rejection) =>
        UsageError.make({ message: configurationErrorMessage(rejection) }),
      ),
    );
    const renderOptions = projectRenderOptions(config);

    const fs = yield* FileSystem.FileSystem;
    yield* ensureClientBuild({
      exists: () =>
        Effect.all([fs.exists(clientIndex), fs.exists(clientEffectIndex)]).pipe(
          Effect.map(([page, ported]) => page && ported),
          Effect.orElseSucceed(() => false),
        ),
      build: () => buildClientQuietly(viteConfig, viteEffectConfig),
    });

    const built = yield* buildHtmlExport({
      source,
      destination: target.destination,
      options,
      render: (text) => renderer.render(text, renderOptions),
      clientDir,
      roots: { sourceRoot: path.dirname(sourcePath), imageRoot: renderOptions.imageRoot },
      allowRemote: renderOptions.allowRemote,
      tocListType: renderOptions.tocListType,
      userSheets: yield* userSheetsOf(config),
    }).pipe(Effect.mapError((error) => UsageError.make({ message: error.message })));

    const written = yield* writeOutput({
      destination: target.destination,
      bytes:
        target.format === "html"
          ? built.bytes
          : yield* printExportBytes({ built, options, source, sourcePath }),
    }).pipe(Effect.mapError((error) => UsageError.make({ message: error.message })));

    console.log(target.destination);
    // The printing edge reduces at the declared default: it has no configuration source.
    for (const line of diagnosticLines(built.mentions, "summary")) console.error(line);
    return written;
  });

/**
 * `preview` binds an OS-assigned port and opens a browser. `dev` binds the one
 * fixed dev-only port and opens nothing, so Vite's proxy can reach it.
 */
const runServer = (file: string, open: boolean, arm: PageArm) =>
  Effect.gen(function* () {
    const renderer = yield* Renderer;
    const path = yield* Path.Path;
    const fs = yield* FileSystem.FileSystem;
    const { clientDir, clientIndex, clientEffectIndex, viteConfig, viteEffectConfig } =
      yield* clientPaths;
    const absolute = path.resolve(file);
    const rendered = yield* Ref.make<DocumentModel | null>(null);
    const initialSource = yield* Ref.make("");

    return yield* preparePreview({
      render: () =>
        Effect.gen(function* () {
          const source = yield* readSource(absolute);
          const document = yield* renderer.render(source, defaultRenderOptions, "defer");
          yield* Ref.set(rendered, document);
          yield* Ref.set(initialSource, source);
        }),
      ensureClient: ensureClientBuild({
        exists: () =>
          Effect.all([fs.exists(clientIndex), fs.exists(clientEffectIndex)]).pipe(
            Effect.map(([page, ported]) => page && ported),
            Effect.orElseSucceed(() => false),
          ),
        build: () => buildClient(viteConfig, viteEffectConfig),
      }),
      start: () =>
        Effect.gen(function* () {
          const document = yield* Ref.get(rendered);
          if (document === null) {
            return yield* Effect.die(new Error("render did not produce a document"));
          }
          const source = yield* Ref.get(initialSource);
          const contentHash = yield* hashSource(source);
          const fileProducer = yield* fileSource(absolute);

          const previewLayer = PreviewSession.layer({
            events: fileProducer.events,
            read: fileProducer.read,
            initial: { document, source, contentHash },
            render: (next) => renderer.render(next, defaultRenderOptions, "defer"),
            refine: (next) => renderer.render(next, defaultRenderOptions),
          }).pipe(Layer.provide(DocumentSession.layer));

          // The layer scope must outlive the startup read: the watcher and the
          // update stream live as long as the server, so this effect never ends.
          return yield* Effect.gen(function* () {
            const preview = yield* PreviewSession;
            const handle = yield* startServer({
              clientDir,
              localRoot: fileProducer.localRoot,
              imageRoot: defaultRenderOptions.imageRoot,
              fileName: path.basename(file),
              title: document.title,
              currentSnapshot: preview.currentSnapshot,
              currentSession: Effect.succeed(null),
              currentCursor: Effect.succeed(null),
              stylesheets: Effect.succeed({ markdown: null, code: null }),
              updates: preview.updates,
            });
            // Catch a save that landed between the startup render and the watch.
            yield* preview.readOnce;

            // The address a reader opens: today's page, or the ported entry
            // behind its gate. `open` is the only thing the two commands differ
            // by, so `preview --arm effect` is the port's own preview.
            const address = pageAddress(handle.url, arm);
            console.log(address);
            if (open) yield* openBrowser(address);
            return yield* Effect.never;
          }).pipe(Effect.provide(previewLayer));
        }),
    });
  });

/**
 * Each adapter resolves the cache directory in its own language and passes
 * `--log-file`; this is the server's fallback when the flag is absent.
 */
const editorLogDirectory = Effect.gen(function* () {
  const xdgCacheHome = yield* Config.String("XDG_CACHE_HOME").pipe(Config.withDefault(""));
  const localAppData = yield* Config.String("LOCALAPPDATA").pipe(Config.withDefault(""));
  return logDirectoryFrom({
    platform: process.platform,
    xdgCacheHome,
    localAppData,
    home: homedir(),
    tmp: tmpdir(),
  });
}).pipe(
  Effect.orElseSucceed(() =>
    logDirectoryFrom({ platform: process.platform, home: homedir(), tmp: tmpdir() }),
  ),
);

/**
 * One editor session: frames in on standard input, frames out on standard
 * output, one page bound after the first document, and logs in a file.
 */
const runEditor = (
  logFile: string | null,
  printing: Layer.Layer<Renderer>,
): Effect.Effect<
  number,
  never,
  | Renderer
  | HttpServer.HttpServer
  | HttpPlatform.HttpPlatform
  | FileSystem.FileSystem
  | Path.Path
  | Digest.Digest
  | SecureRandom.SecureRandom
> =>
  Effect.gen(function* () {
    const renderer = yield* Renderer;
    const pathService = yield* Path.Path;
    const fileSystem = yield* FileSystem.FileSystem;
    const { clientDir, clientIndex, clientEffectIndex, viteConfig, viteEffectConfig } =
      yield* clientPaths;
    const httpContext = yield* Effect.context<
      HttpServer.HttpServer | HttpPlatform.HttpPlatform | FileSystem.FileSystem | Path.Path
    >();
    const platformContext = yield* Effect.context<Digest.Digest | FileSystem.FileSystem>();

    const directory = yield* editorLogDirectory;
    const path = logFile ?? logFilePath({ directory: directory.dir, pid: process.pid });
    // A directory that cannot be made leaves the sink to drop its appends.
    yield* fileSystem
      .makeDirectory(pathService.dirname(path), { recursive: true })
      .pipe(Effect.orElseSucceed(() => undefined));

    const sink = createLogSink({
      path,
      directory: directory.dir,
      pid: process.pid,
      capBytes: LOG_CAP_BYTES,
      append: (target, text) => fileSystem.writeFileString(target, text, { flag: "a" }),
    });

    const startPage = (options: {
      readonly fileName: string;
      readonly path: string;
      readonly render: (
        text: string,
      ) => Effect.Effect<DocumentModel, import("@mdv/core").RenderError, Digest.Digest>;
      readonly refine: (
        text: string,
      ) => Effect.Effect<DocumentModel, import("@mdv/core").RenderError, Digest.Digest>;
      readonly open: (path: string) => Effect.Effect<void>;
    }): Effect.Effect<PageHandle, never, Digest.Digest | FileSystem.FileSystem | Path.Path> =>
      Effect.gen(function* () {
        const localRoot = options.path === "" ? null : pathService.dirname(options.path);
        const frameProducer = yield* createFrameSource({
          render: options.render,
          refine: options.refine,
        });

        // One page per process: the session layer's scope outlives this call.
        const pageScope = yield* Scope.make();
        const pageLayer = PreviewSession.layer(frameProducer.deps).pipe(
          Layer.provide(DocumentSession.layer),
        );
        const pageContext = yield* Layer.build(pageLayer).pipe(
          Effect.provideService(Scope.Scope, pageScope),
        );
        const preview = Context.get(pageContext, PreviewSession);
        const sessionRef = yield* Ref.make<SessionMessage | null>(null);
        const cursorRef = yield* Ref.make<CursorMessage | null>(null);
        const stylesheetsRef = yield* Ref.make<StylesheetMap>({ markdown: null, code: null });
        const pageExportRef = yield* Ref.make<PageExportHandlers | null>(null);

        // A reload re-reads the configured sheets, so an edited file gets a new address.
        const currentSession = Effect.gen(function* () {
          const member = yield* Ref.get(sessionRef);
          if (member === null) return null;
          const sheets = yield* Ref.get(stylesheetsRef);
          const addressOf = (
            slot: "markdown" | "code",
          ): Effect.Effect<string | null, never, FileSystem.FileSystem> =>
            Effect.gen(function* () {
              const file = sheets[slot];
              if (file === null) return null;
              const bytes = yield* readBytes(file.path);
              if (bytes === null) return null;
              return yield* stylesheetAddress(slot, bytes).pipe(
                Effect.provideContext(platformContext),
              );
            });
          return {
            ...member,
            markdownCss: member.markdownCss === null ? null : yield* addressOf("markdown"),
            codeCss: member.codeCss === null ? null : yield* addressOf("code"),
          };
        });

        const handle = yield* startServer({
          clientDir,
          localRoot,
          currentLocalRoot: frameProducer.localRoot,
          imageRoot: defaultRenderOptions.imageRoot,
          fileName: options.fileName,
          title: null,
          currentSnapshot: preview.currentSnapshot,
          currentSession: currentSession,
          currentCursor: Ref.get(cursorRef),
          // The same root the /local/ route reads, so a rebind moves both. One
          // `stat` keeps `link` typed `Effect.Effect<void>` and leaves the
          // containment rule where it already lives.
          link: (href: string) =>
            Effect.gen(function* () {
              const root = yield* frameProducer.localRoot;
              if (root === null) return;
              const resolved = yield* Effect.result(resolveAsset(root, href));
              if (Result.isFailure(resolved)) return; // silent: no frame, no stage
              const stats = yield* Effect.option(fileSystem.stat(resolved.success));
              if (Option.isNone(stats) || stats.value.type !== "File") return;
              yield* options.open(resolved.success);
            }),
          stylesheets: Ref.get(stylesheetsRef),
          pageExport: Ref.get(pageExportRef),
          updates: preview.updates,
        }).pipe(Effect.provideContext(httpContext));

        return {
          url: handle.url,
          push: frameProducer.push,
          pushSession: (member) =>
            Effect.gen(function* () {
              yield* Ref.set(sessionRef, member);
              yield* Effect.sync(() => handle.broadcast(member));
            }),
          pushCursor: (member) =>
            Effect.gen(function* () {
              yield* Ref.set(cursorRef, member);
              yield* Effect.sync(() => handle.broadcast(member));
            }),
          currentSeq: preview.state.pipe(Effect.map((state) => state?.seq ?? 0)),
          currentBlocks: preview.state.pipe(
            Effect.map((state): readonly CursorBlock[] => state?.blocks ?? []),
          ),
          setStylesheet: (slot, file) =>
            Ref.update(stylesheetsRef, (current) => ({ ...current, [slot]: file })),
          publishPageExport: (handlers) => Ref.set(pageExportRef, handlers),
        };
      });

    const ensureClient = ensureClientBuild({
      exists: () =>
        Effect.all([fileSystem.exists(clientIndex), fileSystem.exists(clientEffectIndex)]).pipe(
          Effect.map(([page, ported]) => page && ported),
          Effect.orElseSucceed(() => false),
        ),
      build: () => buildClientQuietly(viteConfig, viteEffectConfig),
    });

    const runExport = (
      request: ExportSlotRequest,
    ): Effect.Effect<
      {
        readonly bytes: Uint8Array;
        readonly fetchedRemote: boolean;
        readonly mentions: MentionDiagnostics;
      },
      ExportFailure,
      Path.Path | FileSystem.FileSystem | Digest.Digest | Renderer
    > =>
      Effect.gen(function* () {
        // An in-editor export takes the printing tier, so it never reaches a provider.
        const exportRenderer = yield* Renderer;
        const exportOptions = yield* Effect.fromResult(exportOptionsOf(request.options)).pipe(
          Effect.mapError((rejection) =>
            ExportFailure.make({
              stage: "build",
              message: configurationErrorMessage(rejection),
            }),
          ),
        );
        const options = withPageCodeTheme(exportOptions, request.pageCodeThemes);
        yield* ensureClient.pipe(
          Effect.mapError((error) =>
            ExportFailure.make({ stage: "build", message: error.message }),
          ),
        );

        const renderOptions = projectRenderOptions(request.configuration);
        const built = yield* buildHtmlExport({
          source: request.source,
          destination: request.destination ?? request.sourcePath,
          options,
          render: (text) => exportRenderer.render(text, renderOptions),
          clientDir,
          roots: {
            sourceRoot: request.sourcePath === "" ? null : pathService.dirname(request.sourcePath),
            imageRoot: renderOptions.imageRoot,
          },
          allowRemote: renderOptions.allowRemote,
          tocListType: renderOptions.tocListType,
          userSheets: yield* userSheetsOf(request.configuration),
        });

        return {
          bytes: built.bytes,
          fetchedRemote: built.fetchedRemote,
          mentions: built.mentions,
        };
      });

    const exportState = yield* Ref.make<RunningExport | null>(null);

    const reason = yield* runEditorSession({
      input: stdinChunks,
      write: writeStdout,
      startPage,
      render: (text, options, mentionMode) => renderer.render(text, options, mentionMode),
      ensureClient,
      stylesheet: (slot, file) =>
        stylesheet(slot, file).pipe(Effect.provideContext(platformContext)),
      export: (request, report, cancel) =>
        runExportSlot(
          {
            state: exportState,
            build: (buildInput, stage) =>
              Effect.gen(function* () {
                yield* stage("build");
                return yield* runExport(buildInput.request).pipe(Effect.provide(printing));
              }),
            write: (writeInput) => writeOutput(writeInput),
            teardown: Effect.void,
            now: Clock.currentTimeMillis,
            deadlineOf: deadlineMsFor,
            discover: (browser) => discover({ browser }),
            origin: (originInput) =>
              startExportOrigin(originInput).pipe(Effect.provideContext(httpContext)),
            token: () => mintSessionId,
            print: (printInput) => capturePdf({}, printInput),
          },
          request,
          report,
          cancel,
        ),
      resolveCursor: (input) => {
        const resolved = resolveLine(input);
        return resolved === null ? null : { _tag: "cursor", ...resolved };
      },
      sink,
      sessionId: yield* mintSessionId,
    });

    return reason === "eof" ? 0 : 1;
  });

const command = parseArgs(process.argv.slice(2));

const editorCommand = command instanceof UsageError || command._tag !== "editor" ? null : command;

if (editorCommand !== null) {
  const refused = loopbackOnly(editorCommand.host, editorCommand.expose);
  if (refused !== null) {
    console.error(refused.message);
    process.exit(1);
  }
}

const interactiveRenderer = Renderer.layer.pipe(
  Layer.provide(
    Layer.mergeAll(
      CodeHighlighting.layer,
      MentionResolver.layerOf({ transport: httpMentionTransport(fetch) }),
      platformLayer,
    ),
  ),
);

const printingRenderer = Renderer.layer.pipe(
  Layer.provide(Layer.mergeAll(CodeHighlighting.layer, MentionResolver.layer, platformLayer)),
);

const interactiveBaseLayer = Layer.mergeAll(
  interactiveRenderer,
  DocumentSession.layer,
  platformLayer,
);

const printingBaseLayer = Layer.mergeAll(printingRenderer, DocumentSession.layer, platformLayer);

const httpLayer = BunHttpServer.layer({
  hostname: editorCommand === null ? "127.0.0.1" : editorCommand.host,
  port:
    editorCommand !== null
      ? editorCommand.port
      : command instanceof UsageError || command._tag !== "dev"
        ? 0
        : DEV_PORT,
});

const failureMessage = async (effect: Effect.Effect<unknown, Error>): Promise<string | null> => {
  const exit = await Effect.runPromiseExit(effect);
  if (Exit.isSuccess(exit)) return null;
  const error = Cause.squash(exit.cause);
  return typeof error === "object" && error !== null && "message" in error
    ? String(error.message)
    : String(error);
};

const stylesheet = (
  slot: "markdown" | "code",
  file: string,
): Effect.Effect<string | null, never, Digest.Digest | FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const bytes = yield* readBytes(file);
    if (bytes === null) return null;
    return yield* stylesheetAddress(slot, bytes);
  });

const printExportBytes = (input: {
  readonly built: { readonly bytes: Uint8Array; readonly fetchedRemote: boolean };
  readonly options: ExportOptions;
  readonly source: string;
  readonly sourcePath: string;
}): Effect.Effect<
  Uint8Array,
  UsageError,
  | HttpServer.HttpServer
  | HttpPlatform.HttpPlatform
  | FileSystem.FileSystem
  | Path.Path
  | SecureRandom.SecureRandom
> =>
  Effect.gen(function* () {
    const pathService = yield* Path.Path;
    const found = yield* discover({ browser: null });
    if (!found.ok) return yield* UsageError.make({ message: found.message });
    const token = yield* mintSessionId;
    const context = yield* Effect.context<
      HttpServer.HttpServer | HttpPlatform.HttpPlatform | FileSystem.FileSystem | Path.Path
    >();
    return yield* Effect.scoped(
      Effect.gen(function* () {
        const origin = yield* Effect.acquireRelease(
          startExportOrigin({ document: input.built.bytes, token }).pipe(
            Effect.provideContext(context),
          ),
          (opened) => opened.close,
        );
        let last: { readonly stage: string; readonly message: string } | null = null;
        for (const candidate of found.candidates) {
          const attempt = yield* Effect.result(
            capturePdf(
              {},
              {
                executable: candidate.path,
                url: origin.url,
                deadlineMs: deadlineMsFor(input.source.length, input.built.fetchedRemote),
                header: input.options.header,
                footer: input.options.footer,
                pageName: pathService.basename(input.sourcePath),
              },
            ),
          );
          if (Result.isSuccess(attempt)) return attempt.success;
          last = attempt.failure;
          // A load failure is the document's, not the engine's: every engine
          // reports the same one, and printing elsewhere would hide it.
          if (attempt.failure.stage === "load") {
            return yield* UsageError.make({ message: attempt.failure.message });
          }
        }
        return yield* UsageError.make({
          message: last?.message ?? "Markdown Viewer: no print engine answered.",
        });
      }),
    );
  });

const run = async (): Promise<string | null> => {
  if (command instanceof UsageError) {
    // failureMessage is async, so it has no pipeable overload.
    // oxlint-disable-next-line effecttsgo/missed-pipeable-opportunity
    return failureMessage(Effect.fail(command).pipe(Effect.provide(interactiveBaseLayer)));
  }

  return await Match.value(command).pipe(
    Match.tag("version", () => {
      const text = formatVersion(currentVersion(appPackage.version, Bun.version));
      if (text === null) return VERSION_FAILURE;
      console.log(text);
      return null;
    }),
    Match.tag("render", (selected) =>
      failureMessage(
        runRender({
          file: selected.file,
          write: (line) => console.log(line),
          writeError: (line) => console.error(line),
        }).pipe(Effect.provide(printingBaseLayer)),
      ),
    ),
    Match.tag("export", (selected) =>
      failureMessage(
        runExportCommand(selected.file, selected.destination).pipe(
          Effect.provide(Layer.merge(printingBaseLayer, httpLayer)),
        ),
      ),
    ),
    Match.tag("editor", async (selected) => {
      const exit = await Effect.runPromiseExit(
        runEditor(selected.logFile, printingRenderer).pipe(
          Effect.provide(Layer.merge(interactiveBaseLayer, httpLayer)),
        ),
      );
      if (Exit.isFailure(exit)) {
        const error = Cause.squash(exit.cause);
        const message =
          typeof error === "object" && error !== null && "message" in error
            ? String(error.message)
            : String(error);
        const port = selected.port;
        if (port > 0 && /listen|EADDRINUSE|address/i.test(message)) {
          return `${message} The configured port ${port} is in use; set server.port or stop the other process.`;
        }
        return message;
      }
      // The page server holds an open listener; end-of-input ends the process.
      return process.exit(exit.value);
    }),
    Match.tag("preview", (selected) =>
      failureMessage(
        runServer(selected.file, true, selected.arm).pipe(
          Effect.provide(Layer.merge(interactiveBaseLayer, httpLayer)),
        ),
      ),
    ),
    Match.tag("dev", (selected) =>
      failureMessage(
        runServer(selected.file, false, selected.arm).pipe(
          Effect.provide(Layer.merge(interactiveBaseLayer, httpLayer)),
        ),
      ),
    ),
    Match.exhaustive,
  );
};

const failure = await run();

if (failure !== null) {
  console.error(failure);
  process.exitCode = 1;
}
