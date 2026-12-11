// @effect-diagnostics strictEffectProvide:off
/**
 * The debugging-port reader against a real file: line 1 is the port, line 2 the
 * browser path, and anything else is a file that cannot name an endpoint.
 */
import { Effect } from "effect";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { readActivePort } from "./cdp.ts";
import { testPlatform } from "../test-platform.ts";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** One profile directory holding the recorded lines. */
const profileWith = (text: string): string => {
  const root = mkdtempSync(join(tmpdir(), "preview-cdp-"));
  roots.push(root);
  writeFileSync(join(root, "DevToolsActivePort"), text);
  return root;
};

const readOf = (text: string) =>
  Effect.runPromise(readActivePort(profileWith(text)).pipe(Effect.provide(testPlatform)));

describe("readActivePort", () => {
  it("reads the port and the browser path", async () => {
    await expect(readOf("4131\n/devtools/browser/abc")).resolves.toEqual({
      port: 4131,
      browserPath: "/devtools/browser/abc",
    });
  });

  it("reads the highest port a socket can bind", async () => {
    await expect(readOf("65535\n/devtools/browser/abc")).resolves.toEqual({
      port: 65535,
      browserPath: "/devtools/browser/abc",
    });
  });

  it("keeps the port when the file's lines end the Windows way", async () => {
    await expect(readOf("4131\r\n/devtools/browser/abc\r\n")).resolves.toEqual({
      port: 4131,
      browserPath: "/devtools/browser/abc",
    });
  });

  it("refuses a port that is not a whole number in range", async () => {
    // `FiniteFromString` reads the line the way `Number` does, so `0x10` arrives
    // as 16; the filter pins the integer and the range, which is what a port has.
    await expect(readOf("4131.5\n/devtools/browser/abc")).resolves.toBeNull();
    await expect(readOf("70000\n/devtools/browser/abc")).resolves.toBeNull();
    await expect(readOf("0\n/devtools/browser/abc")).resolves.toBeNull();
    await expect(readOf("-1\n/devtools/browser/abc")).resolves.toBeNull();
  });

  it("refuses a file with no number or no browser path", async () => {
    await expect(readOf("abc\n/devtools/browser/abc")).resolves.toBeNull();
    await expect(readOf("4131")).resolves.toBeNull();
    await expect(readOf("4131\n   ")).resolves.toBeNull();
    await expect(readOf("")).resolves.toBeNull();
  });
});
