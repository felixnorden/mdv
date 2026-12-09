/**
 * The entry's evidence: the page names the transport and the supervisor, and it
 * names no socket. The two deleted seams are what Slice 6 removed, so a source
 * that still calls one of them fails here.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (name: string): string => readFileSync(new URL(name, import.meta.url), "utf8");

describe("the ported entry", () => {
  it("mounts the shell and keeps one subscription for the page's life", () => {
    const entry = source("./main.ts");
    expect(entry).toContain("BrowserHost.mountEffect(Shell");
    expect(entry).toContain("supervise(");
    expect(entry).toContain("layerTransport({");
    // The program must not complete: completing would close the services' scope
    // and interrupt the supervisor with it.
    expect(entry).toContain("return yield* Effect.never;");
  });

  it("names no socket: the two callback seams are gone", () => {
    for (const file of ["./main.ts", "./commands.ts", "./infrastructure.ts", "./transport.ts"]) {
      const text = source(file);
      expect(text, file).not.toContain("connectPort");
      expect(text, file).not.toContain("connectPageFrames");
      expect(text, file).not.toContain("socket.send(");
    }
  });

  it("cancels by interrupting the export's own run", () => {
    expect(source("./commands.ts")).toContain("Command.interrupt(StartExport)");
  });
});
