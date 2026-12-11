import { it } from "@effect/vitest";
import { Array as Arr, Effect, Schema, String as Str } from "effect";
import { describe, expect } from "vitest";

import { createLogSink, logFilePath } from "./log-sink.ts";

/** The failure the sink must swallow; tagged here only to keep the channel typed. */
class AppendFailure extends Schema.TaggedError<AppendFailure, { readonly brand: unique symbol }>()(
  "AppendFailure",
  { message: Schema.String },
) {}

const TEST_APPEND_FAILURE = AppendFailure.make({ message: "disk full" });

const recorder = () => {
  const calls: { readonly path: string; readonly text: string }[] = [];
  return {
    calls,
    append: (path: string, text: string) =>
      Effect.sync(() => {
        calls.push({ path, text });
      }),
    get text(): string {
      return Arr.join(
        Arr.map(calls, (call) => call.text),
        "",
      );
    },
  };
};

describe("createLogSink", () => {
  it.effect("appends to the process's own file, in order", () =>
    Effect.gen(function* () {
      const sink = recorder();
      const log = createLogSink({
        path: null,
        directory: "/cache/markdown-viewer",
        pid: 4242,
        capBytes: 1024,
        append: sink.append,
      });

      yield* log.write("first");
      yield* log.write("second");

      expect(sink.calls).toHaveLength(2);
      expect(
        Arr.every(
          sink.calls,
          (call) => call.path === logFilePath({ directory: "/cache/markdown-viewer", pid: 4242 }),
        ),
      ).toBe(true);
      expect(Str.endsWith(sink.calls[0]?.path ?? "", "4242.log")).toBe(true);
      expect(
        Arr.join(
          Arr.map(sink.calls, (call) => call.text),
          "",
        ),
      ).toBe("first\nsecond\n");
    }),
  );

  it.effect("writes the truncation note and then nothing when the cap is reached", () =>
    Effect.gen(function* () {
      const sink = recorder();
      const log = createLogSink({
        path: "/tmp/explicit.log",
        directory: "/cache",
        pid: 1,
        capBytes: 18,
        append: sink.append,
      });

      yield* log.write("a");
      yield* log.write("b");
      yield* log.write("c");

      expect(sink.text).toBe("a\nb\nlog truncated\n");
      expect(Str.endsWith(sink.text, "log truncated\n")).toBe(true);
      expect(sink.text).not.toContain("c\n");
      expect(Arr.every(sink.calls, (call) => call.path === "/tmp/explicit.log")).toBe(true);
    }),
  );

  it.effect("stops at the cap and ends with one truncation note", () =>
    Effect.gen(function* () {
      const sink = recorder();
      const log = createLogSink({
        path: "/tmp/explicit.log",
        directory: "/cache",
        pid: 1,
        capBytes: 64,
        append: sink.append,
      });

      for (let index = 0; index < 20; index += 1) {
        yield* log.write(`line-${index}-${Str.repeat("x", 10)}`);
      }

      expect(sink.text.length).toBeLessThanOrEqual(64);
      expect(sink.calls.at(-1)?.text).toBe("log truncated\n");
      expect(Arr.every(sink.calls, (call) => call.path === "/tmp/explicit.log")).toBe(true);
    }),
  );

  it.effect("drops a failed append without failing the session", () =>
    Effect.gen(function* () {
      const log = createLogSink({
        path: "/tmp/x.log",
        directory: "/cache",
        pid: 1,
        capBytes: 64,
        append: () => Effect.fail(TEST_APPEND_FAILURE),
      });

      yield* log.write("hello");
    }),
  );
});
