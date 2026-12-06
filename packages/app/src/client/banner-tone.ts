/**
 * The banner's three tones, apart from the chrome that draws them. The store
 * and the ported arm read this type, so it must not pull React into a closure.
 */
export type BannerTone = "warning" | "error" | "success";
