// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import {
  EXPORT_FAILURE_ATTRIBUTE,
  EXPORT_STATUS_ATTRIBUTE,
  readinessScript,
} from "@mdv/core/export";
import { Clock, Duration, Effect, FileSystem, Path, Ref, Schema } from "effect";

import {
  connectCdp,
  endpointOf,
  readActivePort,
  type ActivePort,
  type CdpSession,
  CdpError,
} from "./cdp.ts";
export class CaptureError extends Schema.TaggedError<
  CaptureError,
  { readonly brand: unique symbol }
>()("CaptureError", {
  stage: Schema.Literals(["launch", "load", "print", "teardown"]),
  message: Schema.String,
}) {}

export type EngineProcess = {
  readonly exited: Effect.Effect<number>;
  readonly kill: Effect.Effect<void>;
};

type CaptureClock = {
  readonly now: () => Effect.Effect<number>;
  readonly sleep: (millis: number) => Effect.Effect<void>;
};

export type CaptureInput = {
  readonly executable: string;
  /** The transient origin's address; it never reaches the argument vector. */
  readonly url: string;
  readonly deadlineMs: number;
  readonly header: boolean;
  readonly footer: boolean;
  readonly pageName: string;
  readonly families?: readonly string[];
};

export type CaptureDeps = {
  readonly spawn?: (argv: readonly string[]) => Effect.Effect<EngineProcess>;
  readonly connect?: (endpoint: string) => Effect.Effect<CdpSession, CdpError>;
  readonly readActivePort?: (
    profileDir: string,
  ) => Effect.Effect<ActivePort | null, never, FileSystem.FileSystem | Path.Path>;
  readonly profileDir?: string;
  readonly platform?: string;
  readonly clock?: CaptureClock;
};

const liveClock: CaptureClock = {
  now: () => Clock.currentTimeMillis,
  sleep: (millis) => Effect.sleep(Duration.millis(millis)),
};

/**
 * One array per platform, never a shell string. The address is navigated over
 * CDP, so the token never appears in `ps`; the profile is private and removed
 * with the job.
 */
export const engineArgv = (input: {
  readonly executable: string;
  readonly profileDir: string;
  readonly platform: string;
}): readonly string[] => {
  const common = [
    input.executable,
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${input.profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-default-apps",
  ];
  return [...common, ...(input.platform === "linux" ? ["--no-sandbox"] : []), "about:blank"];
};

const spawnBun = (argv: readonly string[]): Effect.Effect<EngineProcess> =>
  Effect.sync(() => {
    const child = Bun.spawn([...argv], { stdio: ["ignore", "ignore", "pipe"] });
    return {
      exited: Effect.promise(() => child.exited),
      kill: Effect.sync(() => {
        child.kill();
      }),
    };
  });

const waitForPort = (
  deps: CaptureDeps,
  profileDir: string,
  clock: CaptureClock,
): Effect.Effect<ActivePort, CaptureError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const read = deps.readActivePort ?? readActivePort;
    while (true) {
      const active = yield* read(profileDir);
      if (active !== null) return active;
      yield* clock.sleep(25);
    }
  });

const evaluate = (cdp: CdpSession, expression: string, sessionId: string) =>
  cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);

const readinessExpression = `document.documentElement.getAttribute("${EXPORT_STATUS_ATTRIBUTE}")`;

/** The first marked block's value; the page never computes this string. */
const failureExpression = `(document.querySelector("[${EXPORT_FAILURE_ATTRIBUTE}]") || { getAttribute: () => "" }).getAttribute("${EXPORT_FAILURE_ATTRIBUTE}")`;

const printParams = (input: CaptureInput): Record<string, unknown> => {
  const templates =
    input.header || input.footer
      ? {
          displayHeaderFooter: true,
          headerTemplate: `<div style="font-size:10px;width:100%;text-align:center;">${input.pageName.replace(/[<&]/gu, (character) => (character === "<" ? "&lt;" : "&amp;"))}</div>`,
          footerTemplate: '<div style="font-size:10px;width:100%;text-align:center;"></div>',
        }
      : { displayHeaderFooter: false };
  return { preferCSSPageSize: true, printBackground: true, ...templates };
};

