# AGENTS.md

Read the package's `AGENTS.md` before changing it, and
`node_modules/effect/AGENTS.md` followed by `docs/effect-conventions.md` before
writing Effect code. Read the root `README.md` when you need install steps, build
commands, or the development notes. A package `README.md` describes that
package's structure and commands.

## Commands

The gate is `bun run check`. Every other script is in `package.json`; read the
README that owns the script you need.

- `bun run measure:arms` measures the page against a pinned fixture and writes a
  committed record. It is not part of the gate and adds no CI job.
- Do not add npm, pnpm, or a second lockfile.

## Invariants

- Bun installs and runs the app. Node runs Vitest and the `effect-tsgo` patch
  during install.
- Shared versions live in the root `catalog`; packages use `"catalog:"`. Keep
  Effect and its toolchain in step when you bump.
- Keep apps as thin edges. Domain logic and config reads belong in core/adjacent packages.
- Every package defines `check:types`. The root scripts aggregate: each scans or
  runs every package, and `test` skips a package with no test script.
- Run the tsgo patch at the root only; all packages share one TypeScript binary.
- `Effect.provide` belongs at the app entrypoint, and only there.
- `.agents/skills` is gitignored. Run `bun run skills:check`; sync only when it
  fails.

## Interface

The interface follows `design.md`. Read it before changing chrome, a control, or
the reading surface. Colours and sizes come from the tokens in `daisyui.css` and
`styles.css`; a component holds no colour literal. Do not add a control recipe
outside the app's `client/controls.ts`, `client/view/`, or `client/regions/`.
`bun run check:design` proves the scales, motion, and focus rules from source.

## Docs

- Run `bun run fmt` after a doc edit. `bun run check` fails on any formatting
  diff, because `oxfmt --check .` is part of the gate.
- Let `oxfmt` decide the layout. It pads every table row to the widest cell, so
  one long cell widens the whole table: keep a cell short. `oxfmt` has no width
  option for a cell, so `bun run check:pointers` enforces a 900-character bound
  and prints the widest line it found.
- Put evidence, boundaries, and history in a list, not a table. A table stays a
  short reference. `docs/requirements.md` section 1.1 is the worked example: one
  group per requirement section, each heading linked to that section in part 4,
  and one evidence bullet per requirement.
- Write each fact once. The requirement statement lives in section 4; section 1.1
  links to it instead of copying it, so the two cannot drift.
