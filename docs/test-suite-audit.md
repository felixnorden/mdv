# Test suite audit

The audit applies the `vitest` skill's symptom router to the suite that
`bun run check` runs. Nothing was failing when it started, so the audit checked
the three Vitest 5 defaults and the areas that can hide a bad test: async
assertions, mocks, timers, snapshots, order, coverage, and run cost.

Audited at Effect 4.1.5 and Vitest 5.1.2: 87 files and 823 tests across core,
preview, and editor.

## Findings

| Area             | Check                                                                            | Evidence                                                                 | Result                                                              |
| ---------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Async assertions | Every `resolves`, `rejects`, `toMatchFileSnapshot`, and `expect.poll` is awaited | Static scan of 87 test files and every `toMatchFileSnapshot` assertion   | Clean                                                               |
| Assertions       | Every test can fail                                                              | Static scan for a test body without `expect`, `assert`, or a snapshot    | Clean; one helper call was a false positive                         |
| Skipped tests    | No `.only`, `.skip`, or `.todo` hides work                                       | Static scan                                                              | Clean                                                               |
| Mocks            | `clearMocks` is on by default, and `vi.mock` is hoisted                          | No `vi.mock`, `vi.fn`, or spy in the suite                               | Not applicable                                                      |
| Timers           | A fake clock must be advanced and restored                                       | No fake timers; `Effect.sleep` runs on the `TestClock` layer             | Not applicable                                                      |
| Snapshots        | An obsolete entry fails under `update: none`                                     | `CI=1 bun run test`                                                      | No obsolete or mismatched snapshots                                 |
| Async leaks      | A finished test must not leave a pending promise                                 | `bunx vitest run --detectAsyncLeaks` in preview                          | 7 unread `fetch` bodies fixed; 2 module-load `redis` entries remain |
| Order            | Files and tests share no state                                                   | `--sequence.shuffle --sequence.seed=424242 --repeats=2` in every package | Passed twice, before and after the pool change                      |
| Run cost         | Measure before changing a knob                                                   | `vitest doctor` in every package                                         | `pool: "threads"` measured -36 % core, -63 % preview, -17 % editor  |
| Coverage         | Include the files the report must cover                                          | No coverage config; a local run parsed `.html` snapshots as code         | Fixed with an opt-in `bun run coverage`                             |

## Changes

- Raise the Effect catalog to 4.1.5 and `@effect/tsgo` to 0.73.4. The toolchain
  bump requires oxlint 1.94.0 and oxlint-tsgolint 7.0.2008, and renames the
  deprecated `preferSchemaOverJson` diagnostic to `globalJsonInEffect`.
- Set `pool: "threads"` in each package's Vitest config. Isolation stays on.
  Shared module state was the risk that would forbid it; a shuffled, repeated
  run found none.
- Add `bun run coverage`. Coverage is opt-in and has no thresholds. The report
  includes `src`, excludes tests and snapshot files, and leaves out entrypoints
  that only the Playwright and editor evidence suites reach.
- Add seven property tests on the pure core functions listed below. Each test
  was checked against a planted bug: the property failed and printed a replay
  token and a shrunk input.
- Drain every response body in `packages/app/src/server.test.ts`. Seven tests
  asserted a status without reading the body, so `fetch` kept the request
  pending. The leak check now reports no test-scoped promises; the optional
  `redis` peer of `@effect/platform-node` adds two module-load
  `bound-anonymous-fn` entries that are not tied to a test.
- Add focused tests for `sources/file-source.ts`, the `ReadError` and preview
  branches of `render-command.ts`, the projection guards in
  `config/render-options.ts`, and every `additiveViolations` failure message.

Coverage after the change:

| Package | Statements | Branches | Functions | Lines   |
| ------- | ---------- | -------- | --------- | ------- |
| core    | 94.50 %    | 87.35 %  | 92.30 %   | 96.21 % |
| preview | 82.86 %    | 76.48 %  | 80.57 %   | 85.69 % |
| editor  | 94.54 %    | 89.13 %  | 100 %     | 94.87 % |

The property tests raised `render/options.ts` and `session/cursor.ts` to 100 %
on statements and branches, and `session/block-diff.ts` from 94.44 % to 97.22 %
statements. The focused tests raised `protocol-baseline.ts` to 100 % on all four
metrics, `config/render-options.ts` to 96.29 % statements and 95.65 % branches,
`sources/file-source.ts` from 27.77 % to 94.44 % statements, and
`render-command.ts` to 100 % statements and 87.50 % branches. The remaining
branch gaps are `editor-frame.ts` (75 %), `session/block-diff.ts` (78.57 %),
`diagram/classify.ts` (78.94 %), `config/declaration.ts` (79.16 %), and
`render/blocks.ts` (81.31 %).

## Property tests

`@effect/vitest` provides `it.prop` with Effect's own `Arbitrary` runner, so no
fast-check dependency is needed. A Schema is accepted directly and derived into
an Arbitrary.

- `session/block-diff.test.ts` — every previous id is either assigned once or
  removed, never both; an unchanged hash list keeps its ids in order.
- `session/cursor.test.ts` — resolution returns the first containing span or
  nothing, and carries the line, fraction, and sequence unchanged.
- `render/options.test.ts` — changing any of the nine hashed members changes the
  salt, and `xhtmlOut` never changes it.
- `render/image-size.test.ts` — every generated `=W`, `=WxH`, and `=xH` spec
  normalizes to a positive side or null.

## Remaining gaps

- Preview coverage is lowest in `client/scroll.ts` (21.12 %),
  `client/diagram/region.tsx` (34.09 %), `client/diagram/loader.ts` (54.83 %),
  `client/sidebar.tsx` (56.81 %), and `preview-session.ts` (71.42 %). The React
  hooks need a DOM environment, which the node pool does not provide; the
  Playwright suite covers the real page instead.
- `sources/file-source.ts` keeps an uncovered branch in the watch stream and the
  permission-to-`WatchError` mapping. The reject path needs a permission setup
  that is reliable across CI users.
- `render-command.ts` leaves the non-`Error` cause fallback in
  `readFileFromDisk` uncovered; it is defensive.
- Editor coverage excludes `render-codecs.ts` and the two check scripts. The
  generated codec is verified by `check-codec.ts` in `check:types`, not by a
  unit test.
- The Playwright a11y and browser bench suites stay outside `bun run check`, as
  the README states. They are not part of this audit.

## Reproduce

```sh
bun run check
bun run coverage
CI=1 bun run test
(cd packages/app && bunx vitest run --detectAsyncLeaks)
for p in core app editor; do (cd packages/$p && bunx vitest doctor); done
for p in core app editor; do
  (cd packages/$p && bunx vitest run --sequence.shuffle --sequence.seed=424242 --repeats=2)
done
```
