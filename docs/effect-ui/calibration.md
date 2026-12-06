---
date: 2026-12-06T17:38:56.764Z
slug: effect-ui
kind: calibration-report
session: qrspi-effect-ui
status: signed
---

# Calibration: effect-ui

**Decision of record**: `port` — port block-list

**Cap**: 128 h · **Signed by**: Felix Nordén · **Agreed divergence exceptions**: 2

## Room

- Room: `true`
- Hotspot: `pinned-document × heap`
- Register row resolves to: `core + block-list`
- Target the ported arm must beat: 124054.4 bytes on heap (20% under the React median)

| fixture family  | metric family     | median   | MAD  |
| --------------- | ----------------- | -------- | ---- |
| render-1mb      | first-block-paint | 354.2    | 10.4 |
| render-1mb      | patch-latency     | 45.7     | 4.5  |
| render-1mb      | scroll-p95        | 16.8     | 0.0  |
| kitchen-sink    | gesture-latency   | 34.2     | 3.3  |
| kitchen-sink    | scroll-p95        | 16.8     | 0.0  |
| render-100kb    | first-block-paint | 82.4     | 1.9  |
| render-100kb    | patch-latency     | 35.4     | 1.8  |
| pinned-document | gesture-latency   | 31.4     | 1.5  |
| pinned-document | heap              | 155068.0 | 4.0  |

Candidates, by room over twice the MAD:

| fixture family  | metric family     | median   | MAD  | room     |
| --------------- | ----------------- | -------- | ---- | -------- |
| render-1mb      | first-block-paint | 354.2    | 10.4 | 333.4    |
| render-1mb      | patch-latency     | 45.7     | 4.5  | 36.8     |
| render-1mb      | scroll-p95        | 16.8     | 0.0  | 16.8     |
| kitchen-sink    | gesture-latency   | 34.2     | 3.3  | 27.7     |
| kitchen-sink    | scroll-p95        | 16.8     | 0.0  | 16.8     |
| render-100kb    | first-block-paint | 82.4     | 1.9  | 78.6     |
| render-100kb    | patch-latency     | 35.4     | 1.8  | 31.9     |
| pinned-document | gesture-latency   | 31.4     | 1.5  | 28.4     |
| pinned-document | heap              | 155068.0 | 4.0  | 155060.0 |

Rejected: none

## Revisions recorded before the decision

Two changes to the pre-registered setup were made after calibration and before this decision, each
recorded with its reason:

- **Rule revision 1 — hotspot candidates.** A hotspot is now chosen only among families whose
  register row can port; a no-port row never competes. Reason: room is `median − 2 × MAD`, computed
  across families measured in milliseconds and in bytes, so a byte metric could win on magnitude
  alone. The registered constants and the rubric are unchanged.
- **Register revision 2** (docs/effect-ui/mapping-v2.md). First-block paint and heap were mapped to
  no-port on the premise that their cost is upstream. The replay harness removes the server from the
  measured path, so both are client-side and are re-mapped to the block list. Revision 1 stays
  committed as the pre-run version.

Residual risk: with the heap row ported, a byte metric can still out-rank a millisecond metric. It
does not change the scope here, because both the largest byte room and the largest millisecond room
resolve to `core + block-list`.

## Stop rules

| rule                                         | outcome |
| -------------------------------------------- | ------- |
| second adapter module for an owned concern   | clear   |
| divergence exceptions above the agreed count | clear   |
| React already inside the target              | clear   |

## Effort estimate

| slice | behaviour                                                            | hours | buffer |
| ----- | -------------------------------------------------------------------- | ----- | ------ |
| 9     | ported entry, closed dev gate, scoped type project, per-entry budget | _est_ | _est_  |
| 10    | mount and Model bridge, first frame, attribute-class scan extension  | _est_ | _est_  |
| 11    | reducer parity                                                       | _est_ | _est_  |
| 12    | control vocabulary, gap controls, imperative-DOM role, divergences   | _est_ | _est_  |
| 13    | block list with mapper fidelity                                      | _est_ | _est_  |
| 14    | one-block patch and comparable reading                               | _est_ | _est_  |
| 15    | chrome                                                               | _est_ | _est_  |
| 16    | outline rail                                                         | _est_ | _est_  |
| 17    | export sheet                                                         | _est_ | _est_  |
| 18    | check:effect and the axe smoke                                       | _est_ | _est_  |
| 19    | docs                                                                 | _est_ | _est_  |
|       | **total**                                                            | 128   |        |

The estimate is written by the engineer at the checkpoint; the plan fixes none of these numbers.

## Records

- Machine summary: `packages/app/bench/arms-summary.json`
- Register: `docs/effect-ui/mapping.md`
- The decision above is computed by `calibration.ts` from the numbers in this file.
