import { jsonTextOf } from "../json-text.ts";

/**
 * The server-authored readiness script. It reads the root attribute first and
 * writes exactly one value, `ready` or `failed`; the driver's poll only ever
 * sees pending until every deferred step has settled. A marked block fails the
 * document; an unmarked image that rejects is a remote address the resolver
 * kept on purpose, so it changes nothing.
 */
export const readinessScript = (input: { readonly families: readonly string[] }): string => {
  const families = jsonTextOf(input.families) ?? "[]";
  return `(() => {
  const STATUS = "data-mdv-export-status";
  const FAILURE = "data-mdv-export-failure";
  const root = document.documentElement;
  if (root.getAttribute(STATUS) !== "pending") return;
  const families = ${families};
  const failures = [];
  const write = (value) => root.setAttribute(STATUS, value);

  // A block the resolver marked has already lost its image; no decode is left.
  if (document.querySelector("[" + FAILURE + "]") !== null) {
    write("failed");
    return;
  }

  const failureOf = (image) => {
    const block = image.closest("[" + FAILURE + "]");
    return block === null ? null : block.getAttribute(FAILURE);
  };

  const steps = [];
  if (document.fonts !== undefined && document.fonts.ready !== undefined) {
    steps.push(document.fonts.ready.catch(() => undefined));
  }
  for (const image of Array.from(document.images)) {
    if (typeof image.decode !== "function") continue;
    steps.push(
      image.decode().catch(() => {
        const named = failureOf(image);
        if (named !== null && named !== "") failures.push(named);
      }),
    );
  }

  Promise.all(steps).then(() => {
    if (failures.length > 0) {
      write("failed");
      return;
    }
    write("ready");
  });
})();
`;
};
