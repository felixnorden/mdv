/**
 * The export document's attribute names, one constant each. The builder, the
 * inline scripts, the capture driver, the specs, and the fixtures read these
 * names rather than restating them.
 */

export const EXPORT_STATUS_ATTRIBUTE = "data-mdv-export-status";
export const EXPORT_FAILURE_ATTRIBUTE = "data-mdv-export-failure";
export const EXPORT_SCRIPT_ATTRIBUTE = "data-mdv-export-script";
export const EXPORT_CSS_ATTRIBUTE = "data-mdv-export-css";
export const EXPORT_FAMILY_ATTRIBUTE = "data-mdv-family";

export type ExportStatus = "pending" | "ready" | "failed";

export type ExportScriptSlot = "draw" | "readiness";

export type ExportCssSlot = "client" | "tokens" | "user-markdown" | "user-code" | "print";

/** The head's order; a later sheet wins by document order. */
export const EXPORT_CSS_ORDER: readonly ExportCssSlot[] = [
  "client",
  "tokens",
  "user-markdown",
  "user-code",
  "print",
];
