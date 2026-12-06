# Divergences between the ported page and today's page

An entry may live here only if it names what differs, why it differs, and the
browser assertion that proves the port still behaves for a reader. The slice
author writes entries; the reviewer checks them and never writes one.

Every other contract row must match. An entry is a debt with a reason, not a
blanket exemption.

**This table is capped at the two exceptions the signed checkpoint agreed**
(`calibration.md`: "Agreed divergence exceptions: 2"), and
`infrastructure.test.ts` fails a third. An absence that cannot be priced with a
browser assertion, or that arrives after the cap, is recorded in
`divergence-debts.md` with its owning slice, never here.

| id                  | area                          | reason                                                                                                                                                                                                                    | assertion                                                                    | source                        |
| ------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------- |
| `heading-copy-link` | a heading's copy-link control | Today's page puts a copy-link button beside every heading. The port paints the heading alone: the control needs the chrome slice's message and clipboard edge, so the button arrives with that slice.                     | `expect(await portedPage.locator("[data-mdv-copy-link]").count()).toBe(0)`   | `e2e-effect/document.spec.ts` |
| `image-fallback`    | a failed image                | Today's page swaps a failed image for a placeholder that prints the resolved reference. The port leaves the `img` in place: the fallback is an imperative listener, and the port's imperative role has no image item yet. | `expect(await portedPage.locator("[data-mdv-placeholder]").count()).toBe(0)` | `e2e-effect/document.spec.ts` |
