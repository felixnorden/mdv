---
date: 2026-12-07T00:10:00.000Z
slug: effect-ui
kind: slice-verdict
session: qrspi-effect-ui
branch: feat/effect-ui
status: committed
design: .qrspi/designs/20261206-effect-ui-v3.md
record: docs/effect-ui/decisions.md
slice: 18
plan: .qrspi/plans/20261206-effect-ui-v3.md
---

# Slice 18 — `check:effect` and the axe smoke run

`bun run check:effect` runs the ported arm's own suites: a build of both pages,
then one Playwright run over `e2e-effect/` with the smoke case among them. It
stays outside `bun run check`, and no CI job runs it. The slice adds
specifications and two script lines; it adds no behaviour and renames nothing on
today's page.

## What landed

- `packages/app/package.json` `check:effect` = `bun run build:client && playwright test -c playwright.effect.config.ts`.
- Root `package.json` `check:effect` = `bun run --filter '@mdv/preview' check:effect`.
- `e2e-effect/smoke.spec.ts` — one axe run against the ported page, closed and
  with the sheet open, over the registered tag set. It asserts that the scan
  reached the page and found no violation of a registered rule. It makes no
  parity claim.
- `e2e-a11y/axe-tags.ts` — `AXE_TAGS`, the registered set, now read by
  `e2e-a11y/a11y.spec.ts` and the smoke run, so the two cannot drift.
- `src/client/effect/check-effect.test.ts` — four cases that read the two
  `package.json` files, `playwright.effect.config.ts` and `.github/workflows/ci.yml`.
- `docs/effect-ui/axe-smoke.json` — the smoke run's report, committed.

## Dimension scores

| #   | Dimension                                  | Score | Hard | Evidence                                                                                                                                                            |
| --- | ------------------------------------------ | ----- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Model and update purity                    | **2** | yes  | Untouched: no ported Model or transition changed. The slice's own code reads files and runs axe; neither is a state transition.                                     |
| 2   | Commands for effects                       | **2** | yes  | Untouched.                                                                                                                                                          |
| 3   | Streams for server push                    | **2** |      | Untouched.                                                                                                                                                          |
| 4   | No imperative mutation of rendered content | **1** |      | Untouched, so the count stays 23, all in `infrastructure.ts`. The smoke run reads the page and writes nothing to it.                                                |
| 5   | Unstable-API containment                   | **2** |      | `check-effect.test.ts` and `smoke.spec.ts` import no `effect/ui*`; the gate adds no new reader of the unstable surface.                                             |
| 6   | Readable decomposition                     | **2** |      | One gate case file, one smoke spec, one shared tag list, two script lines. The smoke's `settle` helper names the one browser fact the scan depends on and says why. |

Escape-hatch count: **23**, unchanged. No hard zero.

**verdict: pass** — the slice's diff adds specifications and two script lines.
`check:effect` exits 0 with 22 specs.

## Corrections to the plan

- **The script builds both pages, not one.** The plan's snippet is
  `vite build && playwright test …`. A bare `vite build` is the React pass only,
  and the React build must run first: the effect build writes into the same
  `dist/client` with `emptyOutDir: false`, and the ported suite also opens
  today's page for comparison. `check:a11y`'s line is the precedent, so
  `check:effect` is `bun run build:client && …`, which is both passes.
- **There is no `scripts/check-effect.ts`.** The plan listed one; the `check:a11y`
  precedent has no such file, and the plan's own snippet is the two script lines.
  A script whose body is one command adds a file to read, not a fact to know.
  The gate's shape is asserted in `check-effect.test.ts` instead.
- **The scan reads the settled page.** Measured mid-fade, axe reports
  `color-contrast` on both arms — the scrim is translucent while it arrives, so
  bisected button and destination colours fall under the ratio against the
  backdrop. Settled, both arms report zero. Scanning the settled page judges the
  page instead of the transition, and the one browser fact is named in `settle`.
