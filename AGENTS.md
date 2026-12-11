# AGENTS.md

Read the package's `AGENTS.md` before changing it, and
`node_modules/effect/AGENTS.md` followed by `docs/effect-conventions.md` before
writing Effect code. Read the root `README.md` when you need install steps, build
commands, or the development notes.

## Commands

The scripts are in `package.json`. Run them with `bun run <script>`. The gate is:

```sh
bun run check
```

The editor server has its own local build and evidence commands:

```sh
bun run build:server          # writes the gitignored bin/
bun run editor:bench:installed
```

The design system's static rules run alone through:

```sh
bun run check:design
```

The effect-ui regression bench has its own command, `bun run measure:arms`. It measures the page
against a pinned fixture
and writes a committed record; it is not part of `bun run check` and adds no CI job.

Do not add npm, pnpm, or a second lockfile.

## Invariants

- Bun installs and runs the app. Node runs Vitest and the `effect-tsgo` patch
  during install.
- Shared versions live in the root `catalog`; packages use `"catalog:"`. Keep
  Effect and its toolchain in step when you bump.
- Keep apps as thin edges. Domain logic and config reads belong in core/adjacent packages.
- Every package defines `check:types`. The root `lint` and `fmt` commands scan
  every package. `test` runs every package with a `test` script and skips the
  rest; `dev` names the app.
- Run the tsgo patch at the root only; all packages share one TypeScript binary.
- `Effect.provide` belongs at the app entrypoint, and only there.
- `.agents/skills` is gitignored. Run `bun run skills:check`; sync only when it
  fails.

## Interface

The interface follows `design.md`. Read it before changing chrome, a control, or
the reading surface. Colours live in `packages/app/src/client/daisyui.css`; sizes
come from the tokens in `styles.css`. Do not add a control recipe outside
`packages/app/src/client/controls.ts`, `packages/app/src/client/view/`, or
`packages/app/src/client/regions/`. `bun run check:design` proves the scales,
motion, and focus rules from source.

## Docs

- Run `bun run fmt` after a doc edit. `bun run check` fails on any formatting
  diff, because `oxfmt --check .` is part of the gate.
- Let `oxfmt` decide the layout. It pads every table row to the widest cell, so
  one long cell widens the whole table. Keep a table cell short. `oxfmt` has no
  width option for a cell, so `bun run check:pointers` enforces the bound: it
  fails a line in `docs/requirements.md` section 1.1 that passes 900 characters.
  The widest line there is 746 today, and no other tracked table passes 400.
- Put evidence, boundaries, and history in a list, not a table. A table stays a
  short reference. `docs/requirements.md` section 1.1 is the worked example: one
  group per requirement section, each heading linked to that section in part 4,
  and one evidence bullet per requirement.
- Write each fact once. The requirement statement lives in section 4; section 1.1
  links to it instead of copying it, so the two cannot drift.
