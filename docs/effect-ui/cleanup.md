---
date: 2026-12-06T18:00:00.000Z
slug: effect-ui
kind: cleanup-checklist
session: qrspi-effect-ui
status: in-progress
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

- [ ] `packages/app/src/bench/mapping.ts` and `mapping.test.ts`
- [ ] `packages/app/src/bench/check-mapping.ts`
- [ ] `packages/app/src/bench/hotspot.ts` and `hotspot.test.ts`
- [ ] `packages/app/src/bench/calibration.ts` and `calibration.test.ts`
- [ ] `packages/app/src/bench/rule.ts` and `rule.test.ts`
- [ ] `packages/app/src/bench/promotion.ts` and `promotion.test.ts`
- [ ] `packages/app/src/bench/engine.ts` and `engine.test.ts`
- [ ] `packages/app/src/bench/verdict.ts`
- [ ] `packages/app/src/bench/report.ts`
- [ ] `docs/effect-ui/mapping.md` and `docs/effect-ui/mapping-v2.md`
- [ ] Root scripts `check:mapping`, `verdict:arms`, `calibration:report` removed from
      `package.json`, `AGENTS.md`, `README.md` and the CHANGELOG

Proof: `rg -n "check:effect|verdict:arms|calibration:report|check:mapping" --glob '!node_modules' .`
returns only `docs/effect-ui/` records and the CHANGELOG history. `bun run check` passes.

## 2. Always keep — the regression bench

The surviving bench is single-arm with recorded budgets. It keeps no verdict vocabulary.

- [ ] `fixture-pin.ts` and `fixture-pin.test.ts`
- [ ] `replay.ts` and `replay.test.ts`
- [ ] `collectors.ts` and `collectors.test.ts`
- [ ] `schedule.ts` and `schedule.test.ts` (collapsed to one condition, one repeat count)
- [ ] `summary.ts` and `summary.test.ts` (drop `mode`, `comparable`)
- [ ] `packages/app/e2e-arms/{measure,replay-driver,browser-collectors,cdp}.ts`
- [ ] `fixtures/pinned/` with its provenance record
- [ ] `packages/app/bench/{arms-summary.json,entry-closures.json}` as the recorded figures, and
      `measure:arms` as the bench command

## 3. Delete with the losing arm

**If React loses:**

- [ ] The React client entry and React-only client modules: `main.tsx`, `app.tsx`, `blocks.tsx`,
      `hast.tsx`, `toolbar.tsx`, `inspector.tsx`, `export-sheet.tsx`, `system/*.tsx`, and their
      `*.test.tsx` siblings
- [ ] `e2e/`, `playwright.config.ts`, and `bench/browser-baseline.json` — the surviving bench
      replaces the paint bench
- [ ] The React-only a11y specs whose selectors name React source files; keep the contract subset
      that now runs against the ported page
- [ ] `store.ts`, `outline.ts`, `scroll.ts` and other pure modules stay: the port imports them

**If the port loses:**

- [ ] `packages/app/src/client/effect/`, `packages/app/e2e-effect/`,
      `playwright.effect.config.ts`, `tsconfig.effect.json`, the design-scan extension, the dev gate,
      the second Vite input, and the per-entry bundle split
- [ ] `docs/effect-ui/{contract,divergences}.md` and the ported slice verdicts — the port is gone, so
      its parity record has no consumer; the calibration and verdict records stay

Proof for either arm: `bun run check`, `bun run check:bundle` and `bun run measure:arms` pass; each
removed file appears in `git log --diff-filter=D --name-only`; `rg` finds no import of a removed
module.

## 4. Keep as the recorded result

- [ ] `docs/effect-ui/{decisions,rubric,calibration,verdict}.md` and the slice verdicts of the
      surviving arm
- [ ] `packages/app/bench/arms-verdict.json` and `arms-summary.json`
- [ ] The pinned fixture's provenance record

Deleting these deletes the answer. They are not code and cost nothing to keep.

## 5. Docs and dependency

- [ ] `AGENTS.md` and `README.md` list only the surviving commands
- [ ] `CHANGELOG.md` gains a Removed entry naming the deleted harness pieces
- [ ] `design.md` rows for deleted owners are removed; surviving owners are unchanged
- [ ] `@effect/ui-devtools` is removed (catalog, `packages/app` devDependency, lockfile) if no
      surviving entry imports it — the trigger recorded in `decisions.md`
- [ ] `docs/effect-ui/cleanup.md` is marked `status: done` and links the cleanup commit

## 6. Gate for the cleanup change

- [ ] `bun run check` green
- [ ] `bun run check:bundle` green with the surviving thresholds
- [ ] The surviving bench runs and writes its summary
- [ ] No test file imports a deleted module
- [ ] The cleanup is one commit whose message names the deleted experiment pieces
