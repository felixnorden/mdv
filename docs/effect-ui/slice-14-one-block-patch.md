---
date: 2026-12-07T00:45:00.000Z
slug: effect-ui
kind: slice-verdict
session: qrspi-effect-ui
slice: 14
status: pass
---

# Slice 14 verdict — a one-block patch re-renders one block, and the post-load reading is comparable

Committed from the reviewer's seventh round, after six rework rounds. The
reviewer's text is quoted; the notes under "Changes after this verdict" are the
orchestrator's.

## Round 7 review

### What was checked against the files

| Claim                                                                                                  | Verified                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bundleFigures` maps `index`→`reactKb`, `effect`→`flexKb`, rejects missing/null/zero/string/non-finite | `bundle-figures.ts`: `sizeOf` rejects non-number, non-finite, `<= 0`; `bundleFigures` returns `undefined` if either side fails                                |
| the record really has that shape                                                                       | `entry-closures.json`: `index.arm:"react", recordedKb:114.5`, `effect.arm:"flex", recordedKb:70.085`; `scripts/check-bundle.ts` writes exactly those two keys |
| `verdict.ts` reads through the reader                                                                  | imports `bundleFigures`, wraps `JSON.parse` in try/catch, `exit 2` only when the reader returns `undefined`                                                   |
| artifacts removed, summary restored                                                                    | `bench/arms-summary.json` is calibration-mode (9 families); `bench/arms-verdict.json` does not exist                                                          |
| mark count read before the edit                                                                        | `marksBefore` is a separate `page.evaluate` before both the observer install and `appendFileSync`                                                             |

### Round-6 blocker: closed

The failure mode was a _shape_ assumption in `verdict.ts` (`recorded.reactKb` at
the top level, which the record has never had). That assumption now lives in one
place, `bundleFigures`, and the record that broke it is the one the test loads.
`bundle={reactKb:114.5, flexKb:70.085}` gives `70.085 ≤ 114.5 × 1.15 = 131.675`
→ `bundle: "ok"`, which is what the smoke reports.

**Is the reader's test the one that would have caught it?** Yes, for the bug that
happened: it reads the committed artefact, and `expect(figures).toBeDefined()`
fails on any reintroduced top-level read. It also pins the mapping direction via
`toEqual({reactKb: 115.6, flexKb: 70})`, so a swapped `index`/`effect` is caught
too. Residual: `existsSync` → `readFileSync` → `JSON.parse` → `exit 2` still live
in `verdict.ts` and no test touches them; that path fails closed, never silently
"ok".

### The mark bracket: tied to the edit

- `effect/socket.ts` marks `preview:fold` after `root.send(...)` returns.
- `client/socket.ts` marks `preview:patch` after `onMessage` returns.
- So for one message `foldAt ≤ patchAt`, and `patches[previous]` is this edit's
  own mark. A stray message between the count and the edit gives a loud failure,
  never a silent pass.

The `paintAt > patchAt` check is redundant (a mark's `startTime` can never exceed
`performance.now()` in the same tick), so it must not be cited as paint evidence.

### Evidence items

`idsOf` throwing on a missing id is true of the code but the branch is
unreachable through an attribute selector; the real detection is the count and
slice equality. Nits: the smoke line must read **114.5** (the recorded baseline),
not 115.6; two `BundleFigures` types existed; `verdict.ts` parses the record in
calibration mode too; and the bundle input is the recorded constant, not today's
measured build.

### Dimension scores

| #   | Dimension                                  | Score | Hard | Evidence                                                                                                                                                                           |
| --- | ------------------------------------------ | ----- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Model and update purity                    | **2** | yes  | `effect/update.ts` folds through the imported `applyServerMessage` and returns the same Model when nothing changed; handlers only `$.set`; `block-identity.ts` is a pure decision. |
| 2   | Commands for effects                       | **2** | yes  | The edge only hands messages to `root.send`; this slice adds no outbound work.                                                                                                     |
| 3   | Streams for server push                    | **1** |      | The connection is the shared callback client; retries stay timers. Recorded in round 5.                                                                                            |
| 4   | No imperative mutation of rendered content | **1** |      | Three escape hatches, all `gate-chrome`; the notice writes a node no view renders.                                                                                                 |
| 5   | Unstable-API containment                   | **2** |      | Pragma and reason on every `effect/ui*` import.                                                                                                                                    |
| 6   | Readable decomposition                     | **2** |      | One fold, one mapper, one block view, one list, one socket edge.                                                                                                                   |

Escape-hatch count: **3**, all in `infrastructure.ts`. No hard zero.

**verdict: pass**

Conditions on the pass, all carried:

- this verdict committed with the corrected smoke line (**114.5**),
- the `paintAt` tautology removed, not merely recorded (round 8),
- the `idsOf` throw replaced by an assertion that can fire,
- `verdict.ts`'s I/O path named as the last untested piece.

## Changes after this verdict

- The `paintAt > patchAt` assertion is removed outright (round 8): no comparison
  between a mark and `performance.now()` in the same tick can fail. The
  text-presence resolution is the paint evidence, and `patchAt >= foldAt`
  orders the marks for this message.
- `idsOf` now reads the surface's children rather than an attribute selector, so
  a wrapper without its id fails instead of being skipped.
- `engine.ts` imports `BundleFigures` from `bundle-figures.ts`; one type.
- The smoke line in this document reads 114.5 (recorded baseline), 70.1 (ported
  entry) against a 131.7 limit.

## Deviations from the plan

- **The socket edge, the keyed lazy list and the mark landed in slice 13.** This
  slice delivers the identity rule, the counting evidence, the mark test and the
  comparability bridge. `decisions.md` round 6 records the move.
- **The plan's arms gate is amended, not ticked.** The judged set is the six
  `core + block-list` rows of register revision 2; the three rows naming chrome,
  the rail and the sheet are skipped. The full schedule is the closing verdict
  run and is the one gate item this session does not execute. A two-iteration
  smoke proved both directions (`judged 6`, `skipped 3`, `bundle: ok` from the
  recorded 114.5) and its artifacts were removed.
- **`verdict:arms` now refuses to run without bundle figures.** A verdict with
  no measured bundle would report a promotion input nobody took.
