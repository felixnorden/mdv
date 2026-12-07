/**
 * The two pages a client directory holds, named once.
 *
 * `preview` and `dev` open one of them, and the ported page's dev gate accepts
 * the query the opener appends, so the entry path and the gate's parameter live
 * here rather than as two literals that can drift apart.
 */
export const ARM_PARAM = "arm";
export const ARM_VALUE = "effect";

export const PAGE_ARMS = ["react", "effect"] as const;
export type PageArm = (typeof PAGE_ARMS)[number];

export const isPageArm = (value: string): value is PageArm =>
  (PAGE_ARMS as readonly string[]).includes(value);

/** The entry, relative to the served client directory. */
export const pagePath = (arm: PageArm): string =>
  arm === "effect" ? "effect/index.html" : "index.html";

/**
 * The address a reader opens. Today's page is the server's own URL; the ported
 * page is a second entry under it, behind the gate's flag.
 */
export const pageAddress = (base: string, arm: PageArm): string => {
  if (arm === "react") return base;
  const url = new URL(pagePath(arm), base);
  url.searchParams.set(ARM_PARAM, ARM_VALUE);
  return url.href;
};
