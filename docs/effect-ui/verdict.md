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

## Correction (2026-12-08, harness-fix commit `1a438ce`)

**This section replaces the outcome above.** The run at `e4ef36d` passed
`server.url` to every measured window, so the windows labelled `flex` loaded the
React page. Those parity figures compare React to React. The tables above keep
their `flex` column name because they are that run's own record.

The harness fix makes each window open the page its arm names. `armAddress` maps
the label to the address, and the replay driver refuses a window whose page is
the wrong one or whose gate is shut. The corrected run therefore measures the
ported page, and its rows name the arm `effect`.

### The corrected run

| fact              | value                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------- |
| code measured     | `1a438ce` — per-arm addresses, one page per arm                                                                 |
| machine           | darwin 27.2.0, Apple M1 Max                                                                                     |
| schedule          | 4 fixtures × 4 repeats, N = 20 unthrottled and N = 10 at 4× CPU, both arms                                      |
| windows           | 1,032 (8 captures, 64 warmups, 960 measured: 640 unthrottled, 320 at 4× CPU)                                    |
| fixtures and pins | `render-1mb` `1071a6a5…`, `render-100kb` `3db00c92…`, `kitchen-sink` `bee8c5bf…`, `pinned-document` `1f1b43bc…` |
| judged paths      | 9 of the register's 9 rows                                                                                      |
| outcome           | `loss`                                                                                                          |

### Outcome

**`loss`**, on the first-block-paint guard. `render-100kb` unthrottled paints at
99.4 ms against a limit of 91.0 ms (React 82.7 × 1.10), and the guard stops at
its first breach. The ported page paints its first block later than React on
every fixture, not on one:

| path                                | React median        | effect median       | ratio       |
| ----------------------------------- | ------------------- | ------------------- | ----------- |
| `render-1mb × first-block-paint`    | 343.0 / 351.4       | 439.5 / 453.5       | 1.28 / 1.29 |
| `render-1mb × patch-latency`        | 44.1 / 100.8        | 49.1 / 117.0        | 1.11 / 1.16 |
| `render-1mb × scroll-p95`           | 16.8 / 16.8         | 16.8 / 16.8         | 1.00 / 1.00 |
| `render-100kb × first-block-paint`  | 82.7 / 85.5         | 99.4 / 103.6        | 1.20 / 1.21 |
| `render-100kb × patch-latency`      | 31.4 / 42.7         | 29.4 / 45.1         | 0.94 / 1.06 |
| `pinned-document × gesture-latency` | 32.0 / 45.5         | 31.5 / 48.8         | 0.98 / 1.07 |
| `pinned-document × heap`            | 164,084 / 164,098 B | 235,916 / 235,916 B | 1.44 / 1.44 |
| `kitchen-sink × gesture-latency`    | 31.8 / 44.6         | 32.1 / 48.2         | 1.01 / 1.08 |
| `kitchen-sink × scroll-p95`         | 16.8 / 16.8         | 16.8 / 16.8         | 1.00 / 1.00 |

Medians are unthrottled / 4× CPU, milliseconds unless marked. Three rows the old
run recorded not-comparable now compete (`pinned-document × gesture-latency` and
the two `kitchen-sink` rows); `pinned-document × first-block-paint` and
`kitchen-sink × first-block-paint` stay unjudged by the register.

The heap row carries the largest change. The old section read 155,068 B on both
arms and explained the parity as the shared decoded document. That reading came
from a React window. The corrected run reads 164,084 B against 235,916 B, so the
ported page retains about 72 KB more. This correction does not explain the gap;
the atom and region slices that follow measure it.

### Guards and bundle

| gate                     | limit                   | measured                          | result |
| ------------------------ | ----------------------- | --------------------------------- | ------ |
| first-block paint (10 %) | React × 1.10            | `render-100kb` 99.4 vs 91.0       | breach |
| click response (10 %)    | React × 1.10            | worst judged gesture 48.8 vs 50.0 | clear  |
| bundle (15 %)            | 114.5 × 1.15 = 131.7 KB | effect 106.7 KB                   | clear  |
| React entry (2 KB)       | 114.5 + 2 = 116.5 KB    | 115.7 KB                          | clear  |

### Repeats and promotion

