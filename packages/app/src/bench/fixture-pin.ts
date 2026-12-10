// @effect-diagnostics asyncFunction:off
// The pin is the attribution of every number to one document. The pure half
// reads, digests and compares; the run-start guard reuses it so there is one
// implementation of "the fixture has not moved".
import { createHash } from "node:crypto";

import { Result, Schema } from "effect";

export type Provenance = {
  readonly origin: string;
  readonly commit: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly pinnedAt: string;
};

export type PinFailure = "digest-mismatch" | "provenance-incomplete";

/** Why a pin was refused, and the two figures that disagree. */
export type PinRefusal = { readonly reason: PinFailure; readonly detail: string };

/** The committed digest, or the refusal that stops the run before a context opens. */
export type PinVerdict = Result.Result<{ readonly digest: string }, PinRefusal>;

export const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

/** Verify one pinned copy against its recorded provenance. */
export const verifyPin = (input: {
  readonly bytes: Uint8Array;
  readonly provenance: Partial<Provenance>;
  readonly digest?: (bytes: Uint8Array) => string;
}): PinVerdict => {
  const { provenance } = input;
  const missing = (["origin", "commit", "bytes", "sha256", "pinnedAt"] as const).filter(
    (key) => provenance[key] === undefined || provenance[key] === "",
  );
  if (missing.length > 0) {
    return Result.fail({
      reason: "provenance-incomplete",
      detail: `provenance is missing: ${missing.join(", ")}`,
    });
  }
  const computed = (input.digest ?? sha256)(input.bytes);
  if (computed !== provenance.sha256) {
    return Result.fail({
      reason: "digest-mismatch",
      detail: `recorded ${String(provenance.sha256)}, computed ${computed}`,
    });
  }
  if (input.bytes.byteLength !== provenance.bytes) {
    return Result.fail({
      reason: "digest-mismatch",
      detail: `recorded ${String(provenance.bytes)} bytes, computed ${input.bytes.byteLength}`,
    });
  }
  return Result.succeed({ digest: computed });
};

/** A pin the run refuses: the tag keeps it distinct in a failure channel. */
export class PinMismatch extends Schema.TaggedError<
  PinMismatch,
  { readonly brand: unique symbol }
>()("PinMismatch", { message: Schema.String }) {}

/**
 * The run-start guard: verify the pin before a browser context exists, so a
 * moved fixture cannot produce a run that looks valid.
 */
export const prepareFixture = async <Context>(input: {
  readonly bytes: Uint8Array;
  readonly provenance: Partial<Provenance>;
  readonly digest?: (bytes: Uint8Array) => string;
  readonly newContext: () => Promise<Context>;
}): Promise<Context> => {
  const verdict = verifyPin({
    bytes: input.bytes,
    provenance: input.provenance,
    ...(input.digest === undefined ? {} : { digest: input.digest }),
  });
  if (Result.isFailure(verdict))
    throw PinMismatch.make({
      message: `fixture pin refused: ${verdict.failure.reason}: ${verdict.failure.detail}`,
    });
  return input.newContext();
};
