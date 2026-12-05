import type { DiagnosticsLevel, SessionMessage } from "@mdv/core/protocol";

/** A page that received no member reads the declared default. */
export const DEFAULT_DIAGNOSTICS_LEVEL = "summary" as const;

export const levelOf = (session: SessionMessage | null): DiagnosticsLevel =>
  session?.diagnostics ?? DEFAULT_DIAGNOSTICS_LEVEL;