`["inconclusive", "inconclusive", "inconclusive", "inconclusive"]` — the
heap hotspot's shortfall holds in every repeat, and the guard's loss is not a
stability result.

The rule leaves React standing, as it does for every outcome that is not a win.
The plan after this record keeps working on the atom graph and the region split:
a `loss` writes the verdict, and only `check:bundle` stops a slice.

## The deciding run (2026-12-08, `cf660b0`) — atoms, regions, and the RPC transport

The pre-registered rule ran a second time, after Slices 3 to 6 landed: the atom-backed ingest edge,
the seven regions, the typed `PageRpc` group and its WebSocket, the client transport and the
supervisor. One run, all four fixtures, both arms, not re-rolled.

### The run

| fact              | value                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------- |
| code measured     | `cf660b0` — both pages built and replayed by the same `measure:arms` invocation                                 |
| machine           | darwin 27.2.0, Apple M1 Max                                                                                     |
| schedule          | 4 fixtures × 4 repeats, N = 20 unthrottled and N = 10 at 4× CPU, both arms                                      |
| windows           | 1,024 (4 × 256 per fixture; 2,880 measured samples, no unmeasurable window)                                     |
| addresses         | each arm at its own page: `/` for React, `/effect/index.html` for the port                                      |
| capture           | per arm and per wire: React 3 frames, effect 2 RPC chunks, replayed byte for byte                               |
| fixtures and pins | `render-1mb` `1071a6a5…`, `render-100kb` `3db00c92…`, `kitchen-sink` `bee8c5bf…`, `pinned-document` `1f1b43bc…` |
| judged paths      | 10 of the register's 12 rows; 2 are not comparable                                                              |
| outcome           | `loss`                                                                                                          |

### Outcome

**`loss`**, on the first-block-paint guard:

```
guard:firstBlockPaint: unthrottled 460.2 exceeds 376.3
```

React's pooled median for `render-1mb × first-block-paint` is 342.1 ms, so the 10 % limit is 376.3 ms.
The ported arm lands at 460.2 ms. The same gap holds on every fixture:

| path                                | React median        | effect median | ratio       |
| ----------------------------------- | ------------------- | ------------- | ----------- |
| `render-1mb × first-block-paint`    | 342.1 / 344.5       | 460.2 / 463.6 | 1.35 / 1.35 |
| `render-1mb × patch-latency`        | 46.1 / 98.0         | 42.3 / 83.7   | 0.92 / 0.85 |
| `render-1mb × scroll-p95`           | 33.3 / 33.3         | 33.3 / 33.3   | 1.00 / 1.00 |
| `render-1mb × gesture-latency`      | 24.5 / 71.6         | 22.6 / 66.3   | 0.92 / 0.93 |
| `render-100kb × first-block-paint`  | 80.5 / 80.5         | 109.1 / 108.6 | 1.36 / 1.35 |
| `render-100kb × patch-latency`      | 30.6 / 37.9         | 29.4 / 33.5   | 0.96 / 0.88 |
| `pinned-document × gesture-latency` | 31.7 / 38.7         | 31.9 / 42.2   | 1.01 / 1.09 |
| `kitchen-sink × gesture-latency`    | 31.7 / 38.8         | 32.5 / 41.8   | 1.03 / 1.08 |
| `kitchen-sink × scroll-p95`         | 16.8 / 16.8         | 16.8 / 16.8   | 1.00 / 1.00 |
| `pinned-document × heap`            | 164,084 / 164,084 B | see below     | n/a         |

Medians are unthrottled / 4× CPU, milliseconds unless marked. Two register rows were never in the
contest: `pinned-document × first-block-paint` and `kitchen-sink × first-block-paint`, which the
register leaves unlisted, are recorded `not-comparable`.

The ported page keeps React's patch latency and improves it, matches scroll p95 to the tenth of a
millisecond, and is 8 % faster at the chrome toggle. It paints its first block 35 % later on all four
fixtures. That is the one sentence this run adds: the atom edge and the regions reach parity on every
steady-state path and lose the one path that measures the first render.

The gap is not the wire. Slice 1's corrected run, which still spoke the callback socket, already read
1.28 on `render-1mb`: the atoms and the RPC transport moved it from 1.28 to 1.35, and the 0.07 is the
extra decode and ingest the atom graph does before its first paint. The remaining constant is per
block — 673 blocks cost 28 ms more, 6,733 cost 118 ms more — so it is inside the ported block list, not
in frame handling. This record does not fix it; it names it as the next experiment.

