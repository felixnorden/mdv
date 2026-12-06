---
date: 2026-12-06T18:30:00.000Z
slug: effect-ui
kind: slice-verdict
session: qrspi-effect-ui
slice: 9
status: pass
---

# Slice 9 verdict — the ported entry, its dev gate, and the per-entry budget

Committed verbatim from the reviewer. Round 1 returned `rework`; the two
blockers it named are fixed and round 2 returned `pass`.

## Round 2 review — slice 9 (ported entry behind a closed dev gate)

### Blocker verification

**A — machine-absolute module ids: fixed.**
`normaliseModule` (`packages/app/src/bundle-report.ts`) rewrites `…/node_modules/…` → `node_modules/…`, `…/packages/app/…` → `packages/app/…`, `…/packages/…` → `packages/…`, and leaves `\0rolldown/runtime.js` alone; `readBundle` applies it to every entry's module list (`modules: …flatMap(…).map(normaliseModule)`). `scripts/check-bundle.ts` records `entry.modules`, i.e. the normalised ids, and the committed `packages/app/bench/entry-closures.json` shows only `node_modules/…` and `packages/…` ids. `bundle-report.test.ts` → `describe("normaliseModule")` pins the three cases (repo path, `.bun` double-`node_modules`, rolldown `\0` id). The test's `.bun` case exercises the exact layout that produced the round-1 failure.

**B — stub-only mount assertion: fixed.**
`gate.test.ts` → _"mounts an empty region with its condition"_ now passes `mount: mountEmptyRegion` (the real function) into `bootPorted` and asserts the created element's `tagName === "main"`, `dataset` equal to `{ effectRoot: "" }`, and `appended` equal to `created`. `mountEmptyRegion` (`gate.ts`) goes through `container.ownerDocument.createElement`/`container.append`, so a stub-only implementation (e.g. one using the global `document`) would throw under the fake DOM rather than pass. The first test still uses a recording stub, which is correct for asserting _no_ mount.

Both claims hold against the packet.

### Dimensions

| #   | Dimension                                  | Score | Evidence                                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------ | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Model and update purity — **hard**         | 1     | `gate.ts` → `portedArmRequested` is a pure predicate over `location.search`, and `bootPorted` maps deps → result; but there is no model/update pair yet, so purity is carried by a predicate, not a transition.                                                            |
| 2   | Commands for effects — **hard**            | 1     | `gate.ts` → `PortedBootDeps.mount`/`.notice` are injected and invoked inline from the gate branch (`main.ts` wires them); effects are dependency-injected, not declared commands.                                                                                          |
| 3   | Streams for server push                    | 0     | Absent in this slice: nothing in `gate.ts`, `main.ts` or the new splits touches a socket or stream (advisory; slice claims nothing about it).                                                                                                                              |
| 4   | No imperative mutation of rendered content | 1     | Four hatches, all confined to bootstrap/infrastructure files (`gate.ts`, `main.ts`, `scroll-anchor.ts`), one of which writes text (`main.ts` → `showNotice`); none is in an infrastructure list yet (see hatch list).                                                      |
| 5   | Unstable-API containment                   | 2     | No file in the diff imports `effect/ui*`: `gate.ts` imports nothing, `main.ts` imports only `./gate.ts`, `scroll-anchor.ts` imports stable `effect` (`Schema`); no pragma is owed and none is missing.                                                                     |
| 6   | Readable decomposition                     | 2     | `gate.ts` owns the gate (predicate + region + boot), `main.ts` is boot-only, and each split owns one derivation (`banner-tone.ts`, `hast-tree.ts`, `outline-derive.ts`, `scroll-anchor.ts`) with `store.ts`/`chrome.tsx`/`hast.tsx`/`outline.ts`/`scroll.ts` re-exporting. |

**Hard dimensions are 1 and 2. Neither is zero — no hard-zero gate failure.**

### Escape hatches: 4

