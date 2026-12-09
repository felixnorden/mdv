# Divergence debts the register cannot price yet

`divergences.md` holds at most the two entries the signed checkpoint agreed
(`docs/effect-ui/calibration.md`: "Agreed divergence exceptions: 2"). Every other
absence is real and none of them is excused: the table below has no rows, because
slice 15e paid each one by implementing the difference. A row that returns needs
an owner, the slice that pays it, the fixture it is priced on and the assertion
that replaces its absence. The two scope lines under the table were rulings that
forbade payment; slice 19 was asked to build both features instead, so neither
table has rows now.

A debt moves into the register only after a re-signature: the register is capped
at the signed two, so paying the first debt raises the count and fails its test
until the signer agrees a larger number. Nothing here may be dropped without a
decisions entry, and `infrastructure.test.ts` fails a row that loses its owner, its
fixture or an assertion, and fails a count that no longer matches the rows
recorded in `decisions.md` (round 8 counted seven; round 11 records six, because
slice 15e paid `line-numbers`). The scope table below is parsed and pinned
separately, and it holds no rows: a ruling that is paid stops being a ruling.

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

Two absences were not debts at all: the design and plan kept diagram rendering
out of the ported arm ("diagram regions stay opaque content"), and slice 17 ruled
the export sheet's generation absent ("produces **no file**"), so no slice could
pay either. Slice 19 (`slice-19-diagrams.md`) was asked to build both instead of
recording them, and did: the ported page draws every covered region with the same
pipeline and writes the same file, so both lines are paid rather than excused.

| id  | what differs | scope line | assertion when the register is read |
| --- | ------------ | ---------- | ----------------------------------- |
