// @effect-diagnostics asyncFunction:off
// `measure:arms` — one fixture, one spawned server, one browser, one context per
// window. Calibration measures the React arm alone; verdict mode measures both.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";
import {
  measureGesture,
  patchMarkCount,
  paintAfterLastPatchMark,
  readRender,
  scrollAndSample,
  waitForFirstBlock,
} from "./browser-collectors.ts";
import { collectHeap, openCdp, throttle } from "./cdp.ts";
import { captureWindow, openReplayed, replayPatches, type WindowSession } from "./replay-driver.ts";
import {
  heapDelta,
  interactivityReading,
  scrollReading,
  type Reading,
} from "../src/bench/collectors.ts";
import { armAddress } from "../src/bench/arm-address.ts";
import type { FixtureFamily } from "../src/bench/mapping.ts";
import { schedule, type Arm } from "../src/bench/schedule.ts";
import { summarise, type Mode, type RunDirectory, type WindowRun } from "../src/bench/summary.ts";
import { PROTOCOL_VERSION } from "@mdv/core/protocol";
import type { Capture } from "../src/bench/replay.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = resolve(here, "../../..");
const app = resolve(here, "..");
const armsDir = resolve(app, "bench/arms");

type FixtureConfig = {
  readonly family: FixtureFamily;
  readonly path: string;
  readonly patch: boolean;
  readonly scroll: boolean;
  readonly gestures: boolean;
  readonly heap: boolean;
};

export const FIXTURES: readonly FixtureConfig[] = [
  {
    family: "render-1mb",
    path: "fixtures/generated/1mb.md",
    patch: true,
    scroll: true,
    gestures: true,
    heap: false,
  },
  {
    family: "render-100kb",
    path: "fixtures/generated/100kb.md",
    patch: true,
    scroll: false,
    gestures: false,
    heap: false,
  },
  {
    family: "kitchen-sink",
    path: "fixtures/kitchen-sink.md",
    patch: false,
    scroll: true,
    gestures: true,
    heap: false,
  },
  {
    family: "pinned-document",
    path: "fixtures/pinned/design.md",
    patch: false,
    scroll: false,
    gestures: true,
    heap: true,
  },
];

const GESTURES = [
  ["inspector", "[data-inspector-toggle]"],
  ["toc", ".mdv-toc__link"],
  ["export", "[data-export-toggle]"],
] as const;

/**
 * The gestures one fixture measures. The generated 1 MB document carries no
 * rail, so its one gesture is the inspector toggle: the chrome toggle the
 * register's `render-1mb × gesture-latency` row names.
 */
const gestureSelectorsFor = (fixture: FixtureConfig): readonly (readonly [string, string])[] =>
  fixture.family === "render-1mb" ? [["inspector", "[data-inspector-toggle]"]] : GESTURES;

type Options = {
  readonly mode: Mode;
  readonly fixtures: readonly FixtureFamily[];
  readonly iterations: { readonly unthrottled?: number; readonly throttled?: number } | null;
  readonly arms: readonly Arm[];
  readonly build: boolean;
  readonly settleMs: number;
};

const parse = (argv: readonly string[]): Options => {
  const value = (name: string): string | undefined =>
    argv.find((argument) => argument.startsWith(`--${name}=`))?.slice(name.length + 3);
  const mode = (value("mode") ?? "calibration") as Mode;
  const fixtureList = value("fixtures");
  const arms = (value("arms") ?? (mode === "calibration" ? "react" : "react,effect")).split(
    ",",
  ) as Arm[];
  const iterations =
    value("iterations")
      ?.split(",")
      .map((pair) => pair.split(":")) ?? null;
  return {
    mode,
    fixtures:
      fixtureList === undefined
        ? FIXTURES.map((fixture) => fixture.family)
        : (fixtureList.split(",") as FixtureFamily[]),
    iterations:
      iterations === null
        ? null
        : {
            unthrottled:
              iterations.find(([name]) => name === "unthrottled")?.[1] === undefined
                ? undefined
                : Number(iterations.find(([name]) => name === "unthrottled")![1]),
            throttled:
              iterations.find(([name]) => name === "throttled")?.[1] === undefined
                ? undefined
                : Number(iterations.find(([name]) => name === "throttled")![1]),
          },
    arms,
    build: !argv.includes("--no-build"),
    settleMs: Number(value("settle") ?? "150"),
  };
};