1. `gate.ts` → `mountEmptyRegion`: `createElement("main")`, `dataset["effectRoot"] = ""`, `append` (mount-seam creation).
2. `main.ts`: `document.getElementById("effect-root")`, `document.getElementById("effect-notice")` (entry bootstrap lookups).
3. `main.ts` → `showNotice`: `notice.textContent = text`, `notice.hidden = false` — the only hatch _writing_ content, and outside the decisions-list set (focus/scroll/inert/theme links/clipboard); it is the fail-closed notice the plan requires.
4. `scroll-anchor.ts` → `offsetsOf`: `querySelectorAll("[data-block-id]")` + `getBoundingClientRect()` (scroll measurement; relocated from `scroll.ts`, behaviour unchanged).

(Test-only fake DOM in `gate.test.ts` is a fixture, not counted. Trend across slices can't be judged from this packet.)

### Blocking defects

None. Both round-1 blockers are genuinely closed, and the fixes do not move impurity or introduce a new blocker: `Buffer` correctly migrated from `scripts/check-bundle.ts` into `bundle-report.ts` (`closureKb`), `process.exit(1)` correctly became `process.exitCode = 1` so the `finally` cleanup runs, and the per-entry split of `readBundle` is behaviour-preserving for the React entry (`initial` is still the union of entry closures, and the index-entry gzip figure is the same DFS order as before).

### Nits

- `bundle-report.ts`: the old `/** The entry and every chunk it imports statically, transitively. */` comment now dangles above `normaliseModule`, and `readBundle` lost its own doc.
- `bundle-report.ts` → `closureMatches`: doc says "True when a module matching `pattern` is in any entry's closure" but it returns `"entry: module"` strings.
- `bundle-report.ts` → `modulesOf`: exported, used nowhere in the slice.
- `RecordedEntry.recordedKb` on the flex arm is written by `--record` (0.67) but never read — `perEntryVerdict` uses `react.recordedKb × growthFactor` for flex, so the flex record's own figure is misleading dead data; consequence is a flex limit of 131.7 KB against 0.67 KB, i.e. the ported budget currently guards almost nothing (plan-specified arithmetic, so not a defect).
- `perEntryVerdict`: an entry-missing failure overwrites an earlier budget-failure `reason` (`reason = …` unguarded); `ok` is still false, so cosmetic.
- `gate.test.ts`: the plan's "the mounted view produces zero block children" is asserted only vacuously — the fake element has no `children`, so zero children is trivially true; consider giving the fake element a `children: []` and asserting it.
- `check-bundle.ts` with `--record` still writes `bench/entry-closures.json` when a _different_ check failed (`React is reachable from the ported entry`, `offenders`), so a failing run can leave a rewritten record behind.
- `entryKeyOf` strips exactly one trailing `-<hash>.js`; an unhashed or hyphenated entry name would key wrongly (fine today, brittle later).
- Packet shows only the first 60 lines of the regenerated `bench/entry-closures.json`, so the presence of the split modules (`hast-tree.ts`, `banner-tone.ts`, …) in the recorded closure can't be confirmed here; it is a verification gap rather than a hole, because a stale record fails closed via `closureChanged`.
- `bundle-report.test.ts` import members are ordered `… perEntryVerdict, REACT_MODULE, INITIAL_JS_KB …`, breaking the case-insensitive alphabetisation the rest of the file uses — worth confirming `oxfmt --check`/oxlint accept it.

**What would raise the lowest scores:** move the mount and notice onto a declared command/Effect issued from the gate (dimension 2), and make the gate decision the seed of a real model→model transition with a host-free test (dimension 1).

verdict: pass

---

## Nits fixed after this verdict

- The dangling `readBundle` doc above `normaliseModule`, and `closureMatches`' doc, are corrected.
- `perEntryVerdict` no longer overwrites the first failure reason.
- The fake element now carries `children: []`, and the test asserts it is empty.
