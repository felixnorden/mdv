import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Result } from "effect";
import { describe, expect, it } from "vitest";

import { PinMismatch, prepareFixture, sha256, verifyPin, type Provenance } from "./fixture-pin.ts";

const repo = resolve(import.meta.dirname, "../../../..");
const pinnedFile = resolve(repo, "fixtures/pinned/design.md");
const provenanceFile = resolve(repo, "fixtures/pinned/provenance.json");

const committed = {
  bytes: readFileSync(pinnedFile),
  provenance: JSON.parse(readFileSync(provenanceFile, "utf8")) as Provenance,
};

describe("fixture pin", () => {
  it("passes for the pinned copy as committed", () => {
    const verdict = verifyPin(committed);
    expect(verdict).toEqual(Result.succeed({ digest: committed.provenance.sha256 }));
  });

  it("fails a one-byte edit and names both digests", () => {
    const edited = new Uint8Array([...committed.bytes, 0x0a]);
    const verdict = verifyPin({ bytes: edited, provenance: committed.provenance });
    expect(Result.isFailure(verdict)).toBe(true);
    if (Result.isSuccess(verdict)) return;
    expect(verdict.failure.reason).toBe("digest-mismatch");
    expect(verdict.failure.detail).toContain(committed.provenance.sha256);
    expect(verdict.failure.detail).toContain(sha256(edited));
  });

  it("refuses a provenance record with no origin", () => {
    const verdict = verifyPin({
      bytes: committed.bytes,
      provenance: (({ origin: _origin, ...rest }) => rest)(committed.provenance),
    });
    expect(Result.isFailure(verdict)).toBe(true);
    if (Result.isSuccess(verdict)) return;
    expect(verdict.failure.reason).toBe("provenance-incomplete");
    expect(verdict.failure.detail).toContain("origin");
  });

  it("refuses a mismatched pin before any context opens", async () => {
    let contexts = 0;
    const attempt = prepareFixture({
      bytes: committed.bytes,
      provenance: committed.provenance,
      digest: () => "0".repeat(64),
      newContext: async () => {
        contexts += 1;
        return "context";
      },
    });
    await expect(attempt).rejects.toBeInstanceOf(PinMismatch);
    expect(contexts).toBe(0);
  });

  it("opens the context once the pin holds", async () => {
    const context = await prepareFixture({
      bytes: committed.bytes,
      provenance: committed.provenance,
      newContext: async () => "context",
    });
    expect(context).toBe("context");
  });
});
