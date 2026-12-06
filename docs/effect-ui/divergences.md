# Divergences between the ported page and today's page

An entry may live here only if it names what differs, why it differs, and the
browser assertion that proves the port still behaves for a reader. The slice
author writes entries; the reviewer checks them and never writes one.

Every other contract row must match. An entry is a debt with a reason, not a
blanket exemption.

| id                        | area                                 | reason                                                                                                                                                                                                                                | assertion                               | source                      |
| ------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | --------------------------- |
| `heading-until-session`   | `.preview-title` (the page's one h1) | The heading is the session's title or the document's own title. The ported page has no socket edge yet, so it receives neither and paints no h1; the h1 arrives with the socket slice, not before.                                    | `expect(headingOf(ported)).toBeNull()`  | `e2e-effect/parity.spec.ts` |
| `file-name-until-session` | `.preview-file-name`                 | The file-name line is the session's, shown only while the session asks for it. Without a session the ported page has no line to show, so it paints none; the value arrives with the socket slice, together with the heading above it. | `expect(fileNameOf(ported)).toBeNull()` | `e2e-effect/parity.spec.ts` |