const runCdp = (
  cdp: CdpSession,
  input: CaptureInput,
  clock: CaptureClock,
  stage: Ref.Ref<"launch" | "load" | "print">,
): Effect.Effect<Uint8Array, CaptureError> =>
  Effect.gen(function* () {
    const created = yield* cdp.send("Target.createTarget", { url: "about:blank" });
    // The CDP reply is a JSON object; these fields are the protocol's contract.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const targetId = (created as { targetId?: string }).targetId ?? "";
    const attached = yield* cdp.send("Target.attachToTarget", { targetId, flatten: true });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const sessionId = (attached as { sessionId?: string }).sessionId ?? "";

    yield* cdp.send("Page.enable", {}, sessionId);
    yield* cdp.send("Runtime.enable", {}, sessionId);
    yield* cdp.send("Page.navigate", { url: input.url }, sessionId);
    yield* Ref.set(stage, "load");

    const script = readinessScript({ families: input.families ?? [] });
    while (true) {
      const answer = yield* evaluate(cdp, readinessExpression, sessionId);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const value = (answer as { result?: { value?: unknown } }).result?.value;
      if (value === "ready") break;
      if (value === "failed") {
        const named = yield* evaluate(cdp, failureExpression, sessionId);
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        const asset = (named as { result?: { value?: unknown } }).result?.value;
        return yield* CaptureError.make({
          stage: "load",
          message: `Markdown Viewer: the export could not read ${typeof asset === "string" && asset !== "" ? asset : "an asset"}.`,
        });
      }
      yield* cdp.send("Runtime.evaluate", { expression: script, returnByValue: true }, sessionId);
      yield* clock.sleep(25);
    }

    yield* Ref.set(stage, "print");
    const printed = yield* cdp.send("Page.printToPDF", printParams(input), sessionId);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const data = (printed as { data?: string }).data ?? "";
    return new Uint8Array(Buffer.from(data, "base64"));
  }).pipe(
    Effect.mapError((error) =>
      error._tag === "CaptureError"
        ? error
        : CaptureError.make({
            stage: "launch",
            message: "the engine's debugging socket failed",
          }),
    ),
  );

/**
 * Launches the first discovered engine, waits for its own debugging endpoint,
 * opens the document, waits for `ready`, prints with the document's page box,
 * and closes what it opened. Every step is inside one deadline; a timeout
 * names the stage it was in. The profile directory is removed on every exit.
 */
export const capturePdf = (
  deps: CaptureDeps,
  input: CaptureInput,
): Effect.Effect<Uint8Array, CaptureError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const clock = deps.clock ?? liveClock;
    const stage = yield* Ref.make<"launch" | "load" | "print">("launch");
    const started = yield* clock.now();
    const deadline = started + input.deadlineMs;

    const profileDir =
      deps.profileDir ??
      (yield* fileSystem.makeTempDirectory({ prefix: "mdv-export-" }).pipe(
        Effect.mapError(() =>
          CaptureError.make({
            stage: "launch",
            message: "no temporary profile could be created",
          }),
        ),
      ));

    const timeout = <A, E, R>(
      effect: Effect.Effect<A, E, R>,
      at?: "launch" | "load" | "print",
    ): Effect.Effect<A, E | CaptureError, R> =>
      Effect.raceFirst(
        effect,
        Effect.gen(function* () {
          const left = deadline - (yield* clock.now());
          if (left > 0) yield* clock.sleep(left);
          return yield* CaptureError.make({
            stage: at ?? (yield* Ref.get(stage)),
            message: "the engine did not finish before the export deadline",
          });
        }),
      );

    const spawn = deps.spawn ?? spawnBun;
    const connect = deps.connect ?? connectCdp;

    const body = Effect.scoped(
      Effect.gen(function* () {
        yield* Effect.acquireRelease(
          spawn(
            engineArgv({
              executable: input.executable,
              profileDir,
              platform: deps.platform ?? process.platform,
            }),
          ),
          (process) => process.kill.pipe(Effect.orElseSucceed(() => undefined)),
        );

        const active = yield* timeout(waitForPort(deps, profileDir, clock), "launch");
        const cdp = yield* Effect.acquireRelease(
          timeout(
            connect(endpointOf(active)).pipe(
              Effect.mapError(() =>
                CaptureError.make({
                  stage: "launch",
                  message: "the engine's debugging socket did not open",
                }),
              ),
            ),
            "launch",
          ),
          (session) => session.close.pipe(Effect.orElseSucceed(() => undefined)),
        );

        return yield* timeout(runCdp(cdp, input, clock, stage));
      }),
    );

    return yield* body.pipe(
      Effect.ensuring(
        fileSystem
          .remove(profileDir, { recursive: true })
          .pipe(Effect.orElseSucceed(() => undefined)),
      ),
    );
  });

export type CaptureFailure = CaptureError;