- **The report is committed from the same code path.**
  `AXE_SMOKE_RECORD=1 bun run check:effect` writes `docs/effect-ui/axe-smoke.json`;
  otherwise the run attaches it to the test report. The file is the run's own
  output, not a second reader of the page.

## What the smoke run certifies, and what it does not

It reports. AR-1's evidence stays `e2e-a11y/a11y.spec.ts` on today's page, and
the record says so in its header. The two assertions are about the instrument:
47 rules passed on the closed page and 33 with the sheet open, so a scan that
matched nothing cannot pass as a clean page. Zero violations were found on the
registered set. That is a guard against a regression, not a claim of parity or of
accessibility — neither arm has been certified, and node-level review remains out
of scope.

## Conditions carried

- `bun run check:effect` exits 0 (22 specs), `bun run check` is unchanged and
  green, `.github/workflows/ci.yml` mentions no `check:effect`.

## Addendum — the examples, both arms, one run

`e2e-effect/fixtures.spec.ts` reads every example document under `fixtures/` and
compares the two pages' fingerprints: block ids in order, the reading text, the
element counts, the affordance controls, the rail's labels and each diagram
region's stamp. One preview server per file, both pages, one pass.

Measured: **56 files**, 48 identical, 7 with a diagram region whose stamp is
identical and whose body is the ruled-out `diagram-region` line, and 1 declared
difference (`render-fidelity/diagrams-translations.md`), where today's page
replaces the renderer's "the translator cannot express" with its own "This
diagram family is not available in this page" once its draw attempt fails. The
case asserts both sentences, so the scope line is rechecked rather than assumed.

> **Superseded by slice 19.** The ported page draws every covered region and
> writes the same file now, so a fresh run reads 8 files with a diagram region
> and no declared difference (`docs/effect-ui/rollout.md`, "The deletion gate,
> green"). The paragraph above is the record of the run that made the case for
> building the two features instead of excusing them.

Two things the run taught, which the first draft got wrong:

- **Today's preview page draws diagrams.** `data-mdv-diagram-state="drawn"` with
  a `pele` SVG is present on the preview page for every valid diagram, so a
  region's body cannot be compared as text: the port has the hidden source and
  today's page has the source plus a drawing. The comparison takes the region's
  stamp (`family:syntax:coverage:reservation`) and replaces the body with a
  marker, so a region's presence and kind are still compared.
- **The measurement has to read a settled page.** A diagram draws after two
  frames and a lazy import, and an image fallback fires after its error, so the
  fingerprint is read until two readings agree. Measured mid-flight, the same run
  reported three differences that were not differences.

`FIXTURES_RECORD=1 bun run check:effect` writes
`docs/effect-ui/fixtures-report.json`, the per-file table this record quotes.
`fixtures/generated/` is left out: those three documents are the bench's inputs,
generated by script and pinned by the bench's own fixture check.

The run takes about a minute, which is why it lives in `check:effect` and not in
`bun run check`.

## Addendum 2 — the ported page has its own preview command

`bun run preview:effect <file>` is `bun src/main.ts preview --arm effect`: the
same server, the same build check, the same browser opening, with the address
pointing at the ported entry behind its gate.

```
http://127.0.0.1:65186/effect/index.html?arm=effect
```

- `preview` and `dev` take `--arm react|effect`; the default is `react`, so no
  existing invocation changes, and `render` refuses the flag rather than
  ignoring it.
- The address and the gate read one module, `src/page-arms.ts`. `page-arms.test.ts`
  asserts that the URL `--arm effect` opens satisfies `portedArmRequested`, and
  that today's URL does not — a CLI that opened a near-miss query would show
  today's page to someone who asked for the port.
- `--arm` with anything else is a usage error that names `react or effect`.

The document is still the file argument, and the page reads no session on this
server (`currentSession: null`), so the session chrome is absent on both arms —
the same limit the browser suites work around with `startEditorPage`. The README
and AGENTS command lists name this command in slice 19, which owns them.