const git = (args: readonly string[]): string => {
  const result = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
  return result.stdout.trim();
};

const digestOf = (file: string): string =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

const buildClient = (): void => {
  // Both passes, or a React-only build would delete the ported artifact the
  // run is about to measure.
  const result = spawnSync("bun", ["run", "build:client"], { cwd: app, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`client build failed with ${String(result.status)}`);
};

const readingsFor = async (input: {
  readonly session: WindowSession;
  readonly fixture: FixtureConfig;
  readonly cpuRate: number;
  readonly settleMs: number;
  readonly gestureSelectors: readonly (readonly [string, string])[];
}): Promise<readonly Reading[]> => {
  const { session, fixture } = input;
  const { page, context } = session;
  const cdp = await openCdp(context, page);
  if (input.cpuRate !== 1) await throttle(cdp, input.cpuRate);
  await waitForFirstBlock(page);
  await page.waitForTimeout(input.settleMs);
  const render = await readRender(page);
  const heapAtFirstBlock = fixture.heap ? await collectHeap(cdp) : 0;
  const readings: Reading[] = [];
  const add = (
    metricFamily: Reading["metricFamily"],
    value: number,
    unit: Reading["unit"],
    contextExtra: Record<string, number> = {},
  ): void => {
    if (!Number.isFinite(value)) return;
    readings.push({
      fixtureFamily: fixture.family,
      metricFamily,
      value,
      unit,
      context: contextExtra,
    });
  };

  add("first-block-paint", render.firstBlockPaint, "ms", { fcp: render.fcp, lcp: render.lcp });

  if (fixture.patch) {
    const patches = replayPatches(session);
    let value = Number.NaN;
    if (patches.length > 0) {
      const before = await patchMarkCount(page);
      for (const frame of patches) session.sendPatch(frame);
      await page.waitForFunction(
        (count) =>
          performance.getEntriesByType("mark").filter((entry) => entry.name === "preview:patch")
            .length > count,
        before,
        { timeout: 15_000 },
      );
      value = await paintAfterLastPatchMark(page);
    }
    add("patch-latency", value, "ms");
  }

  if (fixture.gestures) {
    const samples: Record<string, number | Error> = {};
    for (const [name, selector] of input.gestureSelectors) {
      try {
        samples[name] = await measureGesture(page, selector);
      } catch (cause) {
        samples[name] = cause instanceof Error ? cause : new Error(String(cause));
      }
    }
    const reading = interactivityReading(samples);
    add("gesture-latency", reading.value, "ms", { failed: reading.failed.length });
  }

  if (fixture.scroll) {
    const frames = await scrollAndSample(page, 1200);
    add("scroll-p95", scrollReading(frames).p95, "ms");
  }

  if (fixture.heap) {
    const afterGestures = await collectHeap(cdp);
    add(
      "heap",
      heapDelta({ snapshot: heapAtFirstBlock, after: afterGestures, collections: 2 }).deltaBytes,
      "bytes",
    );
  }
  return readings;
};

const runFixture = async (input: {
  readonly fixture: FixtureConfig;
  readonly options: Options;
  readonly browser: Browser;
  readonly url: string;
  readonly identity: RunDirectory["identity"];
  /** Each arm's own capture: frames for the React page, envelopes for the port. */
  readonly captures: Readonly<Partial<Record<Arm, Capture>>>;
}): Promise<RunDirectory> => {
  const windows = schedule(
    input.options.iterations === null ? {} : { iterations: input.options.iterations },
  ).filter((window) => window.arm === null || input.options.arms.includes(window.arm));
  const runs: WindowRun[] = [];
  for (const window of windows) {
    if (window.kind === "capture") continue;
    if (window.arm === null) continue;
    const capture = input.captures[window.arm];
    if (capture === undefined) throw new Error(`no capture for the ${window.arm} arm`);
    const session = await openReplayed({
      browser: input.browser,
      url: armAddress(input.url, window.arm),
      arm: window.arm,
      capture,
    });
    try {
      const readings = await readingsFor({
        session,
        fixture: input.fixture,
        cpuRate: window.cpuRate,
        settleMs: input.options.settleMs,
        gestureSelectors: gestureSelectorsFor(input.fixture),
      });
      runs.push({ window, readings });
    } finally {
      await session.close();
    }
  }
  return { identity: input.identity, windows: runs };
};

export const measure = async (options: Options): Promise<readonly RunDirectory[]> => {
  if (options.build) buildClient();
  const commit = git(["rev-parse", "HEAD"]);
  const branch = git(["branch", "--show-current"]);
  const identityBase = {
    machine: `${process.platform} ${release()}`,
    release: release(),
    cpu: cpus()[0]?.model ?? "unknown",
    commit,
    branch,
    mode: options.mode,
  };
  const outputs: RunDirectory[] = [];
  const index: unknown[] = [];
  mkdirSync(armsDir, { recursive: true });

  for (const family of options.fixtures) {
    const fixture = FIXTURES.find((candidate) => candidate.family === family);
    if (fixture === undefined) throw new Error(`unknown fixture family: ${family}`);
    const copy = copyFixture(fixture.path);
    const server = await startPreview(copy.file);
    const browser = await chromium.launch();
    try {
      // One capture per measured arm, at that arm's own address and on its own
      // wire: the pages do not speak the same protocol, so neither can replay
      // the other's recording.
      const captures: Partial<Record<Arm, Capture>> = {};
      for (const arm of options.arms) {
        const capture = await captureWindow({
          browser,
          url: armAddress(server.url, arm),
          arm,
          poke: async () => {
            appendFileSync(copy.file, "\n\nReplayed patch paragraph.\n");
          },
        });
        const count = capture.kind === "frames" ? capture.frames.length : capture.envelopes.length;
        if (count === 0) throw new Error(`capture recorded nothing for the ${arm} arm`);
        if (capture.protocolVersion !== PROTOCOL_VERSION) {
          throw new Error(`capture protocol ${capture.protocolVersion} != ${PROTOCOL_VERSION}`);
        }
        captures[arm] = capture;
      }
      const identity: RunDirectory["identity"] = {
        ...identityBase,
        fixture: fixture.path,
        fixtureFamily: fixture.family,
        fixtureDigest: digestOf(resolve(repo, fixture.path)),
      };
      const run = await runFixture({
        fixture,
        options,
        browser,
        url: server.url,
        identity,
        captures,
      });
      const dir = join(armsDir, `${fixture.family}-${options.mode}`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "capture.json"), JSON.stringify(captures));
      writeFileSync(join(dir, "run.json"), JSON.stringify(run, null, 2));
      const summary = summarise(run);
      writeFileSync(join(dir, "summary.json"), JSON.stringify(summary, null, 2));
      writeFileSync(
        join(dir, "run-meta.json"),
        JSON.stringify(
          {
            captures: Object.fromEntries(
              Object.entries(captures).map(([arm, capture]) => [
                arm,
                capture.kind === "frames" ? capture.frames.length : capture.envelopes.length,
              ]),
            ),
            tmp: tmpdir(),
            dir,
          },
          null,
          2,
        ),
      );
      outputs.push(run);
      index.push({ family: fixture.family, mode: options.mode, dir, counts: summary.counts });
      process.stdout.write(
        `measured ${fixture.family}: ${String(summary.counts.measured)} samples, ${Object.entries(
          captures,
        )
          .map(
            ([arm, capture]) =>
              `${arm} ${String(capture.kind === "frames" ? capture.frames.length : capture.envelopes.length)}`,
          )
          .join(", ")}\n`,
      );
    } finally {
      await browser.close();
      await server.stop();
      copy.stop();
    }
  }

  writeFileSync(join(armsDir, "index.json"), JSON.stringify(index, null, 2));
  return outputs;
};

if (import.meta.main) {
  const options = parse(process.argv.slice(2));
  await measure(options);
  process.stdout.write("measure:arms done\n");
}
