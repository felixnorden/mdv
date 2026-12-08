/**
 * The props a test mounts with: a page before its first session, painting the
 * shipped pair. One builder, because every slice that adds a prop would
 * otherwise edit every test's object literal — and a wrong literal is a test
 * that proves the wrong page.
 */
import { defaultDisplay } from "../display.ts";
import type { FrameProps } from "./model.ts";

/** The shipped code pair, as the boot resolves it before any stored pick. */
const shippedDisplay = defaultDisplay();

export const frameProps = (overrides: Partial<FrameProps> = {}): FrameProps => ({
  seed: null,
  session: null,
  view: { pageTheme: "mdv-light", colorMode: "light", width: "normal", scale: "normal" },
  slots: { light: "mdv-light", dark: "mdv-dark" },
  code: { light: shippedDisplay.light.id, dark: shippedDisplay.dark.id },
  lineNumbers: false,
  // A first visit has no card open; today's page stores the one it opens.
  chrome: "none",
  ...overrides,
});
