# Divergence debts the register cannot price yet

`divergences.md` holds at most the two entries the signed checkpoint agreed
(`docs/effect-ui/calibration.md`: "Agreed divergence exceptions: 2"). Every other
absence is real and none of them is excused: the seven debts below each name the
slice that pays them, the fixture they are priced on and the assertion they will
gain, and the one scope line below them names the ruling that forbids payment.

A debt moves into the register only after a re-signature: the register is capped
at the signed two, so paying the first debt raises the count and fails its test
until the signer agrees a larger number. Nothing here may be dropped without a
decisions entry, and `infrastructure.test.ts` fails a row that loses its owner, its
fixture or an assertion, and fails a count that no longer matches the seven rows
recorded in `decisions.md` round 8. The scope table below is parsed and pinned
separately, to exactly one row with a price of its own.

**Owners and the selected scope.** Every row in the debt table belongs to slice
15, the chrome slice. `(display only)` marks the three rows slice 15 pays by
rendering alone: the state is painted from the same view out of the wire tree,
with no message edge, no clipboard and no new pointer or click handler, so the
chrome slice needs no new plumbing for them. The signed checkpoint selects `core + block-list`,
and the plan runs at most one surface, so slice 15 does not run in this
execution: the debts stay unpaid and visible. If a later checkpoint selects
chrome, that slice pays them; until then the register under-reports the ported
page by eight absences — seven that slice 15 can pay and one the scope forbids —
which the verdict says in those words.

| id                     | what differs                                                                                                                | owning slice                       | fixture to price it                                                    | planned assertion                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `block-action-cluster` | Today's page wraps each code, table and diagram payload in a copy cluster; the port paints none.                            | 15 — chrome regions                | `kitchen-sink.md`                                                      | `expect(await portedPage.locator("[data-mdv-actions]").count()).toBe(0)`                             |
| `markdown-link-click`  | Both pages paint `data-mdv-link="markdown"`; today's page intercepts the click, the port navigates.                         | 15 — chrome regions                | `kitchen-sink.md`                                                      | `expect(new URL(portedPage.url()).pathname.startsWith("/local/")).toBe(true)`                        |
| `mention-tooltip`      | The port paints the tooltip hidden and never reveals it; today's page sets `data-shown="true"` on pointer enter.            | 15 — chrome regions                | `fixtures/mentions-issues.md`                                          | `expect(await portedPage.locator(".mdv-tooltip[data-shown]").count()).toBe(0)`                       |
| `scrollable-fence`     | Today's page marks an outgrowing fence with a tab stop, `role="group"`, a name and `data-mdv-scroll`.                       | 15 — chrome regions                | a fixture with a fence wider than the reading box, added with slice 15 | `expect(await portedPage.locator("[data-mdv-scroll]").count()).toBe(0)`                              |
| `line-numbers`         | Today's page writes `data-line-numbers` on the reading surface; the port paints none.                                       | 15 — chrome regions (display only) | `kitchen-sink.md`                                                      | `expect(await portedPage.locator("#preview-document").getAttribute("data-line-numbers")).toBe(null)` |
| `shell-layout-style`   | Today's page writes the session's custom properties on the shell; the port paints none.                                     | 15 — chrome regions (display only) | a fixture whose session sets a width, added with slice 15              | `expect(await portedPage.locator(".preview-shell").getAttribute("style")).toBe(null)`                |
| `theme-sheets`         | Today's page links the configured page and code theme sheets (`syncThemeSheets`); the port loads the app's own sheets only. | 15 — chrome regions (display only) | `kitchen-sink.md` with a configured `markdownCss`, added with slice 15 | `expect(await portedPage.locator('link[data-slot="markdown"]').count()).toBe(0)`                     |

## Scope decisions, not debts

One absence is not a debt at all: the design and plan keep diagram rendering out
of the ported arm ("diagram regions stay opaque content"), so no slice may pay
it. It is recorded as a scope line rather than a row with a fictional owner:

| id               | what differs                                                                                                                                                                    | scope line                                            | assertion when the register is read                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `diagram-region` | The tree carries the diagram's pending stamp in both arms; today's page overwrites it with `drawn` or `failed` and paints the region or its failure, which the port never does. | Out of Scope — "Diagrams in the ported arm" (plan v3) | `expect(await portedPage.locator('[data-mdv-diagram-state="drawn"], [data-mdv-diagram-state="failed"], [data-mdv-diagram-rendered], [data-mdv-diagram-error]').count()).toBe(0)` |

The price counts settled stamps only, so a ported page that dropped a diagram
block entirely would satisfy it too. The block's presence is pinned separately:
`e2e-effect/document.spec.ts` compares the two pages' `data-block-id` lists and
their text, so a lost region fails there.
