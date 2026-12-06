---
date: 2026-12-06T23:58:00.000Z
slug: effect-ui
kind: slice-verdict
session: qrspi-effect-ui
slice: 13
status: pass
---

# Slice 13 verdict — the block list renders the replay with the React mapper's fidelity

Committed from the reviewer's seventh round, after six rework rounds. The
verdict text is the reviewer's; the notes under "Changes after this verdict"
are the orchestrator's.

## Round 7 review

### Scope note

The packet contains the debts file, `divergences.ts`, the divergence test blocks
and the gate. Three claims point outside it — `e2e-effect/document.spec.ts`'s
block-id/text comparison, the six rows in `decisions.md` round 6, and
`calibration.md`'s "Agreed divergence exceptions: 2". The spec's comparison is
present in the tree (it compares the two pages' `data-block-id` lists and their
reading-surface text after stripping the fallback's text), and the other two are
verified in the committed decision row.

### Round-6 findings, checked against the packet

| Round-6 item                                                                    | State                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Blocker** — preamble said "slice 15 or 16" and the rail                       | **Cleared.** All six `owning slice` cells read `15 — chrome regions` (two with `(display only)`); nothing says 16 or the rail as an owner. 6 + 1 = the "seven absences", and the arithmetic reconciles with `toHaveLength(6)` and the one scope row. |
| **Major** — `(display only)` undefined                                          | **Cleared** in substance: the marker marks exactly the two rows carrying it, and "pays by rendering alone … no message edge and no clipboard" gives a reader enough to adjudicate.                                                                   |
| Minor — scope price counts settled stamps only                                  | **Cleared as a disclosure.** The file admits the gap and names the separate pin (`document.spec.ts`'s block-id and text comparison).                                                                                                                 |
| Minor — scope id not checked against the register                               | **Cleared.** The same `registered` set is tested against both tables, and the Set-size assertion catches a debt/scope collision.                                                                                                                     |
| Minor — `scopeLinesValid` comment overclaimed                                   | **Half cleared**; the test now pins the ruling's spelling.                                                                                                                                                                                           |
| Minor — "moves into the register when its owning slice lands" vs the signed cap | **Half cleared**; the claim is now replaced by the re-signature rule.                                                                                                                                                                                |
| Minor — three near-identical ladders                                            | **Cleared.** One `rowsOf(markdown, cells, name)` reader serves all three tables.                                                                                                                                                                     |

### Is the ownership prose true of the table?

Yes, row by row. Every `owning slice` cell is slice 15; no rail anywhere; the
marker count matches the prose's "two rows"; "does not run in this execution" is
consistent with every row being unpaid and with the register still capped at two.

### Is the scope/register cross-check real, and is the consolidation sound?

**Cross-check: real.** `registered` is built once from the register and tested
against both tables, plus intra-file id uniqueness. Ids only, which is the right
granularity — assertion transcription stays the register's own test.

**Consolidation: sound, no behaviour lost.** `rowsOf` runs one pipeline for all
three tables: pipe-start filter → strip outer pipes → split → trim → strip
backticks → drop dash-only rule rows → drop the header row → column-count check →
map. The debts reader still truncates at the scope heading; the scope reader
still reads only the tail; prose after a table cannot become a row; the counts
are pinned (5, 5, 4) and throw a named error.

### Remaining findings — no blocker, no major

M1, M2, M3, M4, M6 are wording and one missing negative test; M5 is a nit. They
were fixed in the same round (below) and none of them changed what the tools
enforce.

### Dimension scores (rubric)

| #   | Dimension                                  | Score | Hard | Evidence                                                                                                                               |
| --- | ------------------------------------------ | ----- | ---- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Model and update purity                    | **2** | yes  | `effect/update.ts` folds via imported `applyServerMessage`; the parsers and checks are pure over text; no clock, DOM or I/O.           |
| 2   | Commands for effects                       | **2** | yes  | No view or handler fires an effect; the socket edge only sends messages.                                                               |
| 3   | Streams for server push                    | **1** |      | The connection is the shared callback client; frames reach the model as messages, retries stay timers. Round 5 recorded the trade-off. |
| 4   | No imperative mutation of rendered content | **1** |      | Three escape hatches, all `gate-chrome` in `infrastructure.ts`; the notice writes text and an attribute on a node no view renders.     |
| 5   | Unstable-API containment                   | **2** |      | Pragma and reason on every `effect/ui*` import; the new modules import none.                                                           |
| 6   | Readable decomposition                     | **2** |      | One table reader, one fold, one mapper, one block view.                                                                                |

Escape-hatch count: **3**, all in `infrastructure.ts`. No hard zero.

**verdict: pass**

The condition on the pass: it rests on `e2e-effect/document.spec.ts` comparing
the two pages' `data-block-id` lists and text, which is the basis for calling the
scope price non-vacuous. That comparison is in the tree and passes.

## Changes after this verdict

- M1: the opening paragraph now says the six debts name their payer, fixture and
  price, and that the scope line names the ruling instead.
- M2: the "moves when its owning slice lands" sentence is replaced by the
  re-signature rule, not supplemented by it.
- M3: `(display only)` now excludes a new pointer or click handler, which is what
  separates it from the tooltip row.
- M4: a test pins the column-count guard (`6 cells`, `5 cells`).
- M6 and M5: the test asserts the ruling cites `plan v3`; the preamble no longer
  mentions a rail the file never defines.

## Deviations from the plan

- **The socket edge and the keyed lazy list landed with the block list.** Slice
  13's gate needs a snapshot to reach the page; slice 14 keeps the identity rule,
  the counting evidence, the mark test and the comparability bridge. Recorded in
  `decisions.md` round 6 and the plan's slice 14 file list.
- **Two physical files hold the mapping rules.** `hast-props.ts` carries both the
  property projection and the reference routing; the React arm imports and
  re-exports them. Review measured the cost: the React closure gained one module,
  the entry moved 114.5 → 115.6 KB, and 0.9 KB of its 2 KB tolerance is left.
- **The register holds two entries and the rest are debts.** The signed count is
  enforced in `infrastructure.test.ts`; six debts and one scope line live in
  `divergence-debts.md` with owners, fixtures and prices.
- **The image fallback is a divergence, not a deliverable.** The plan's slice-13
  paragraph no longer promises image placeholders.
