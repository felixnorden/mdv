// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
/**
 * The entry's evidence: the page names the transport and the supervisor, and it
 * names no socket. The two deleted seams are what Slice 6 removed, so a source
 * that still calls one of them fails here.
 */
import { it } from "@effect/vitest";
import { Effect } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";

/** One source beside this test, as the entry ships it. */
const sourceOf = Effect.fnUntraced(function* (
  name: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(`${import.meta.dirname}/${name}`).pipe(Effect.orDie);
});

describe("the ported entry", () => {
  it.effect("mounts the shell and keeps one subscription for the page's life", () =>
    Effect.gen(function* () {
      const entry = yield* sourceOf("main.ts");

      expect(entry).toContain("BrowserHost.mountEffect(Shell");
      expect(entry).toContain("supervise(");
      expect(entry).toContain("PageClientTransportLayer({");
      // The program must not complete: completing would close the services' scope
      // and interrupt the supervisor with it.
      expect(entry).toContain("return yield* Effect.never;");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("names no socket: the two callback seams are gone", () =>
    Effect.gen(function* () {
      for (const file of ["main.ts", "commands.ts", "infrastructure.ts", "transport.ts"]) {
        const text = yield* sourceOf(file);

        expect(text, file).not.toContain("connectPort");
        expect(text, file).not.toContain("connectPageFrames");
        expect(text, file).not.toContain("socket.send(");
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("cancels by interrupting the export's own run", () =>
    Effect.gen(function* () {
      const commands = yield* sourceOf("commands.ts");

      expect(commands).toContain("Command.interrupt(StartExport)");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