### The heap row is not a reading

The rule picked `pinned-document × heap` as the hotspot because its room is positive, and the ported
arm's median is **−356,740 B** with MAD 0, all 80 samples identical. A negative retained-heap delta
means the two post-GC snapshots are not comparable, so the hotspot choice and the
`["win","win","win","win"]` repeats line carry no evidence. The outcome is unaffected: the guard stops
the rule first, and a `win` needs the guard too.

The cause is measured, not guessed. The ported page holds the text of one inbound WebSocket frame
until the next frame arrives. For `pinned-document` the document is one 359,262-byte text chunk, which
in V8 is a 718,536-byte two-byte string; a forced collection at first block keeps it alive, and the
5 s `Ping`/`Pong` round trip releases it — with the `Pong` suppressed, it stays alive indefinitely.
The harness snapshots before that round trip (at first block) and after it (past the failed export
gesture's 5 s wait), so the delta is the buffer, not retention. React's last inbound frame on the same
fixture is 955 bytes, which is why its row is small and stable.

This is a measurement defect in the heap collector, not a page leak. Making a negative delta an
unmeasurable window is the follow-up; it needs its own run, and the arms stay regardless.

### Guards and bundle

| gate                     | limit                   | measured                          | result |
| ------------------------ | ----------------------- | --------------------------------- | ------ |
| first-block paint (10 %) | React × 1.10            | `render-1mb` 460.2 vs 376.3       | breach |
| click response (10 %)    | React × 1.10            | worst judged gesture 66.3 vs 78.8 | clear  |
| bundle (15 %)            | 114.5 × 1.15 = 131.7 KB | effect 129.5 KB                   | clear  |
| React entry (2 KB)       | 114.5 + 2 = 116.5 KB    | 115.7 KB                          | clear  |

The chrome row keeps its judged status and carries an exploratory note beside it:
`docs/effect-ui/bench-note-2026-12-08-chrome-row.md`.

Amendment (2026-12-08, `08a78a9` and the build change after it): the entry no longer carries the
review surface, and the ported build declares its closure pure. The specimen page was statically
imported by the page under measurement, so 870 lines of design-system surface sat in its first-block
closure; a dynamic import moved it to its own chunk (126.5 KB). Then the ported build asked the
bundler for the tree-shaking its closure already satisfies — `moduleSideEffects: false` and
`propertyReadSideEffects: false` — which holds a further 5.6 KB. The entry reads **120.9 KB**, the
split records **14.2 KB of the 25.0 KB total used and 10.8 KB left**, and
`bench/entry-closures.json` was re-recorded with `check:bundle --record` so the budget audit names the
build it measures. React's build keeps every default, so its bytes cannot move with either change;
both browser suites re-ran on the new build (83 and 131 rows). Nothing else about the run changes: the
outcome, the guards and every median above are the ones measured at `cf660b0`.

### Repeats and promotion

`["win", "win", "win", "win"]` — read with the caveat above: the deciding pair is the heap row, and
that row is not a reading. The rule leaves React standing:

> the runtime verdict is loss, so React stands and nothing re-runs

`promotionInputs` records `{ runtime: "loss", bundle: "ok" }`. No arm is deleted and no slice is
re-scoped: Slices 3 to 7 are landed, both arms remain, and the React wire, client, bytes and golden
frames are unchanged.

### Rubric, per slice

No independent reviewer scored Slices 3 to 6, so their rows are `n/e` rather than invented. Slice 7
scores nothing. The table below extends the earlier record with that fact and with the escape-hatch
count, which is 29 in `infrastructure.ts` and is asserted by `infrastructure.test.ts`.

| slice | 1 purity | 2 commands | 3 streams | 4 mutation | 5 containment | 6 decomposition | escape hatches | verdict |
| ----- | -------- | ---------- | --------- | ---------- | ------------- | --------------- | -------------- | ------- |
| 9     | 1 (hard) | 1 (hard)   | 0         | 1          | 2             | 2               | 4              | pass    |
| 10    | 2 (hard) | 2 (hard)   | 0         | 2          | 2             | 2               | 6              | pass    |
| 11    | 2 (hard) | 2 (hard)   | 1         | 1          | 2             | 2               | 4              | pass    |
| 12    | 2 (hard) | n/e        | n/e       | 1          | n/e           | 2               | 3              | pass    |
| 13    | 2 (hard) | 2 (hard)   | 1         | 1          | 2             | 2               | 3              | pass    |
| 14    | 2 (hard) | 2 (hard)   | 1         | 1          | 2             | 2               | 3              | pass    |
| 3–6   | n/e      | n/e        | n/e       | n/e        | n/e           | n/e             | 29 (total)     | n/e     |

No hard zero was recorded, and no score moves. The idiom answer stays the one above: the code is
idiomatic where it was reviewed, and this slice adds no new judgement.

### What this run changed, and three defects it exposed

The run is record-only by the plan, and it still moved code, because measuring it exposed three
defects. Each one is a fix with a test, not a re-scope:

- **Shiki's `pre` was not JSON.** Its `data` member is `undefined`, and the RPC serializer encodes and
  validates each envelope as JSON, so every code block failed encoding. The boundary carried a per-frame
  `JSON.parse(JSON.stringify(...))` to hide it, which serialised the whole document twice per frame.
  `highlight.ts` now drops the member, `page-rpc-route.ts` has no round trip, and
  `highlight.test.ts` asserts the subtree round-trips through JSON.
- **`verdict:arms` judged more than one run.** It scanned every directory under `bench/arms/`, so a
  leftover calibration run from `5606464` entered the pool and the guard read 452.8 ms instead of the
  current run's 460.2 ms. `readRunSet` now reads `bench/arms/index.json`, which `measure:arms` writes,
  and refuses an index left by the other mode. The two committed artefacts were regenerated from the
  one run set, and this record supersedes the first pass at `5d75987`.
- **The heap delta can be negative.** Described above; not fixed here.

## The decision (2026-12-09): the port ships

**The rule said `react-stays`, and the owner overrode it.** The outcome above is `loss` on a guard,
and the plan's rule reads that as "the ported arm is not promoted". The repository owner chose the
ported arm anyway, after reading the run. This section records the override so the file does not
pretend the rule was met.

**What the override rests on.** Steady state is at parity or better on every judged path: patch
latency 0.92 and 0.85 on `render-1mb`, scroll p95 1.00 on both fixtures that show it, chrome toggle
0.92 and 0.93. The ported entry is 120.9 KB gzip against a 131.7 KB ceiling, so the headroom that
Slice 6 spent is still 10.8 KB. And the gap that decides the outcome is one path, first block paint,
whose cause is already localised: it is per block inside the ported block list (673 blocks +28 ms,
6,733 +118 ms), not the transport, so it has an address for the next experiment.

**What is accepted.** First block paint stays 35 % later on all four fixtures: 460.2 ms against
376.3 on `render-1mb`, 109.1 against 80.5 on `render-100kb`, 115.4 against 83.8 on `pinned-document`,
78.1 against 57.0 on `kitchen-sink`. The heap row stays unmeasurable rather than evidence. Neither
row is waived in this record: a reader who trusts the guard reads `loss`, which is what the numbers
say.

**The two open items.** The first-block gap above and the flaky core test named during the
cleanup are written up in `docs/effect-ui/handoff-2026-12-10.md`, with the measurement steps and
the evidence each one needs.

**What follows from it.** The React arm is the one deleted. `cleanup.md` runs §3's "if React loses"
list, not its "if the port loses" list, and the same file records that this is an owner decision and
not a scored win. The decision machinery goes (its question is answered), the single-arm regression
bench stays with recorded budgets, and the next experiment is the first-block path above.

### Encoding: what was rejected, with a number

`RpcSerialization.layerSchemaBinary` was swapped in on both sides and measured: the ported entry went
from 129.5 KB to **152.1 KB** gzip, over the 131.7 KB ceiling by 20.4 KB and past the 25.0 KB total.
It saves about a fifth of the wire bytes on a small snapshot (233 → 185 B), but the frames here are
mostly `hast`, which takes `SchemaBinary`'s schema fallback, and 22.6 KB of client code is not payable.
A string-codec boundary was rejected too: it moves the JSON into the envelope's unknown holes, so the
wire is escaped twice. The JSON wire stays, and so does the reason it is right for this experiment:
today's page speaks JSON, and an arm comparison may change one variable.
