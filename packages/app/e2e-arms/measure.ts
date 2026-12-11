// @effect-diagnostics asyncFunction:off
// `measure:arms` — one fixture, one spawned server, one browser, one context per
// window. One page survives the experiment, so a window names no arm.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Array as Arr, Option, Schema, String as Str } from "effect";
import { chromium, type Browser } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e-harness/preview-server.ts";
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
import type { FixtureFamily } from "../src/bench/collectors.ts";
import { schedule } from "../src/bench/schedule.ts";
import { summarise, type RunDirectory, type WindowRun } from "../src/bench/summary.ts";
import { PROTOCOL_VERSION } from "@mdv/core/protocol";
import type { EnvelopeCapture } from "../src/bench/replay.ts";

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
  readonly fixtures: readonly FixtureFamily[];
  readonly iterations: number | null;
  readonly build: boolean;
  readonly settleMs: number;
};

const parse = (argv: readonly string[]): Options => {
  const value = (name: string): string | undefined =>
    argv.find((argument) => argument.startsWith(`--${name}=`))?.slice(name.length + 3);

  /** A flag's value, or the usage line. A bench measured on nonsense writes nothing. */
  const refused = (flag: string, raw: string, expected: string): never => {
    throw new Error(`measure:arms: --${flag}=${raw} is not ${expected}`);
  };

  const countAtLeastOne = Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThan(0));
  const millisAtLeastZero = Schema.FiniteFromString.check(
    Schema.isInt(),
    Schema.isGreaterThanOrEqualTo(0),
  );
  const countOf = Schema.decodeOption(countAtLeastOne);
  const millisOf = Schema.decodeOption(millisAtLeastZero);

  const fixtureList = value("fixtures");
  const iterations = value("iterations");
  const settle = value("settle");

  const families =
    fixtureList === undefined
      ? Arr.map(FIXTURES, (fixture) => fixture.family)
      : Arr.map(Str.split(fixtureList, ","), (name) => {
          const found = Arr.findFirst(FIXTURES, (fixture) => fixture.family === name);
          if (Option.isNone(found)) {
            return refused(
              "fixtures",
              name,
              `one of ${Arr.join(
                Arr.map(FIXTURES, (fixture) => fixture.family),
                ", ",
              )}`,
            );
          }
          return found.value.family;
        });

  const iterationCount =
    iterations === undefined
      ? null
      : Option.getOrElse(countOf(iterations), () =>
          refused("iterations", iterations, "a whole number above 0"),
        );
  const settleMs = Option.getOrElse(millisOf(settle ?? "150"), () =>
    refused("settle", settle ?? "150", "a whole number of milliseconds"),
  );

  return {
    fixtures: families,
    iterations: iterationCount,
    build: !argv.includes("--no-build"),
    settleMs,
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

  add("first-block-paint", render.firstBlockPaint, "ms", {
    fcp: render.fcp,
    lcp: render.lcp,
    // The attach timestamp stays beside the paint the reading now follows.
    attach: render.firstBlockAttach,
  });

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
  /** The page's own capture: envelopes, replayed at the transport layer. */
  readonly capture: EnvelopeCapture;
}): Promise<RunDirectory> => {
  const windows = schedule(
    input.options.iterations === null ? {} : { iterations: input.options.iterations },
  );
  const runs: WindowRun[] = [];
  for (const window of windows) {
    if (window.kind === "capture") continue;
    const session = await openReplayed({
      browser: input.browser,
      url: input.url,
      capture: input.capture,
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
      // The page's own capture, at its own address and on its own wire: the
      // recording is what every window replays, so it is taken once per fixture.
      const capture = await captureWindow({
        browser,
        url: server.url,
        poke: async () => {
          appendFileSync(copy.file, "\n\nReplayed patch paragraph.\n");
        },
      });
      if (capture.envelopes.length === 0) throw new Error("capture recorded nothing");
      if (capture.protocolVersion !== PROTOCOL_VERSION) {
        throw new Error(`capture protocol ${capture.protocolVersion} != ${PROTOCOL_VERSION}`);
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
        capture,
      });
      const dir = join(armsDir, fixture.family);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "capture.json"), JSON.stringify(capture));
      writeFileSync(join(dir, "run.json"), JSON.stringify(run, null, 2));
      const summary = summarise(run);
      writeFileSync(join(dir, "summary.json"), JSON.stringify(summary, null, 2));
      writeFileSync(
        join(dir, "run-meta.json"),
        JSON.stringify(
          {
            envelopes: capture.envelopes.length,
            tmp: tmpdir(),
            dir,
          },
          null,
          2,
        ),
      );
      outputs.push(run);
      index.push({ family: fixture.family, dir, counts: summary.counts });
      process.stdout.write(
        `measured ${fixture.family}: ${String(summary.counts.measured)} samples, ${String(capture.envelopes.length)} envelopes\n`,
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
