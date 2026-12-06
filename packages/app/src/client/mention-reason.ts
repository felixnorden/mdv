/**
 * One guard for the mention reason a sanitised node carries. Both arms read it,
 * so the closed vocabulary is applied in one place.
 */
import { DIAGNOSTIC_REASONS, type DiagnosticReason } from "@mdv/core/protocol";

export const reasonOf = (value: unknown): DiagnosticReason | null => {
  if (typeof value !== "string") return null;
  for (const reason of DIAGNOSTIC_REASONS) {
    if (reason === value) return reason;
  }
  return null;
};
