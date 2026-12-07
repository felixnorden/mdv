/**
 * The props a test mounts with: a page before its first session, painting the
 * shipped pair. One builder, because every slice that adds a prop would
 * otherwise edit every test's object literal — and a wrong literal is a test
 * that proves the wrong page.
 */
import type { FrameProps } from "./model.ts";

export const frameProps = (overrides: Partial<FrameProps> = {}): FrameProps => ({
  seed: null,
  session: null,
  view: { pageTheme: "mdv-light", colorMode: "light", width: "normal", scale: "normal" },
  slots: { light: "mdv-light", dark: "mdv-dark" },
  lineNumbers: false,
  ...overrides,
});
