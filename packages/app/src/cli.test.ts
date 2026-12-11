import { Schema, String as Str } from "effect";
import { describe, expect, it } from "vitest";

import { parseArgs, UsageError } from "./cli.ts";
import { DEV_PORT } from "./dev-config.ts";
import { formatVersion, VERSION_FAILURE } from "./version-report.ts";

/** The refusal's sentence. A parse returns either a command or the error. */
const refusalOf = (value: unknown): string => (Schema.is(UsageError)(value) ? value.message : "");

describe("parseArgs", () => {
  it("returns the render command", () => {
    expect(parseArgs(["render", "a.md"])).toEqual({ _tag: "render", file: "a.md" });
  });

  it("returns the preview command", () => {
    expect(parseArgs(["preview", "a.md"])).toEqual({ _tag: "preview", file: "a.md" });
  });

  it("returns the dev command on the fixed dev port", () => {
    expect(parseArgs(["dev", "a.md"])).toEqual({
      _tag: "dev",
      file: "a.md",
      port: DEV_PORT,
    });
  });

  it("takes the dev port, so a test harness can put each server on its own", () => {
    expect(parseArgs(["dev", "a.md", "--port", "0"])).toMatchObject({ _tag: "dev", port: 0 });
    expect(parseArgs(["dev", "--port", "4321", "a.md"])).toMatchObject({ port: 4321 });
    for (const port of ["70000", "-1", "8.5", "http"]) {
      expect(parseArgs(["dev", "a.md", "--port", port]), port).toBeInstanceOf(UsageError);
    }
    // `preview` opens a browser and binds a free port of its own.
    expect(parseArgs(["preview", "a.md", "--port", "0"])).toBeInstanceOf(UsageError);
  });

  it("takes no --arm: one page is served, so there is no other to open", () => {
    expect(parseArgs(["preview", "a.md", "--arm", "effect"])).toBeInstanceOf(UsageError);
    expect(parseArgs(["dev", "a.md", "--arm", "react"])).toBeInstanceOf(UsageError);
  });

  it("refuses a flag it does not know, and a second file", () => {
    expect(parseArgs(["preview", "a.md", "--open"])).toBeInstanceOf(UsageError);
    expect(parseArgs(["preview", "a.md", "b.md"])).toBeInstanceOf(UsageError);
    expect(parseArgs(["render", "a.md", "--port", "0"])).toBeInstanceOf(UsageError);
  });

  it("returns the export command with its file and destination", () => {
    expect(parseArgs(["export", "a.md", "/tmp/a.html"])).toEqual({
      _tag: "export",
      file: "a.md",
      destination: "/tmp/a.html",
    });
  });

  it("reports a missing export destination", () => {
    const result = parseArgs(["export", "a.md"]);

    expect(result).toBeInstanceOf(UsageError);
    expect(refusalOf(result)).toContain("destination");
  });

  it("returns the version command", () => {
    expect(parseArgs(["version"])).toEqual({ _tag: "version" });
  });

  it("prints package, Bun, and editor wire versions and exits zero", () => {
    expect(
      formatVersion({
        packageVersion: "1.2.3",
        bunVersion: "1.4.2",
        editorProtocolVersion: 1,
      }),
    ).toBe("package 1.2.3\nbun 1.4.2\nwire 1");
  });

  it("exits one with one message when a value cannot be resolved", () => {
    expect(
      formatVersion({ packageVersion: null, bunVersion: "1.4.2", editorProtocolVersion: 1 }),
    ).toBeNull();
    expect(Str.split(VERSION_FAILURE, "\n")).toHaveLength(1);
  });

  it("returns the editor command with no file", () => {
    expect(parseArgs(["editor"])).toEqual({
      _tag: "editor",
      logFile: null,
      host: "127.0.0.1",
      port: 0,
      expose: false,
    });
  });

  it("carries an explicit editor log file", () => {
    expect(parseArgs(["editor", "--log-file", "/tmp/x.log"])).toEqual({
      _tag: "editor",
      logFile: "/tmp/x.log",
      host: "127.0.0.1",
      port: 0,
      expose: false,
    });
  });

  it("reports a missing --log-file value without a newline", () => {
    const result = parseArgs(["editor", "--log-file"]);

    expect(result).toBeInstanceOf(UsageError);
    expect(refusalOf(result)).toContain("--log-file");
    expect(refusalOf(result)).not.toContain("\n");
  });

  it("parses --host, --port, --expose and --log-file", () => {
    expect(
      parseArgs(["editor", "--host", "127.0.0.1", "--port", "3000", "--log-file", "/tmp/x.log"]),
    ).toEqual({
      _tag: "editor",
      logFile: "/tmp/x.log",
      host: "127.0.0.1",
      port: 3000,
      expose: false,
    });
  });

  it("refuses a non-loopback host with one message naming PT-5", () => {
    const result = parseArgs(["editor", "--host", "0.0.0.0"]);
    expect(result).toBeInstanceOf(UsageError);
    const message = refusalOf(result);
    expect(message).toContain("PT-5");
    expect(message).toContain("0.0.0.0");
  });

  it("refuses an exposure request with the same wording", () => {
    const result = parseArgs(["editor", "--expose"]);
    expect(result).toBeInstanceOf(UsageError);
    const message = refusalOf(result);
    expect(message).toContain("PT-5");
    expect(message).toContain("--expose");
  });

  it("names the command that owns a bad --port", () => {
    // The schema refuses a fraction, a negative number and the port above the
    // ceiling; the message says which command was asked.
    for (const port of ["70000", "-1", "8.5", "http"]) {
      const editor = parseArgs(["editor", "--port", port]);
      expect(refusalOf(editor), port).toContain(
        `editor --port needs a port number, received ${port}`,
      );

      const dev = parseArgs(["dev", "a.md", "--port", port]);
      expect(refusalOf(dev), port).toContain(`dev --port needs a port number, received ${port}`);
    }
  });

  it("names the command that owns a missing value", () => {
    expect(refusalOf(parseArgs(["editor", "--port"]))).toContain("editor --port needs a value");
    expect(refusalOf(parseArgs(["dev", "a.md", "--port"]))).toContain("dev --port needs a value");
  });

  it("reports a usage error without a stack trace", () => {
    const result = parseArgs(["render"]);

    expect(result).toBeInstanceOf(UsageError);
    expect(refusalOf(result)).toContain("file");
    expect(refusalOf(result)).not.toContain("\n");
  });
});
