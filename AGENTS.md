# AGENTS.md

Read the package's `AGENTS.md` before changing it, and
`node_modules/effect/AGENTS.md` before writing Effect code. Read the root
`README.md` when you need install steps, build commands, or the development notes.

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

The effect-ui calibration harness has its own commands. It measures a bench arm against a pinned
fixture and writes a committed record; it is not part of `bun run check` and adds no CI job.

```sh
bun run check:mapping        # the committed scope register parses and every row resolves
bun run measure:arms         # builds the client, then measures the schedule for one fixture
bun run verdict:arms         # writes bench/arms-summary.json (verdict mode adds arms-verdict.json)
bun run calibration:report   # writes docs/effect-ui/calibration.md; non-zero while the cap is unsigned
```

Raw runs live under `packages/app/bench/arms/` and are gitignored. Committed records live under
`docs/effect-ui/`. `measure:arms` and `verdict:arms` take `--fixtures=`, `--iterations=` and
`--no-build`; the full schedule is 258 windows per fixture and takes minutes, so do not run it in an
inner loop.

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
`packages/app/src/client/system/`. `bun run check:design` proves the scales,
motion, and focus rules from source.
