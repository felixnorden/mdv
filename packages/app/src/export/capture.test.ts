// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Layer, Option, Ref, String as Str } from "effect";
import { describe, expect } from "vitest";

import { capturePdf, type CaptureDeps, type CaptureInput } from "./capture.ts";
import type { CdpSession } from "./cdp.ts";

const CaptureTestLayer = Layer.merge(NodeFileSystem.layer, NodePath.layer);

const profileDir = "/tmp/mdv-capture-test";

const baseInput: CaptureInput = {
  executable: "/x/chrome",
  url: "http://127.0.0.1:4321/?token=s3cret-token",
  deadlineMs: 2_000,
  header: false,
  footer: false,
  pageName: "notes.md",
};

type Recorded = {
  readonly calls: { readonly method: string; readonly params: Record<string, unknown> }[];
};

const sessionDouble = (
  recorded: Recorded,
  readiness: "ready" | "never" | "failed",
  asset = "/tmp/mdv-test/missing.png",
): CdpSession => ({
  send: Effect.fn("send")(function* (method: string, params: Record<string, unknown> = {}) {
    recorded.calls.push({ method, params });
    if (method === "Target.createTarget") return yield* Effect.succeed({ targetId: "t1" });
    if (method === "Target.attachToTarget") return yield* Effect.succeed({ sessionId: "s1" });
    if (method === "Runtime.evaluate") {
      const expression = typeof params.expression === "string" ? params.expression : "";
      if (Str.startsWith(expression, "document.documentElement.getAttribute")) {
        if (readiness === "never") return yield* Effect.never;
        return yield* Effect.succeed({
          result: { value: readiness === "failed" ? "failed" : "ready" },
        });
      }
      if (Str.startsWith(expression, "(document.querySelector")) {
        return yield* Effect.succeed({ result: { value: asset } });
      }
      return yield* Effect.succeed({ result: { value: "ready" } });
    }
    if (method === "Page.printToPDF") {
      return yield* Effect.succeed({ data: Buffer.from("%PDF-1.4").toString("base64") });
    }
    return yield* Effect.succeed({});
  }),
  close: Effect.void,
});

type HarnessOptions = {
  readonly neverAnswers?: boolean;
  readonly failedAsset?: string;
  readonly clock?: CaptureDeps["clock"];
};

const harnessBody = Effect.fnUntraced(function* (
  input: Partial<CaptureInput>,
  options: HarnessOptions,
) {
  const argv = yield* Ref.make<readonly string[]>([]);
  const killed = yield* Ref.make(false);
  const recorded: Recorded = { calls: [] };

  const deps: CaptureDeps = {
    profileDir,
    platform: "darwin",
    clock: options.clock ?? fakeClock(),
    spawn: Effect.fnUntraced(function* (vector: readonly string[]) {
      yield* Ref.set(argv, vector);
      return {
        exited: Effect.never,
        kill: Ref.set(killed, true),
      };
    }),
    readActivePort: () => Effect.succeed({ port: 9222, browserPath: "/devtools/browser/abc" }),
    connect: () =>
      Effect.succeed(
        sessionDouble(
          recorded,
          options.neverAnswers === true
            ? "never"
            : options.failedAsset === undefined
              ? "ready"
              : "failed",
          options.failedAsset,
        ),
      ),
  };

  const result = yield* Effect.result(capturePdf(deps, { ...baseInput, ...input }));
  return { result, argv: yield* Ref.get(argv), killed: yield* Ref.get(killed), recorded };
}, Effect.provide(CaptureTestLayer));

const harness = (input: Partial<CaptureInput> = {}, options: HarnessOptions = {}) =>
  harnessBody(input, options);

const fakeClock = () => {
  let time = 0;
  return {
    now: () => Effect.sync(() => time),
    sleep: (millis: number) =>
      Effect.sync(() => {
        time += millis;
      }),
  };
};

describe("capture", () => {
  it.effect("launches with an argv vector and never puts the address on it", () =>
    Effect.gen(function* () {
      const run = yield* harness();

      expect(run.result._tag).toBe("Success");
      const argv = [...run.argv];
      expect(argv[0]).toBe("/x/chrome");
      expect(argv).toContain("--headless=new");
      expect(argv).toContain("--remote-debugging-port=0");
      expect(argv).toContain(`--user-data-dir=${profileDir}`);
      expect(argv.at(-1)).toBe("about:blank");
      for (const element of argv) {
        expect(element).not.toContain("s3cret-token");
        expect(element).not.toContain("127.0.0.1:4321");
        expect(element).not.toMatch(/\s/u);
      }
    }),
  );

  it.effect("asks for the document's page box and supplies no margin", () =>
    Effect.gen(function* () {
      const run = yield* harness();
      const print = Option.getOrUndefined(
        Arr.findFirst(run.recorded.calls, (call) => call.method === "Page.printToPDF"),
      );

      expect(print).toBeDefined();
      expect(print!.params.preferCSSPageSize).toBe(true);
      expect(print!.params.printBackground).toBe(true);
      for (const key of [
        "paperWidth",
        "paperHeight",
        "marginTop",
        "marginBottom",
        "marginLeft",
        "marginRight",
      ]) {
        expect(print!.params).not.toHaveProperty(key);
      }
    }),
  );

  it.effect("passes header and footer templates only when the options ask", () =>
    Effect.gen(function* () {
      const withHeader = yield* harness({ header: true, footer: false });
      const first = Option.getOrUndefined(
        Arr.findFirst(withHeader.recorded.calls, (call) => call.method === "Page.printToPDF"),
      );
      expect(first!.params.displayHeaderFooter).toBe(true);
      expect(String(first!.params.headerTemplate)).toContain("notes.md");
      expect(String(first!.params.footerTemplate)).not.toContain("date");

      const neither = yield* harness({ header: false, footer: false });
      const second = Option.getOrUndefined(
        Arr.findFirst(neither.recorded.calls, (call) => call.method === "Page.printToPDF"),
      );
      expect(second!.params.displayHeaderFooter).toBe(false);
      expect(second!.params).not.toHaveProperty("headerTemplate");
      expect(second!.params).not.toHaveProperty("footerTemplate");
    }),
  );

  it.effect("reports the stage it was in when the deadline expired", () =>
    Effect.gen(function* () {
      const run = yield* harness({ deadlineMs: 100 }, { neverAnswers: true, clock: fakeClock() });

      expect(run.result._tag).toBe("Failure");
      if (run.result._tag === "Failure") {
        expect(run.result.failure.stage).toBe("load");
      }
      expect(run.killed).toBe(true);
    }),
  );

  it.effect("fails the load stage with the asset the page could not read", () =>
    Effect.gen(function* () {
      const run = yield* harness({}, { failedAsset: "/tmp/docs/missing.png" });

      expect(run.result._tag).toBe("Failure");
      if (run.result._tag === "Failure") {
        expect(run.result.failure.stage).toBe("load");
        expect(run.result.failure.message).toBe(
          "Markdown Viewer: the export could not read /tmp/docs/missing.png.",
        );
      }
      expect(run.killed).toBe(true);
    }),
  );
});
