# Divergence debts the register cannot price yet

`divergences.md` holds at most the two entries the signed checkpoint agreed
(`docs/effect-ui/calibration.md`: "Agreed divergence exceptions: 2"). Every other
absence is real and none of them is excused: the table below has no rows, because
slice 15e paid each one by implementing the difference. A row that returns needs
an owner, the slice that pays it, the fixture it is priced on and the assertion
that replaces its absence. The two scope lines under the table are not debts: they
name rulings that forbid payment, and each prices its own absence.

A debt moves into the register only after a re-signature: the register is capped
at the signed two, so paying the first debt raises the count and fails its test
until the signer agrees a larger number. Nothing here may be dropped without a
decisions entry, and `infrastructure.test.ts` fails a row that loses its owner, its
fixture or an assertion, and fails a count that no longer matches the rows
recorded in `decisions.md` (round 8 counted seven; round 11 records six, because
slice 15e paid `line-numbers`). The scope table below is parsed and pinned
separately, to two rows with a price of their own.

**Owners and the selected scope.** Every row in the debt table belongs to slice
15, the chrome slice. `(display only)` marks the one row slice 15 pays by
rendering alone: the state is painted from the same view out of the wire tree,
with no message edge, no clipboard and no new pointer or click handler, so the
chrome slice needs no new plumbing for them. The signed checkpoint selects `core + block-list`,
and the plan runs at most one surface, so slice 15 does not run in this
execution: the debts stay unpaid and visible. If a later checkpoint selects
chrome, that slice pays them; until then the register under-reports the ported
page by one absence — the one that slice 15 could pay, now paid and one the scope forbids —
which the verdict says in those words.

| id  | what differs | owning slice | fixture to price it | planned assertion |
| --- | ------------ | ------------ | ------------------- | ----------------- |

## Scope decisions, not debts

Two absences are not debts at all: the design and plan keep diagram rendering out
of the ported arm ("diagram regions stay opaque content"), and slice 17 rules the
export sheet's generation absent ("produces **no file**"), so no slice may pay
either. Each is recorded as a scope line rather than a row with a fictional
owner:

| id                  | what differs                                                                                                                                                                                                                                                   | scope line                                                                                             | assertion when the register is read                                                                                                                                                                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `diagram-region`    | The tree carries the diagram's pending stamp in both arms; today's page overwrites it with `drawn` or `failed`, paints the drawing, and replaces the renderer's failure line with its own. The port paints the stamp and the renderer's line, and never draws. | Out of Scope — "Diagrams in the ported arm" (plan v3)                                                  | `expect(portedFacts.diagrams).toEqual(todayFacts.diagrams)` in `e2e-effect/fixtures.spec.ts`, over every example with a region; for `diagrams-translations.md` by name, the port's line starts "This diagram uses a construct the translator cannot express" and today's "This diagram family is not available in this page". |
| `export-generation` | Today's Done press writes a file, shows a determinate bar and names the result; the port's Done settles the sheet and writes nothing, because it has no exporter.                                                                                              | Out of Scope — "Slice 17 — the export trigger and a four-intent sheet … produce **no file**" (plan v3) | `expect(readdirSync(dir)).toEqual(before)`                                                                                                                                                                                                                                                                                    |

The export price is the directory beside the source, read before the press and
compared after it: a written file changes the list, and no assertion about the
page could see that.

The diagram price counts settled stamps only, so a ported page that dropped a diagram
block entirely would satisfy it too. The block's presence is pinned separately:
`e2e-effect/document.spec.ts` compares the two pages' `data-block-id` lists and
their text, so a lost region fails there.
