---
date: 2026-12-07T13:10:00.000Z
slug: effect-ui
kind: verdict
session: qrspi-effect-ui
status: decided
---

# The verdict — the port reaches parity, not a win

The pre-registered rule decides this experiment. It ran once, on all four
fixtures, and it is not re-rolled.

## The run

| fact              | value                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------- |
| code measured     | `e4ef36d` — both pages built by the same `measure:arms` invocation                                              |
| machine           | darwin 27.2.0, Apple M1 Max, 10 cores, AC power                                                                 |
| schedule          | 4 fixtures × 4 repeats, N = 20 unthrottled and N = 10 at 4× CPU, both arms                                      |
| windows           | 1,024 (64 warmups, 960 measured: 640 unthrottled, 320 at 4× CPU)                                                |
| fixtures and pins | `render-1mb` `1071a6a5…`, `render-100kb` `3db00c92…`, `kitchen-sink` `bee8c5bf…`, `pinned-document` `1f1b43bc…` |
| judged paths      | 6 of the register's 9 rows                                                                                      |

The verdict tooling changed after the run (`engine.ts`, `rule.ts`, `verdict.ts`):
the per-repeat stability input and the medians in the committed artefact were
missing, so the first `verdict:arms` could not have supported its own record.
Those edits touch reporting only; the measured pages are the ones in `e4ef36d`,
and the reason lines below are byte-identical to the first pass.

## Outcome

**`inconclusive`.** The rule leaves React standing (`RULE.onInconclusive =
"react-stays"`), and no second run is scheduled.

The hotspot is `pinned-document × heap`, room 155,060 B, target 124,054.4 B (80 %
of React's median). The ported arm's median is **the same to the byte**:

| condition   | React median | React MAD | flex median | flex MAD |
| ----------- | ------------ | --------- | ----------- | -------- |
| unthrottled | 155,068 B    | 8 B       | 155,068 B   | 4 B      |
| 4× CPU      | 229,700 B    | 62 B      | 229,694 B   | 70 B     |

The heap reading is the document, not the view: both arms hold the same decoded
wire tree and the same block map, so the retained heap cannot separate them. The
20 % target was calibrated on React's own room and was never reachable by
removing a view layer that does not hold the document.

## Every judged path

| path                               | React median        | flex median         | ratio       |
| ---------------------------------- | ------------------- | ------------------- | ----------- |
| `render-1mb × first-block-paint`   | 369.3 / 1230.3      | 368.8 / 1275.5      | 1.00 / 1.04 |
| `render-1mb × patch-latency`       | 46.1 / 126.1        | 46.9 / 132.3        | 1.02 / 1.05 |
| `render-1mb × scroll-p95`          | 16.8 / 16.8         | 16.8 / 16.8         | 1.00 / 1.00 |
| `render-100kb × first-block-paint` | 85.3 / 234.1        | 86.6 / 229.7        | 1.02 / 0.98 |
| `render-100kb × patch-latency`     | 32.1 / 45.1         | 33.0 / 43.1         | 1.03 / 0.96 |
| `pinned-document × heap`           | 155,068 / 229,700 B | 155,068 / 229,694 B | 1.00 / 1.00 |

Medians are unthrottled / 4× CPU, milliseconds unless marked. Every difference is
within one MAD, so no path is a win and none is a loss.

Three register rows were never in the contest: `pinned-document ×
first-block-paint`, `pinned-document × gesture-latency`, and the three
`kitchen-sink` rows (`first-block-paint`, `gesture-latency`, `scroll-p95`) — the
last group belongs to the chrome slice, which the signed scope did not fund. They
are recorded `not-comparable`, which is the "never a tie and never a loss" rule.

## Guards and bundle

| gate                     | limit                   | measured                          | result |
| ------------------------ | ----------------------- | --------------------------------- | ------ |
| first-block paint (10 %) | React × 1.10            | `render-1mb` 1275.5 vs 1353.3     | clear  |
| click response (10 %)    | React × 1.10            | no judged gesture path            | n/a    |
| bundle (15 %)            | 114.5 × 1.15 = 131.7 KB | flex 70.1 KB                      | clear  |
| React entry (2 KB)       | 114.5 + 2 = 116.5 KB    | 115.6 KB measured, 114.5 recorded | clear  |

## Repeats

`["inconclusive", "inconclusive", "inconclusive", "inconclusive"]` — the pooled
shortfall holds in every repeat, in both conditions.

## The per-slice rubric record

Hard dimensions are 1 and 2; a hard zero would veto a runtime win.

| slice | 1 purity | 2 commands | 3 streams | 4 mutation | 5 containment | 6 decomposition | escape hatches | verdict |
| ----- | -------- | ---------- | --------- | ---------- | ------------- | --------------- | -------------- | ------- |
| 9     | 1 (hard) | 1 (hard)   | 0         | 1          | 2             | 2               | 4              | pass    |
| 10    | 2 (hard) | 2 (hard)   | 0         | 2          | 2             | 2               | 6              | pass    |
| 11    | 2 (hard) | 2 (hard)   | 1         | 1          | 2             | 2               | 4              | pass    |
| 12    | 2 (hard) | n/e        | n/e       | 1          | n/e           | 2               | 3              | pass    |
| 13    | 2 (hard) | 2 (hard)   | 1         | 1          | 2             | 2               | 3              | pass    |
| 14    | 2 (hard) | 2 (hard)   | 1         | 1          | 2             | 2               | 3              | pass    |

No hard zero anywhere, so the idiom veto never fired. Dimension 3 stands at 1
because the inbound edge is the shared callback client, not the framework's
subscription; dimension 4 stands at 1 because the fail-closed notice writes text
and an attribute on a node no view renders. Both were recorded in their slices.

## The promotion decision

**`react-stands`.**

> the runtime verdict is inconclusive, so React stands and nothing re-runs

The idiom table is not consulted: `promote()` short-circuits on any runtime
outcome that is not `win`, so a rubric score cannot change this. That order is
the pre-registered one, and it is the reason six `pass` verdicts settle nothing
about promotion.

## What this result says

The ported page paints the same document, in the same order, from the same
sanitised tree, and it does so at **70.1 KB gzip against React's 115.6 KB** —
39 % less initial JavaScript. On the six paths the register judges, that
difference buys nothing measurable: first-block paint, patch latency, scroll p95
and retained heap all land within one MAD of React.

The honest conclusion is the one the rule writes: no path wins, so React stays.
The port is not deleted as a failure of fidelity — it passed six slice reviews —
but it is deleted as a loser of this comparison, per `cleanup.md` section 3, and
the records in this directory stay.

## Deviations, and one defect the run exposed

- **The per-repeat stability input was not wired.** `rule.ts` accepted
  `repeatOutcomes`; nothing computed it, so the first verdict wrote `repeats: []`
  and a stability line with nothing behind it. `repeatOutcomesOf` now applies the
  same win test per repeat, and the engine passes four entries. This cannot
  improve an outcome — a win requires all four.
- **The medians were not committed.** The verdict-mode summary carried identities
  and the verdict, not the medians the rule used, so the committed run was not
  re-derivable without `bench/arms/`, which is gitignored. `summaries` is now
  written in both modes and into `arms-verdict.json`.
- **`effect/main.ts` gained the KaTeX sheet before the run** (review finding,
  round 8), so the measured ported page is the fidelity-complete one. No fixture
  carries math, so the sheet's parse cost is the only effect, and it cleared the
  first-block guard.
