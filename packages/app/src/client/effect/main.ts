/**
 * The ported arm's entry. It is built into production and mounts only when the
 * dev gate is open, so a wrong address paints nothing and says why.
 */
import { bootPorted, mountEmptyRegion } from "./gate.ts";

const container = document.getElementById("effect-root");
const notice = document.getElementById("effect-notice");

const showNotice = (text: string): void => {
  if (notice === null) return;
  notice.textContent = text;
  notice.hidden = false;
};

if (container === null) {
  showNotice("the ported page has no #effect-root");
} else {
  bootPorted({
    location: window.location,
    container,
    mount: mountEmptyRegion,
    notice: showNotice,
  });
}
