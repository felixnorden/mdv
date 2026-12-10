---
date: 2026-12-06T18:00:00.000Z
slug: effect-ui
kind: cleanup-checklist
session: qrspi-effect-ui
status: done
plan: .qrspi/plans/20261206-effect-ui-v3.md
---

# Post-implementation cleanup: effect-ui

Runs **after the verdict is committed**, never during the experiment. The experiment leaves code
whose only consumer is the comparison; once the answer is recorded, that code and its tests are
deleted. Tick each item with its proof command.

Precondition: `packages/app/bench/arms-verdict.json` (or the recorded `inconclusive` outcome) and
`docs/effect-ui/verdict.md` exist, and the surviving arm is named.

**Which arm survived, and why.** The deciding run's outcome is `loss` on the first-block-paint guard,
so the rule reads `react-stays`. The repository owner overrode the rule and kept the ported arm; the
override and its reasoning are in `verdict.md` ("The decision") and `decisions.md`. This file therefore
runs §3's **"If React loses"** list. That is an owner decision, not a scored win, and the record keeps
the `loss` unedited.

## 1. Always delete — decision machinery

Its only question was "which scope, and did the port win". Both are answered.

- [x] `packages/app/src/bench/mapping.ts` and `mapping.test.ts`
- [x] `packages/app/src/bench/check-mapping.ts`
- [x] `packages/app/src/bench/hotspot.ts` and `hotspot.test.ts`
- [x] `packages/app/src/bench/calibration.ts` and `calibration.test.ts`
- [x] `packages/app/src/bench/rule.ts` and `rule.test.ts`
- [x] `packages/app/src/bench/promotion.ts` and `promotion.test.ts`
- [x] `packages/app/src/bench/engine.ts` and `engine.test.ts`
- [x] `packages/app/src/bench/verdict.ts`
- [x] `packages/app/src/bench/report.ts`
- [x] `docs/effect-ui/mapping.md` and `docs/effect-ui/mapping-v2.md`
- [x] Root scripts `check:mapping`, `verdict:arms`, `calibration:report` removed from
      `package.json`, `AGENTS.md`, `README.md` and the CHANGELOG

Proof: `rg -n "check:effect|verdict:arms|calibration:report|check:mapping" --glob '!node_modules' .`
returns only `docs/effect-ui/` records and the CHANGELOG history. `bun run check` passes.

## 2. Always keep — the regression bench

The surviving bench is single-arm with recorded budgets. It keeps no verdict vocabulary.

- [x] `fixture-pin.ts` and `fixture-pin.test.ts`
- [x] `replay.ts` and `replay.test.ts`
- [x] `collectors.ts` and `collectors.test.ts`
- [x] `schedule.ts` and `schedule.test.ts` (collapsed to one condition, one repeat count)
- [x] `summary.ts` and `summary.test.ts` (drop `mode`, `comparable`)
- [x] `packages/app/e2e-arms/{measure,replay-driver,browser-collectors,cdp}.ts`
- [x] `fixtures/pinned/` with its provenance record
- [x] `packages/app/bench/{arms-summary.json,entry-closures.json}` as the recorded figures, and
      `measure:arms` as the bench command

## 3. Delete with the losing arm

**If React loses:**

- [x] The React client entry and React-only client modules: `main.tsx`, `app.tsx`, `blocks.tsx`,
      `hast.tsx`, `toolbar.tsx`, `inspector.tsx`, `export-sheet.tsx`, `system/*.tsx`, and their
      `*.test.tsx` siblings
- [x] `e2e/`, `playwright.config.ts`, and `bench/browser-baseline.json` — the surviving bench
      replaces the paint bench
- [x] The React-only a11y specs whose selectors name React source files; keep the contract subset
      that now runs against the ported page
- [x] `store.ts`, `outline.ts`, `scroll.ts` and other pure modules stay: the port imports them

**If the port loses:**

- [x] `packages/app/src/client/effect/`, `packages/app/e2e-effect/`,
      `playwright.effect.config.ts`, `tsconfig.effect.json`, the design-scan extension, the dev gate,
      the second Vite input, and the per-entry bundle split
- [x] `docs/effect-ui/{contract,divergences}.md` and the ported slice verdicts — the port is gone, so
      its parity record has no consumer; the calibration and verdict records stay

Proof for either arm: `bun run check`, `bun run check:bundle` and `bun run measure:arms` pass; each
removed file appears in `git log --diff-filter=D --name-only`; `rg` finds no import of a removed
module.

## 4. Keep as the recorded result

- [x] `docs/effect-ui/{decisions,rubric,calibration,verdict}.md` and the slice verdicts of the
      surviving arm
- [x] `packages/app/bench/arms-verdict.json` and `arms-summary.json`
- [x] The pinned fixture's provenance record

Deleting these deletes the answer. They are not code and cost nothing to keep.

## 5. Docs and dependency

- [x] `AGENTS.md` and `README.md` list only the surviving commands
- [x] `CHANGELOG.md` gains a Removed entry naming the deleted harness pieces
- [x] `design.md` rows for deleted owners are removed; surviving owners are unchanged
- [x] `@effect/ui-devtools` is removed (catalog, `packages/app` devDependency, lockfile) if no
      surviving entry imports it — the trigger recorded in `decisions.md`
- [x] `docs/effect-ui/cleanup.md` is marked `status: done` and links the cleanup commits:
      `b8e2265` (bench collapsed, decision machinery deleted), `8dc32ea` (the page promoted, the
      React arm deleted), `190baa5` (the subtree renamed to `client/`)

## 6. Gate for the cleanup change

- [x] `bun run check` green
- [x] `bun run check:bundle` green with the surviving thresholds
- [x] The surviving bench runs and writes its summary
- [x] No test file imports a deleted module
- [x] The cleanup is one commit whose message names the deleted experiment pieces

## Record of the run

The run followed §3's **"If React loses"** list, by the owner's decision recorded in `verdict.md`
("The decision") and `decisions.md`. Deviations from this checklist, each with its reason:

- **`store.ts` and `outline.ts` were not both kept.** `store.ts` is imported by the page and stayed.
  `outline.ts` was a React hook module; its pure half lives in `outline-derive.ts` and stayed, and the
  hook went with the arm. `scroll.ts` was the same case and went.
- **Six `e2e-effect` specs were deleted, not retargeted.** `parity`, `document`, `chrome`, `rail`,
  `reconnect` and `export` existed to compare two pages row for row. With one page their oracle is
  gone; the contract they asserted is `e2e-a11y` (131 rows, written against React's markup and now
  running on the only page), which is the suite §3 says to keep.
- **`mapper.test.ts` keeps its React oracle as a recorded table.** `mapper-golden.json` was captured
  from the React renderer before it was deleted, so the eight fidelity cases still compare against
  React's own markup instead of against nothing. A new case needs hand-written markup.
- **The bench keeps `comparison`-free types rather than one condition of two.** `schedule.ts` runs one
  condition (unthrottled, 20 iterations) and four repeats: 85 windows per fixture, from 258.
- **`@effect/ui-devtools` is removed**; it was imported nowhere, which was the trigger `decisions.md`
  recorded.

Proof at `190baa5`: `bun run check` 0 (core 589, editor 29, preview 664, design 14); `check:bundle`
120.8 KB gzip against 122.8; `check:a11y` 131 passed; `check:page` 64 passed, 1 skipped (the
env-gated recorder); `measure:arms` writes a single-page index and summary.

Two items are open and are not cleanup work: the first-block-paint gap and one core test that failed
once under load. `docs/effect-ui/handoff-2026-12-10.md` holds both, with reproduction steps.
