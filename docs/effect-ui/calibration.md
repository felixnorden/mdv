---
date: 2026-12-06T17:32:48.784Z
slug: effect-ui
kind: calibration-report
session: qrspi-effect-ui
status: unsigned
---

# Calibration: effect-ui

**Decision of record**: `return-to-design` — cap-unsigned: the engineer has not signed the effort cap

**Cap**: _unsigned_ · **Signed by**: _unsigned_ · **Agreed divergence exceptions**: _not agreed_

## Room

- Room: `true`
- Hotspot: `pinned-document × heap`
- Register row resolves to: `no-port` (row-no-port)
- Target the ported arm must beat: 124054.4 bytes on heap (20% under the React median)

| fixture family  | metric family     | median   | MAD  |
| --------------- | ----------------- | -------- | ---- |
| render-1mb      | first-block-paint | 354.2    | 10.4 |
| render-1mb      | patch-latency     | 45.7     | 4.5  |
| render-1mb      | scroll-p95        | 16.8     | 0.0  |
| render-1mb      | first-block-paint | 1078.3   | 18.3 |
| render-1mb      | patch-latency     | 111.8    | 8.9  |
| render-1mb      | scroll-p95        | 16.8     | 0.0  |
| kitchen-sink    | first-block-paint | 61.5     | 1.5  |
| kitchen-sink    | gesture-latency   | 34.2     | 3.3  |
| kitchen-sink    | scroll-p95        | 16.8     | 0.0  |
| kitchen-sink    | first-block-paint | 119.3    | 5.4  |
| kitchen-sink    | gesture-latency   | 40.2     | 2.1  |
| kitchen-sink    | scroll-p95        | 16.8     | 0.0  |
| render-100kb    | first-block-paint | 82.4     | 1.9  |
| render-100kb    | patch-latency     | 35.4     | 1.8  |
| render-100kb    | first-block-paint | 194.7    | 5.9  |
| render-100kb    | patch-latency     | 47.7     | 4.3  |
| pinned-document | first-block-paint | 81.9     | 1.1  |
| pinned-document | gesture-latency   | 31.4     | 1.5  |
| pinned-document | heap              | 155068.0 | 4.0  |
| pinned-document | first-block-paint | 186.3    | 6.1  |
| pinned-document | gesture-latency   | 39.9     | 1.9  |
| pinned-document | heap              | 229688.0 | 56.0 |

Candidates, by room over twice the MAD:

| fixture family  | metric family     | median   | MAD  | room     |
| --------------- | ----------------- | -------- | ---- | -------- |
| render-1mb      | first-block-paint | 354.2    | 10.4 | 333.4    |
| render-1mb      | patch-latency     | 45.7     | 4.5  | 36.8     |
| render-1mb      | scroll-p95        | 16.8     | 0.0  | 16.8     |
| render-1mb      | first-block-paint | 1078.3   | 18.3 | 1041.6   |
| render-1mb      | patch-latency     | 111.8    | 8.9  | 93.9     |
| render-1mb      | scroll-p95        | 16.8     | 0.0  | 16.8     |
| kitchen-sink    | first-block-paint | 61.5     | 1.5  | 58.6     |
| kitchen-sink    | gesture-latency   | 34.2     | 3.3  | 27.7     |
| kitchen-sink    | scroll-p95        | 16.8     | 0.0  | 16.8     |
| kitchen-sink    | first-block-paint | 119.3    | 5.4  | 108.5    |
| kitchen-sink    | gesture-latency   | 40.2     | 2.1  | 36.1     |
| kitchen-sink    | scroll-p95        | 16.8     | 0.0  | 16.8     |
| render-100kb    | first-block-paint | 82.4     | 1.9  | 78.6     |
| render-100kb    | patch-latency     | 35.4     | 1.8  | 31.9     |
| render-100kb    | first-block-paint | 194.7    | 5.9  | 183.0    |
| render-100kb    | patch-latency     | 47.7     | 4.3  | 39.1     |
| pinned-document | first-block-paint | 81.9     | 1.1  | 79.6     |
| pinned-document | gesture-latency   | 31.4     | 1.5  | 28.4     |
| pinned-document | heap              | 155068.0 | 4.0  | 155060.0 |
| pinned-document | first-block-paint | 186.3    | 6.1  | 174.1    |
| pinned-document | gesture-latency   | 39.9     | 1.9  | 36.1     |
| pinned-document | heap              | 229688.0 | 56.0 | 229576.0 |

Rejected: none

## Stop rules

| rule                                         | outcome |
| -------------------------------------------- | ------- |
| second adapter module for an owned concern   | clear   |
| divergence exceptions above the agreed count | clear   |
| React already inside the target              | clear   |

## Effort estimate

| slice | behaviour                                                            | hours      | buffer |
| ----- | -------------------------------------------------------------------- | ---------- | ------ |
| 9     | ported entry, closed dev gate, scoped type project, per-entry budget | _est_      | _est_  |
| 10    | mount and Model bridge, first frame, attribute-class scan extension  | _est_      | _est_  |
| 11    | reducer parity                                                       | _est_      | _est_  |
| 12    | control vocabulary, gap controls, imperative-DOM role, divergences   | _est_      | _est_  |
| 13    | block list with mapper fidelity                                      | _est_      | _est_  |
| 14    | one-block patch and comparable reading                               | _est_      | _est_  |
| 15    | chrome                                                               | _est_      | _est_  |
| 16    | outline rail                                                         | _est_      | _est_  |
| 17    | export sheet                                                         | _est_      | _est_  |
| 18    | check:effect and the axe smoke                                       | _est_      | _est_  |
| 19    | docs                                                                 | _est_      | _est_  |
|       | **total**                                                            | _unsigned_ |        |

The estimate is written by the engineer at the checkpoint; the plan fixes none of these numbers.

## Records

- Machine summary: `packages/app/bench/arms-summary.json`
- Register: `docs/effect-ui/mapping.md`
- The decision above is computed by `calibration.ts` from the numbers in this file.
