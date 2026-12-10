---
date: 2026-12-08T02:20:00.000Z
slug: effect-ui
kind: bench-note
session: qrspi-effect-ui
status: record
row: render-1mb × gesture-latency
scope: core + chrome
---

# Exploratory note: the chrome row did not win

This note sits beside the register row `render-1mb × gesture-latency = core + chrome`. It is
exploratory: the row keeps its judged status, the rule is unchanged, and nothing here changes an
outcome. It exists because the row failed the win test and the record must say what was measured
instead of leaving a bare number.

The run is the deciding run at `cf660b0`: 256 windows for this fixture, 4 repeats, N = 20 unthrottled
and N = 10 at 4× CPU, both arms at their own addresses, each arm replayed from its own capture.

## The numbers

| condition   | React median | React MAD | effect median | effect MAD | win test (≤ 0.8 × React) |
| ----------- | ------------ | --------- | ------------- | ---------- | ------------------------ |
| unthrottled | 24.5 ms      | 0.6 ms    | 22.6 ms       | 0.9 ms     | 19.6 ms — not reached    |
| 4× CPU      | 71.6 ms      | 4.6 ms    | 66.3 ms       | 6.6 ms     | 57.3 ms — not reached    |

The ported arm is 8 % faster at the toggle and fails the 20 % bar on both conditions. The delta
(1.9 ms) is above twice React's MAD (1.2 ms), so the row is not a tie either; it is a small, stable
win in the wrong size.

The gesture is the inspector toggle on the 1 MB generated document. The harness records one aggregate
per window, not one number per message, so the per-message inventory is what the capture holds:

| arm    | wire   | messages | bytes     |
| ------ | ------ | -------- | --------- |
| React  | `/ws`  | 3 frames | 3,821,975 |
| effect | `/rpc` | 2 chunks | 3,822,390 |

The port's document arrives as one chunk carrying `ready`, `session` and `snapshot` (3,769,181 B),
then the patch chunk (53,209 B). The React page sends the same three messages as separate frames. The
RPC connection adds two client frames the toggle never waits on (`Request` when the document stream
opens, `Ack` per chunk) and one `Ping` every 5 s.

## The closure numbers

`bench/entry-closures.json` records React at 114.5 KB and the ported entry at 106.7 KB. The P2 audit
re-derived the fixed 25.0 KB headroom as 8.0 KB for the atoms and regions and 17.0 KB for the
transport. The deciding run's `check:bundle` reads React 115.7 KB of 116.5 KB and the ported entry
129.5 KB of 131.7 KB: the atoms, the regions and the RPC transport together cost 22.8 KB of the
25.0 KB total, leaving 2.2 KB. A later chunk split (`08a78a9`) moved the review surface out of the
entry: 126.5 KB, 19.8 KB of the total, 5.2 KB left.

## What this note does not say

It does not demote the row, add a rule, or re-scope any slice. A win test is a ratio, and 0.92 is not
below 0.80; that the toggle is the cheapest of the ported surfaces to make faster is a fact for the
next experiment, not a result of this one.
