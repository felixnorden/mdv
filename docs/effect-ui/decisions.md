---
date: 2026-12-06T13:10:00.000Z
slug: effect-ui
kind: grilling-record
session: qrspi-effect-ui
git_commit: ca20102de02592483fe07565ff5bdeec151e3d44
branch: feat/effect-ui
repository: mdv
status: settled
inputs:
  - .qrspi/research/20261206-effect-ui.md
  - .qrspi/designs/20261206-effect-ui.md
  - .qrspi/outlines/20261206-effect-ui.md
  - .qrspi/plans/20261206-effect-ui.md
---

# Grilling Record: effect-ui

Eight rounds on the pre-grilling QRSPI artifacts. Every decision below is settled and supersedes the corresponding statement in the design, outline or plan. The four input artifacts stay as the pre-grilling baseline; the next phases write new artifacts beside them.

## Contradictions found

1. No winner rule existed. The plan recorded runtime medians and stated they were "never enforced".
2. Idiomatic Effect code, half the goal, had no deliverable. The only mention of the word was a lint pragma.
3. The plan edited the React arm it measures against, and the existing React p95 baselines assume an untouched build.
4. Markup-level DOM parity is unreachable once kit components render the controls.
5. The harness landed after nine slices, and nothing tested the premise that React is slow where the plan claimed.

## Decisions

### Verdict

| Decision         | Choice                                                                                               | Rejected                    |
| ---------------- | ---------------------------------------------------------------------------------------------------- | --------------------------- |
| Decision rule    | Pre-registered in the plan before any run                                                            | Judge after the numbers     |
| Regression guard | No worse than 10% on FCP, LCP, first-block paint, click-response                                     | Statistical test with alpha |
| Win margin       | Median delta exceeds twice the larger arm's median absolute deviation on patch latency or scroll p95 | Any median delta counts     |
| Bundle guard     | Ported entry no more than 15% above the React entry's initial JS                                     | Runtime only                |
| Stability        | The deciding run repeats three times in one sitting; the verdict must hold in all three              | One run decides             |
| Losing arm       | Both arms stay; deleting the loser is a follow-up plan                                               | Delete in this plan         |
| Bundle size      | Counts in the verdict through the guard above                                                        | Not measured                |

### Premise and order

| Decision       | Choice                                                                                                                                                                                              | Rejected                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Calibration    | A zero slice builds the shared harness, measures the React arm alone, records the target, and estimates effort                                                                                      | Port first, measure later    |
| Port condition | The port proceeds only if calibration leaves room inside the rule and the estimate fits the agreed cap                                                                                              | Port regardless              |
| Stop rules     | Three: a second adapter module for the same concern, an exception list over the agreed count, calibration showing React already inside the target                                                   | Run to completion            |
| Effort         | Slice zero returns a written estimate; the engineer signs the cap at the calibration checkpoint from real numbers; the plan is cut to the reading surface before porting if the estimate exceeds it | No estimate, cap guessed now |

### Measurement

| Decision       | Choice                                                                                                                      | Rejected                                    |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Server cost    | Replay decides; the live server is a realism check                                                                          | Live only, replay only                      |
| Replay seam    | Playwright WebSocket routing; no app edits in either arm                                                                    | In-app replay seam                          |
| Frame capture  | Captured per run in a setup pass, replayed to both arms, not committed                                                      | Committed captures, per-iteration recapture |
| First block    | Detected harness-side, no app mark, so the React arm stays byte-identical                                                   | Shared app mark                             |
| Render metric  | First markdown painted is primary; FCP and LCP are context and never decide the verdict                                     | All three decide, drop LCP                  |
| Interactivity  | Three gestures: inspector toggle, TOC jump, export open; the worst decides                                                  | Inspector toggle only                       |
| Memory         | Forced GC before each heap read; deltas from the post-first-block snapshot                                                  | Directional only, drop memory               |
| Fixtures       | Synthetic 1mb and 100kb plus kitchen-sink, plus one real repository document in the render family                           | Synthetic only                              |
| Runs           | One server, one fixture copy and one browser per fixture; alternating arm order; one discarded warmup per arm; N = 20       | Single arm per session                      |
| Review         | Independent reviewer exists check:a11y precedent; the deciding run is repeated, not distributed over days                   | CI-pinned runner, three days                |
| Verdict record | Mechanical rule application over the run JSON; summary and verdict committed under the planning artifacts; raw runs ignored | Human-only verdict, commit all JSON         |

### Interface and parity

| Decision          | Choice                                                                                                                                                                                | Rejected                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Control strategy  | Kit components wherever they cover the control                                                                                                                                        | Exact markup rebuilt by hand      |
| Parity definition | Same roles, accessible names, states, focus order and affordances, plus a committed divergence list; verified in the browser                                                          | Markup-level parity, no parity    |
| Gaps              | Skip link, polite status region, count badge, banner landmark built from view primitives and infrastructure                                                                           | Raw HTML chunks, drop them        |
| Styling           | Kit components receive the existing class recipes; daisyUI and the tokens stay the only stylesheet; design.md gains the rows                                                          | Kit styling owns the look         |
| Imperative DOM    | The infrastructure module owns focus, scroll, inert, theme links and clipboard; each is listed and counted; the rubric hard dimension is "no imperative mutation of rendered content" | No DOM calls at all, allow freely |
| Test vehicle      | effect/ui's own testing modules in the existing node environment, no new dependency                                                                                                   | Add jsdom, Playwright only        |
| Component tests   | Ported unit tests at the pure level and in effect/ui's harness; Playwright owns DOM assertions                                                                                        | Static markup tests               |
| a11y              | Out of scope for parity; one axe smoke run on the ported page as a guard                                                                                                              | Full parity suite                 |
| Shipping          | Ported page is dev-gated and unreachable for readers until the verdict; its bytes are still in production builds                                                                      | Ship both pages immediately       |
| Docs              | CHANGELOG, design.md rows, and the command lists in AGENTS.md and the README                                                                                                          | CHANGELOG and design.md only      |

### Idiom

| Decision      | Choice                                                                                                                                                               | Rejected                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Rubric home   | A committed rubric document beside the plan, each 0-2 anchor described, two dimensions hard                                                                          | Rubric as a plan section         |
| Dimensions    | Model and update purity; Commands for effects; streams for server push; no imperative mutation of rendered content; unstable-API containment; readable decomposition | Proxy counts only                |
| Hard failures | Model and update purity, and Commands for effects; a zero fails the slice gate; the rest is advisory                                                                 | All advisory, single final score |
| Reviewer      | A fresh read-only reviewer per landed slice, scoring from the diff and the plan; verdicts committed                                                                  | Implementer self-score           |

### Gates and dependency

| Decision       | Choice                                                                                                                                                                                              | Rejected                            |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| check:effect   | Its own script, like check:a11y, outside root check; no CI job is added in this work — the ported arm replaces React if it wins, so CI adopts it only after the verdict                             | Add to root check, add a CI job now |
| Design scans   | Extended to read attribute-class spellings in the ported sources in the same slice that lands markup, so the gate is never vacuous                                                                  | Accept the gap                      |
| Bundle budget  | Per entry, enforced; the React figure keeps its value; a changed main-entry closure counts as a failed slice, isolated chunking first, re-record only as a last resort                              | Combined figure                     |
| Devtools       | Dropped from the slice: providing it puts a provider and a MessageLog inside the measured entry; the dependency stays installed with a removal trigger if the port still does not use it at the end | Integrate dev-only                  |
| effect version | Pinned at 4.2.0 for the experiment; upgrades are a separate change that keeps the adapter contract tests green                                                                                      | Allow bumps mid-port                |
| Plan form      | One plan: calibration slices first, then port slices marked contingent, each with its own gate; a failed calibration ends the plan through its own stop rule and the verdict record says why        | Stop the plan at calibration        |

## Consequences for the next phases

- Design: replace markup parity with role-and-affordance parity and a divergence list; make calibration and the conditional port part of the solution shape; state the verdict rule, the idiom rubric and the replay seam as design decisions.
- Structure: add the calibration and harness components, the two measurement modes, the rubric review step, and the divergence-list artifact; re-derive sequencing with slice zero first.
- Plan: re-derive the slices from the new outline; the slice count and order change. No slice may reintroduce the five contradictions above.

---

# Round 2

Second grilling, on the v2 artifacts. These decisions supersede any earlier row they touch.

## Conflicts found inside v2

1. LCP appears as a 10% guard input and as context-only, one line after the other.
2. The frame capture pass has no line excluding it from the measured window.
3. Repeat ordering is React-first in two of three repeats.
4. The rubric declares the reviewer read-only; the plan has that reviewer committing verdicts.
5. The real-document fixture is the living interface document, not a pinned copy.
6. The dev gate is proved twice, at unit level and in the browser; kept deliberately, because on an empty subtree a working gate and a missing gate look the same.

## Decisions

### Port scope follows evidence

| Decision            | Choice                                                                                                                              | Rejected                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Scope selection     | Calibration names the hotspot; a mapping table committed before calibration selects the ported scope                                | Fixed full surface                      |
| Mapping commitment  | The table is written and committed before any calibration run, so scope cannot be chosen after the numbers                          | Decide at the checkpoint                |
| No-port row         | A hotspot the client port cannot move ends the plan, and the report says where the cost lives                                       | Port the nearest path                   |
| Hotspot selector    | The verdict engine computes it from calibration numbers; the table selects the scope                                                | Human judgement at the checkpoint       |
| Always ported       | Ported page, mount and Model bridge, scoped type project, per-entry budget, dev gate, parity for ported paths, reducer parity, docs | Whole surface or nothing                |
| Conditional surface | Block list, chrome, outline rail, export sheet, each selected by the hotspot path                                                   | Port everything once calibration passes |
| Verdict scope       | Only metrics whose code path is ported enter the verdict; unported paths are marked not comparable                                  | Judge every metric                      |

### Win rule

| Decision     | Choice                                                                                       | Rejected                                       |
| ------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Conditions   | Unthrottled and 4x CPU throttled, both required                                              | Unthrottled only                               |
| Sample size  | N=20 unthrottled, N=10 throttled                                                             | N=20 everywhere                                |
| Win size     | 20% on the hotspot metric in both conditions, plus the 2x MAD margin                         | Any stable win, 2x MAD alone                   |
| Margins      | 2x MAD in both conditions; the 20% floor carries the smaller throttled sample                | 3x MAD when throttled                          |
| Guard inputs | First-block paint and click-response only; FCP and LCP are printed context and never decide  | LCP decides                                    |
| Bundle guard | 15% on the ported entry, unchanged                                                           | Runtime only                                   |
| Inconclusive | React stays; the result is recorded and no automatic re-run happens                          | Re-run with a larger N, reopen the measurement |
| Idiom veto   | A hard-dimension zero, or a hard-zero trend, blocks promotion even after a large runtime win | Runtime always decides                         |

### Run method

| Decision       | Choice                                                                                                                                          | Rejected                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Isolation      | A fresh browser context and page per measured iteration; the warmup in its own context; capture in its own context, outside any measured window | One context per fixture                        |
| Ordering       | Four repeats ordered R-F, F-R, F-R, R-F, with arm order alternating every iteration                                                             | Three repeats, React-first twice               |
| Reference arm  | The verdict uses fresh same-session runs of both arms; calibration numbers set only the target and the scope                                    | Reuse calibration numbers                      |
| Room           | Detectable and worth winning: React's spread allows a 20% win to be seen, and its slowest family has headroom for the win to matter             | Detectability only, absolute budgets           |
| Target numbers | No absolute budgets; headroom is judged and signed at the checkpoint with the numbers visible                                                   | Budgets committed now, reuse old p95 baselines |
| Pinned fixture | A copy of a real document under `fixtures/pinned/` with origin and digest recorded beside it                                                    | Measure the living document                    |

### Records and aftermath

| Decision            | Choice                                                                                                | Rejected                      |
| ------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------- |
| Verdict authorship  | The read-only reviewer returns text; the orchestrator commits it verbatim                             | Reviewer writes its own files |
| Divergence register | The slice author writes entries, each with a reason and a browser assertion; the reviewer checks them | Reviewer authors them         |
| Round-2 record      | Appended to this file as a new section                                                                | A second decisions file       |
| After the verdict   | The harness becomes a single-arm regression bench with recorded budgets when the losing arm goes      | Retire the harness            |

## Consequences

- Design: the solution shape must make the port evidence-scoped and conditional, with the always-ported core named separately from the hotspot-selected surface; the veto and the two measurement conditions belong in Key Decisions.
- Structure: the mapping table, the verdict engine, the two run conditions and the isolation rules become components with interfaces; sequencing starts from the committed mapping, not from a fixed surface list.
- Plan: the contingent slices are selected by the mapping table; every port slice's verdict judges only its ported path; no slice may reintroduce the six conflicts above.

---

## Dependency trigger

`@effect/ui-devtools@4.2.0` is installed and committed (`package.json` catalog, `packages/app`
`devDependencies`, `bun.lock`). No slice may import it into a measured entry: providing its layer
puts a `MessageLog` and a provider inside the entry that also builds the measured bundle.

**Removal trigger:** if the port is promoted and no ported entry imports the package, remove the
catalog entry, the `packages/app` devDependency and the lockfile record in the same change that
promotes the port. If calibration ends the work, remove it with the harness additions. Recorded here
rather than deferred to Slice 19, because the tree must not carry an undocumented dependency while
the experiment runs.

---

# Round 3 — calibration checkpoint

Decisions taken at the slice 8 checkpoint, after the calibration run.

| Decision              | Choice                                                                  | Reason                                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hotspot candidates    | Only families whose register row can port; a no-port row never competes | Room is `median − 2 × MAD` across milliseconds and bytes, so a byte metric could win on magnitude alone. The rule constants and the rubric are unchanged. |
| Register revision     | Commit `docs/effect-ui/mapping-v2.md`; revision 1 stays                 | Replay removes the server, so first-block paint and heap are client-side, not upstream; both re-map to `core + block-list`.                               |
| No-port rows          | The unlisted default is the only no-port path in revision 2             | Every measured family is client-side under replay. The loader now requires the default and accepts zero explicit no-port rows.                            |
| Effort cap            | 128 hours for slices 9–19, no buffer                                    | The estimate table totals 128 h. A 20% buffer would have been 154 h and was declined.                                                                     |
| Divergence exceptions | 2                                                                       | Each entry needs a reason and a browser assertion.                                                                                                        |
| Residual risk         | A byte metric can still out-rank a millisecond metric                   | It does not change the scope: the largest byte room and the largest millisecond room both resolve to `core + block-list`.                                 |

## Post-verdict cleanup

The experiment leaves code whose only consumer is the comparison. After the verdict:

- **Delete**: the scope register and its loader, the hotspot selector, the calibration decision and
  report, the two-arm rule, the promotion veto, the verdict engine, the verdict command, and their
  tests. The decision machinery has nothing left to decide.
- **Keep**: the single-arm regression bench (collectors, schedule, summary, replay driver, pinned
  fixture) and every recorded result.
- **Delete with the losing arm**: that arm's entry, modules, tests and configs.
- **Proof**: `bun run check` green, `rg` finds no import of a deleted module, and the surviving bench
  runs.

The executable checklist is `docs/effect-ui/cleanup.md`.

---

# Round 4 — slice 10 build and transition

Decisions taken while porting the mount and the Model bridge.

| Decision           | Choice                                                                                  | Reason                                                                                                                                                                                                                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build shape        | Two passes into one output directory, not one build with two inputs                     | One build hoisted the shared modules into a chunk both pages fetch, and the React page's initial bytes rose 115.6 → 121.1 KB with no React change. The comparison needs a byte-identical React arm, so each entry gets its own rollup pass. `build:client` runs both; every build path uses it. |
| Session transition | The session travels in the message (`SessionChanged { session }`), and `drive` sends it | `setProps` re-renders and then the message would re-render again. One message means one render, and the transition is `(Model, message)`, which the purity dimension scores at 2.                                                                                                               |
| Empty region       | `mountEmptyRegion` is deleted when the frame replaces it                                | Slice 9 needed it to prove the gate; slice 10 mounts the frame, so the function had no caller but its test. The browser spec carries the "zero blocks" claim.                                                                                                                                   |

---

# Round 5 — where the update runs, and where the patch mark sits

Slice 11 first shipped a `seam.ts` that turned a stream of decoded messages into
streams of Model states and marked `preview:patch` after the fold. Review refused
it twice: the stream had no consumer, the fold ran twice (seam and component), and
one comment claimed the socket marks before its reducer, which is false.

| Decision        | Choice                                                                      | Reason                                                                                                                                                                                                                                                                                                                                                            |
| --------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One fold site   | The component's `update` folds; `withMessage` is the only fold              | A stream seam and a component transition are two paths to the same Model. Keep the one the page runs.                                                                                                                                                                                                                                                             |
| Patch mark      | Slice 14's socket edge writes it immediately after `root.send(...)` returns | `Renderer` applies an update inside `send` (its docs: an update's events arrive "inside `send`, both before the container shows the new view"), so the fold has run when `send` returns and the paint has not. The React arm marks after `onMessage`, which carries its reducer inside `setState`, so both windows open after the reducer and close at the paint. |
| Slice 11's seam | Deleted, not deferred                                                       | Without a consumer it proved nothing about the anchor, and the socket edge that will exist is one callback, not a stream. The plan named a file for the wrong shape.                                                                                                                                                                                              |

Open for slice 14: prove the placement with a browser assertion that the mark
lands after the fold and before the paint (a `performance.measure` between the
socket's mark and the next frame), and note that React may also run its updater
during the render pass when it does not compute eager state, so the React window's
lower edge is the common case, not a law.

---

# Round 6 — the block list, the socket edge, and what a divergence may cost

Slices 13 and 14 land the document. Review of slice 13 found the register over
its signed budget, a source comment that claimed an entry the register did not
hold, one vacuous fidelity assertion, and two projections of the mapping rules
that had already drifted. The fixes and the records they need are below.

| Decision                  | Choice                                                                                                                                                                                                 | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exception budget          | The signed `2` caps the register itself: `divergences.md` holds two entries, and `infrastructure.test.ts` fails a third                                                                                | The checkpoint signed "Agreed divergence exceptions: 2", and the term already meant register entries (round 2, _Divergence register_). The cap is now asserted, not described, and the two entries are the two priced absences. A third entry is a re-signature, which belongs to the human who signed, not to the author.                                                                                                                                                                                                                     |
| One projection            | `domAttributes` reads `toReactProperties` and renames the result, instead of repeating the branches                                                                                                    | Two ladders drift: the first version wrote record styles as camelCase declarations the browser drops, booleans as `""` for `aria-*`, and numbers under a `string` cast. One ladder makes a fidelity gap a data diff.                                                                                                                                                                                                                                                                                                                           |
| Socket edge lands in 13   | `effect/socket.ts` and the `ConnectionOpened` message arrive with the block list                                                                                                                       | Slice 13's gate needs a snapshot to reach the page. The plan put the edge in slice 14 and the gate in 13, which cannot both hold. The edge reuses `connectClient`, so the `preview:patch` mark is the shared one and is not written twice.                                                                                                                                                                                                                                                                                                     |
| Keyed lazy list in 13     | `.key(block.id)` and `h.lazy` arrive with the list; slice 14 keeps the identity rule and its evidence                                                                                                  | A list that rebuilds every block would make the patch path unrepresentative from its first render. Slice 14 keeps what the plan asked of it: `block-identity.ts`, the counting evidence, the mark test and the comparability bridge.                                                                                                                                                                                                                                                                                                           |
| React closure re-recorded | `entry-closures.json` records `hast-props.ts` (slice 13) and `mention-reason.ts` (the round-3 fix) in the React closure; the recorded size stays 114.5 KB by design and the measured entry is 115.6 KB | `check-bundle.ts` pins the React entry's recorded size (`INITIAL_JS_KB`), so `--record` rewrites the module list only; the gate still measures against 114.5 KB + 2 KB = 116.5 KB, and 0.9 KB of that is left. Shared chunking is the last resort that is unavailable: one build with two inputs hoisted shared modules into a chunk the React page fetched and pushed it 115.6 → 121.1 KB (round 4). The 15 % guard is flex against React, not React's own budget.                                                                            |
| Unpriced debts            | Absences beyond the two signed entries live in `divergence-debts.md`: six debts owned by slice 15, plus one scope line for diagram rendering, each parsed and pinned by `infrastructure.test.ts`       | Keeping them in the register would break its own rule and its signed cap, and hiding them in a comment hides the debt. The test pins six debt rows and one scope row, rejects a prose price in either table, fails a debt id already in the register, and has a negative case per rejection. Owners are slice 15, which `core + block-list` does not fund: if that surface is never selected the six stay unpaid, and the register then under-reports the ported page by seven absences, one of which the scope forbids any slice from paying. |

---

# Round 7 — comparability is the register's decision, and a not-comparable run is a result

Slice 14's first review found that the register's comparability never reached
what the rule judges: `comparisons[].comparable` came from `summarise`'s defaults,
so every measured pair competed, `notComparable` was always empty, and three
unlanded surfaces were reported as competing. The second review found the fix
one caller short, the plan's gate stale, and the not-comparable outcome a crash.

| Decision                   | Choice                                                                                                    | Reason                                                                                                                                                                                                                             |
| -------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landed surfaces            | `LANDED_SURFACES = ["block-list"]` in `comparability.ts`, with the test holding it to the register's rows | The register says what a surface would pay; it cannot say whether the slice landed. One record names the landed set, and `judgePath` compares the register's surface against it.                                                   |
| Comparability is required  | `portable` is a required field of a verdict-mode engine input                                             | Optional meant every caller but `verdict.ts` silently judged every measured pair — the defect this round fixed. A required argument makes the omission a type error, and the tests pass `() => true` where they mean "every pair". |
| A skipped run is recorded  | When no judged path was measured, the engine returns a `not-comparable` verdict instead of throwing       | `verdict.ts` writes a summary, so the run leaves a committed record naming the paths the register skips. Throwing left no artifact and made the `not-comparable` outcome unreachable.                                              |
| The plan's gate text       | Amended: the judged set is the six `core + block-list` rows, and the three unlanded rows are skipped      | The two-path expectation was written before register revision 2 mapped first-block paint and heap onto the block list. The amendment is recorded in the plan and here, not ticked silently.                                        |
| The mark's window          | `patch.spec.ts` reads the last `preview:patch` mark's `startTime`, waits two frames and reads the paint   | Round 5 left the browser half open. The test now proves the mark precedes the frame that shows the patched text; the unit test keeps proving the mark follows the fold.                                                            |
| The residual identity case | A redundant upsert carrying a fresh, equal block rebuilds one block where the comparator would keep it    | `h.lazy` compares arguments with `===`. The reducer never manufactures a fresh object for an untouched block, so the two agree on the wire; the exception costs one block render and is pinned by a test.                          |

Slice 14's closing measurement run (full schedule) is owed: this session ran a
smoke two-iteration pass on `render-100kb` and saw `judged 6` / `skipped 3`, then
restored the committed summary. The plan's gate records that as the one item not
executed, with the reason.

---

# Round 8 — the review's findings, and the two absences it named

A read-only review of slices 13–14 found three major items and six minors. Two
of the majors were records the code had outrun; one was a page sheet the ported
entry never loaded, which no record priced. This round fixes the code for that
sheet, moves the two stale gates, and pins the new debt.

| Decision                   | Choice                                                                                                                                    | Reason                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The math sheet             | The ported entry imports `katex/dist/katex.min.css`, in today's order, and `page-sheets.test.ts` holds both entries to one sheet list     | KaTeX markup without its sheet prints both fallbacks at once. The build proves the gap: the React CSS asset contained `katex`, the ported one did not. No measured fixture carries math, so the comparison was never unfair; the reading surface was broken for math documents, which is the fidelity slice 13 owes. The test compares both entries, so a shared omission still fails the second case. |
| The React closure gate     | The plan's Final Verification names the two shared modules and the re-recorded figures instead of "unchanged since `ca20102`"             | Round 6 declared the closure change; the gate text still forbade it. A gate that cannot pass is not a gate. It now says what the tree holds: two shared modules, nothing else, React measured within its 2 KB tolerance.                                                                                                                                                                               |
| Slice 14's summary gate    | The manual item defers to the closing verdict run, as the automated item already did                                                      | The committed `arms-summary.json` was written before `comparability` existed. Restoring it after the smoke kept the calibration record honest; the item that reads it must name the same deferral, or it is an unmet gate pretending to be a task.                                                                                                                                                     |
| The theme-sheet debt       | A seventh debt, `theme-sheets`, payable by slice 15 by rendering alone, with the `data-slot="markdown"` price                             | Today's page links the configured page and code theme sheets; the port loads the app's own. The register's two are signed and the six debts were what round 6 counted, so the count moves with the finding. The register now under-reports by eight absences: seven slice 15 can pay, one the scope forbids.                                                                                           |
| The engine's bundle guard  | The engine refuses a non-positive figure before it computes the bundle state                                                              | `verdict.ts` and `bundleFigures` both reject a zero; a direct caller could still report `bundle: "ok"` for `0 <= 0`. The check belongs where the state is computed.                                                                                                                                                                                                                                    |
| The dead conjunct          | `judged &&= react.comparable && flex.comparable` is gone; the missing-condition branch keeps `judged = false` and now has a test          | `summarise` is called without options, so both flags are always true and the line only read like a guard. The test pins the one branch that does the work: a pair the register selects, measured in one condition only, is not comparable.                                                                                                                                                             |
| The deciding pair          | `hotspot` may be absent from a rule input, and the not-comparable reason then says no path was judged instead of naming an arbitrary pair | When nothing is judged the engine passed `comparisons[0]`, so the verdict called a set-insertion-order pair "the hotspot's own path". The reason now matches the fact, and the pre-registered constants are untouched.                                                                                                                                                                                 |
| The stale sentences        | `view/frame.ts`'s docstring, `contract.md`'s "stays empty until a surface lands", and `document.spec.ts`'s debts claim are corrected      | Two of the three describe a page that no longer exists; the third claimed six debt assertions where the suite carries two. A record that describes the old page is how the next round inherits a false premise.                                                                                                                                                                                        |
| The tautological assertion | `patch.spec.ts` drops `patchAt <= paintAt`                                                                                                | It is true of any mark ever read. Fold-before-patch ordering and the text-presence resolution carry the evidence, and neither can pass for "some mark".                                                                                                                                                                                                                                                |

---

# Round 9 — the closing run, its verdict, and the two gaps it exposed

The pre-registered run executed once, on all four fixtures, and is not re-rolled.
It wrote `arms-summary.json` and `arms-verdict.json` at commit `e4ef36d`, and the
record is `docs/effect-ui/verdict.md`.

| Decision                     | Choice                                                                                                                | Reason                                                                                                                                                                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The outcome                  | `inconclusive`; the rule leaves React standing and schedules nothing                                                  | Every judged path lands within one MAD of React, and the hotspot, `pinned-document × heap`, is identical to the byte: both arms retain the decoded wire tree, not the view. The calibrated target was React's own room, which no view-layer change can reach.          |
| Per-repeat stability         | `repeatOutcomesOf` applies the same win test per repeat, and the engine passes four entries                           | The rule accepted `repeatOutcomes` and nothing computed it, so the first verdict wrote `repeats: []` with a stability line behind no evidence. The run exposed it. Fixing it cannot improve an outcome: a win needs all four repeats, and all four are `inconclusive`. |
| The artefact's derivability  | The verdict-mode summary and `arms-verdict.json` now carry the per-metric medians and MADs                            | The plan requires every deciding number to be re-derivable from the committed summary, and `bench/arms/` is gitignored. The first pass committed identities and reasons only.                                                                                          |
| The measurement is untouched | The page-side code measured is `e4ef36d`; the post-run edits are `rule.ts`, `engine.ts`, `verdict.ts` and their tests | A verdict tool's reporting bug must not send the machine back through four fixtures. The reasons the rule produced are byte-identical between the two passes, and the verdict doc says which files changed and why.                                                    |
| The promotion                | `react-stands`; the idiom table was not consulted                                                                     | `promote()` short-circuits on any runtime outcome that is not `win`. Six rubric passes and no hard zero settle nothing here, which is the point of putting the veto above the runtime win and the runtime gate in front of the veto.                                   |

---

# Round 10 — the objective changes: a 1:1 rollout, then delete React

The closing run is `inconclusive` (round 9). The pre-registered rule therefore
leaves React standing, and that result is not reopened. The human has chosen a
different objective: the ported page becomes a 1:1 replacement for today's page,
and React is deleted only after parity is proven. The programme is recorded in
`docs/effect-ui/rollout.md`; this round records why it is allowed to run after a
non-win.

| Decision                        | Choice                                                                                                                   | Reason                                                                                                                                                                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A different objective, recorded | The rollout continues on bundle and dependency grounds, not as a runtime win                                             | `inconclusive` means no measured win, and no record here may claim one. What changed is the goal: 70.1 KB against 115.6 KB gzip, and React used by no other package, is a reason to replace it once the page is at 1:1. Writing the reason down is what keeps the measurements honest. |
| The rule is not overridden      | `verdict.md` and `arms-verdict.json` stay as committed; the promotion remains `react-stands` for the measured comparison | The rollout is a new programme with its own gates, not a rescored verdict. Rewriting the rule's output because a later decision dislikes it would destroy the pre-registration that the whole harness exists to protect.                                                               |
| Slices 15–17 unfrozen           | The register-row condition on slices 15–17 no longer gates them; the rollout owns the order                              | Their rows assumed one hotspot-selected surface per run. A 1:1 replacement needs every surface, so the gate moves from "does the register select it" to "does the rollout's delta name it". The register stays the record of what each surface pays.                                   |
| 1:1 is proven by assertion      | A region counts as ported when an `e2e-a11y/` assertion naming it runs against the ported page, or a signed entry holds  | Every region already behind an assertion (the chrome panel, the sheet, the rail) has a test to reuse. A region with no assertion gets one before it is claimed — six behaviours are listed in `rollout.md` for exactly that reason.                                                    |
| The register falls to zero      | Both signed entries close by implementation before React is deleted; the scope line is re-signed or paid                 | An exception exists to be paid, not to survive the arm it excuses. Deleting React with an unpaid `heading-copy-link` or `image-fallback` would ship a page that is 1:1 except where it is not.                                                                                         |
| The deletion is one commit      | React, its entry, its suites and its baselines go in a single commit whose message names the rollout                     | The harness proved that two entries in one build hoist shared modules; a half-deleted arm is the state that makes the bundle gate unreadable.                                                                                                                                          |

## Round 11 — A debt is paid, not described

Slice 15e began with an audit of the nine absences it inherits. The audit found
that one debt was already paid: `line-numbers` had been painted on
`#preview-document` since slice 15b and flipped with its toggle in
`chrome.spec.ts`, so its row survived on paperwork alone.

| Decision                     | Choice                                                                                            | Reason                                                                                                                                                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A paid debt leaves the file  | `line-numbers` is deleted from `divergence-debts.md`; the count moves from seven to six           | A debt table that keeps a paid row reports a difference the page no longer has. The count is pinned, so the removal had to be recorded here before the test would pass — which is what the pin is for.                                                              |
| A price becomes parity       | The old price asserted the attribute was absent; the new assertion reads today's page's own value | `toBe(null)` proved the absence, and an absence cannot prove parity. `chrome.spec.ts` now opens today's page, presses its line-numbers control and compares the string it writes with the ported page's.                                                            |
| An audit may find a gap      | `shell-layout-style` moves to its own step, with the fixture it says it needs                     | The debt says the fixture is "added with slice 15" and it never was, so `parity.spec.ts` compares two absent attributes and calls it parity. Recording that here keeps a passing test from standing in for a proof it does not make.                                |
| The remaining nine are steps | 15e splits into ten items, one per absence, each with a positive assertion                        | Six of them need a new imperative role (interception, tooltip reveal, fence measurement, image error, clipboard, sheet sync). One item that adds six roles is not one step, and the register only falls to zero if each absence is closed by a check that names it. |

## Round 12 — The debts close one region at a time

Slice 15e pays the absences it inherits by implementing each one, then deleting
its row in the same commit. This round records the payments as they land: the
debt rows below, then the register entries that were the checkpoint's two
agreed exceptions.

| Payment                | What the change does                                                                                                 | The price it replaces                                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `markdown-link-click`  | One document listener cancels a `data-mdv-link="markdown"` click and carries the href on the page's socket           | `pathname.startsWith("/local/")`, which asserted the port navigated; now both pages hold still                      |
| `mention-tooltip`      | One listener pair on the reading surface sets and clears `data-shown` on the anchor's node, with Escape dismissal    | `count()).toBe(0)`, which asserted the reason never showed; now both pages show and clear it                        |
| `scrollable-fence`     | The entry runs today's own `installScrollableBlocks` on the reading surface; a wide-fence fixture prices it          | `count()).toBe(0)`, which asserted no box was marked; now both pages mark, name and unmark alike                    |
| `theme-sheets`         | The entry syncs the head once at boot and after every session, with today's `syncThemeSheets`                        | `count()).toBe(0)`, which asserted no configured sheet was linked; now both heads carry the same links              |
| `block-action-cluster` | Every code, table and diagram block paints today's chip and runs today's `handleContentClick` from the entry         | `count()).toBe(0)`, which asserted no cluster was painted; now both pages answer a press alike                      |
| `shell-layout-style`   | The shell paints `layoutStyleOf(session)` in React's serialization; an editor page with a width and a size prices it | `getAttribute("style")).toBe(null)`, which asserted no style existed; now both shells carry the same two properties |

### Register payments

| Entry               | What the change does                                                                                | The price it replaces                                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `image-fallback`    | The entry runs today's own `installImageFallback` on the surface, with its own factory              | `count()).toBe(0)`, which asserted no placeholder appeared; now both arms swap alike                                       |
| `heading-copy-link` | A heading with an id gains the control as a sibling, through a decoration that may return two nodes | `count()).toBe(0)`, which asserted the control was absent; now both pages carry one per heading, copying the same fragment |

## Round 13 — The proof lives in the arm's own suite

Slice 15 closed with a read-only review of rollouts 12, 13 and 5. It found no
blocker at the tip and five weak spots, which are fixed here.

| Decision                                | Choice                                                                                                                                | Reason                                                                                                                                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A passed assertion is not a field       | The dismissal case drops `hidden`/`listHidden`; each fact it compares is now focus or state                                           | A field read on the line after `expect(...).toBeHidden()` can only be `true`, so it made the cross-arm `toEqual` look wider than it was. A comparison that cannot fail is not a comparison.               |
| A change is measured against its before | The page-theme press compares against the name captured before it, not the shipped default                                            | Comparing against a constant says "not the default"; comparing against the before value says "the press moved it", which is what the row claims.                                                          |
| The proof lives in `e2e-effect/`        | Round 10's "an `e2e-a11y/` assertion naming it" is amended: the port's own suites carry the proof until slice 19 reruns the a11y rows | The assertions the rollout wrote are in `e2e-effect/`, because they compare two pages in one run. Slice 19's job is to run the `e2e-a11y/` rows against `/effect/index.html`, which is a different check. |
| A role docstring is code                | The role list's comment no longer claims the rubric roles have no call                                                                | Four of them had callers; a stale comment in the file the rubric cites is the kind of drift the count exists to prevent.                                                                                  |

## Round 14 — The review's findings are paid, and one of them was wrong

The session's review raised eight findings against rollouts 12, 13, 5 and 16.
Each is answered here, in the code that owns it.

| Finding                               | Answer                                                                                                           | Reason                                                                                                                                                                                       |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An open list's rows had no proof      | A browser case opens both lists and compares the rows, the selected row, the marker, the name and one arrow step | React's `Dropdown` opens only from its own events, so static markup cannot carry the open state; the browser is the only place the two arms can be read row for row.                         |
| The port closed a list on focus-out   | `installLayerWatch` installs `focusout` for the panels only                                                      | Today's `Dropdown` installs pointer, scroll and resize and nothing on focus; only `Inspector` takes a focus-out dismissal. The shared installation had widened it, and the code now matches. |
| Commands read the environment         | Every command calls a `…Here` wrapper in `infrastructure.ts`, which binds storage and the root itself            | The scanner matches call shapes, so a handle passed in from the command module was a document contact the count could not see. The command module now names no global.                       |
| The open list's style was unproven    | The same browser case compares the style string, and the view writes React's spelling                            | Measured: the kit's style map writes `top:1px;left:2px` and React writes `top: 1px; left: 2px;`. Only a string comparison can tell them apart, and the numbers already agreed.               |
| The rollout said "six behaviours"     | It says five, which is what the list holds after round 13 struck one                                             | A count that no longer counts is the drift the round-13 strike was meant to end.                                                                                                             |
| The slice doc called it an entry      | It names the closure the gate measures, and the shipped asset beside it                                          | The gate re-gzips the closure; the asset is what a browser downloads. Both are true and they differ by 2.3 kB.                                                                               |
| A dead assertion in the register test | The `toHaveLength(0)` above it already refuses a new entry, and the comment replaces the unreachable cap         | The cap is a decision in the diff, not a check that cannot fail.                                                                                                                             |
| A connection always allocates         | Kept, with the reason written in `update.ts`                                                                     | `connectionOpened` returns a new state object on the React arm too, so an identity check here would be a render the other arm does not have.                                                 |

One lesson is worth keeping: the review's claim that the kit and React spelled the
inline style differently was true, but the first attempt at a fix was written from
the claim and not from a measurement, and it inverted the failure. The browser
assertion is what settled it, in both directions.

## Round 15 — The export sheet: a written absence, and two plan lines that were wrong

Slice 17 ports the export trigger and the sheet's idle body. Generation stays
out, by the plan's own ruling, and the way that ruling is recorded changed
because of what the code needed.

| Decision                               | Choice                                                                                        | Reason                                                                                                                                                                                                                                                            |
| -------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The absence is a field                 | `Model.export.generation` is `Schema.Literal("absent")`                                       | A region that a reader has to infer from a missing branch is a branch someone will later delete. One field with one legal value cannot be read as "not built yet" — it is the arm's contract, and `export-sheet.test.ts` pins it.                                 |
| Done closes the sheet                  | `ExportConfirmed` runs the same close as `ExportDismissed`                                    | Today's Done starts a write and leaves the sheet open on a bar. This arm has no writer, so a Done that did nothing would be the dead button the toolbar deferred. Closing is the one honest intent left, and the scope line names the file that is never written. |
| The absence is a scope line, not a row | `export-generation` joins `diagram-region` in `divergence-debts.md`; the register stays empty | The plan rules generation out, so no slice may pay it. The register's cap is for exceptions a signer accepted; a ruled absence with a price belongs with the other one.                                                                                           |
| The scroll lock is real                | The sheet holds the page and puts the previous overflow back on release                       | Round 16 corrected this row: round 15 read `Sheet` and missed `main.tsx:178-189`, where today's page sets the root's inline `overflow` and restores it. The plan's original line was right, and the port now matches.                                             |
| `inert` is declarative                 | Both arms write the attribute in the view                                                     | It is not a DOM call, so it belongs to no role. The `inert` role's sentence describes the page's two inert regions, and it stays a description of what the attribute does.                                                                                        |
| The trigger needs an editor-bound page | `export.spec.ts` uses `startEditorPage`, not `startPreview`                                   | The preview server sends `currentSession: null`, so no session reports `canExport` and the primary is absent on both arms. A browser proof of a control needs a page that has the session which paints it.                                                        |
| The destination name is shared         | `destinationLine` moves to `export-destination.ts`, re-exported by `export-sheet.tsx`         | One function naming a file for both arms. The split keeps React out of the ported closure, as `outline-live.ts` and `mention-reason.ts` already do.                                                                                                               |

> **Superseded by round 26.** Slice 19 built the generation this round recorded
> as absent: `Model.export.generation` is gone, `ExportConfirmed` sends
> `StartExport` instead of closing, and both scope lines (`export-generation`,
> `diagram-region`) left `divergence-debts.md`. The rows above are the record of
> why the absence was legal when it was signed, not a description of today's
> contract.

## Round 16 — The review's six findings, and the one correction that was wrong

A read-only review of slice 17 found five majors and six minors against the
committed diff. Each is answered here, in the code and the record that owns it.

| Finding                                        | Answer                                                                                                                  | Reason                                                                                                                                                                                                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The sheet never locked the scroll              | `installSheet` sets the root's inline `overflow` to `hidden` and restores the previous value on release                 | Round 15 said today's page locks nothing. It was read from `Sheet` alone; the lock is one level up (`main.tsx:178-189`) and `e2e-a11y/export-sheet.spec.ts:84,89` already pinned it. The plan's original line was right.                                          |
| The sheet stayed open across a drop            | `connectPort` passes `onClose`, `ConnectionClosed` joins the enum, and both edges close the sheet                       | The store resets its export slice on both edges, but the port keeps the sheet's flag in `states`, which no connection transition touched. The review reproduced it: after a restart React's sheet read `closed` and the port's `open`.                            |
| The port never said it was reconnecting        | `reconnect-copy.ts` holds the sentence and the threshold; the Model counts the closes; `view/frame.ts` paints the alert | `e2e-a11y/reconnect.spec.ts:48` asserts the copy, and the rollout's own `done` list requires that row to pass on the ported page. Nothing recorded it, so it was neither ported nor owed.                                                                         |
| `done` criterion 1 contradicted the scope line | It now admits "the absences the scope table rules out" and names the two export rows                                    | The two a11y export rows write a file and compare two files; the port writes nothing by the plan's ruling. A criterion that cannot be met is not a gate.                                                                                                          |
| The landed-surface record was stale            | `LANDED_SURFACES` names `block-list`, `chrome`, `outline-rail` and `export-sheet`, with each slice's verdict cited      | The record is hand-kept and no test could catch it: the test pinned the stale list. With it stale, the plan's `gesture-latency` gate was judged `not comparable`, which is the opposite of what the gate asks.                                                    |
| The measurement gate was not run               | Recorded in the slice document, and the judgement is asserted instead                                                   | Round 9's verdict is the measured record, and round 10 turned the objective into a rollout. A second run would put a second verdict beside the first, which the rollout forbids. The comparability judgement itself is now a unit case on the committed register. |

The minors are paid where they live: the spec's idle comparison no longer masks
the focus field, the tab case says it runs both pages, the Done press installs a
download listener as well as reading the directory, the debts file counts two
scope lines, the slice rubric cites the lines it means, and round 15's "sheep"
sentence is gone.

The lesson worth keeping is the same one round 14 recorded from the other side: a
"measured first" claim is only as wide as the code that was read. The lock was
one file above the component that was inspected, and the a11y suite already said
so — a suite the record had not been read against.

## Round 17 — `check:effect` is a gate, not a verdict

Slice 18 adds the ported arm's own check and one axe smoke run. Four rulings:

- **The script builds both pages.** The plan's snippet was `vite build`, which is
  the React pass alone; the ported build writes into the same output directory
  with `emptyOutDir: false` and needs the React pass to have run, and the ported
  suite opens today's page for comparison. `check:a11y`'s line is the precedent,
  so the script is `bun run build:client && playwright test -c playwright.effect.config.ts`.
- **No `scripts/check-effect.ts`.** The plan listed one; the precedent has none and
  the plan's own snippet is two script lines. The gate's shape is asserted
  instead — `check-effect.test.ts` reads both `package.json` files, the runner
  config and `ci.yml`, and fails if any root script other than `check:effect`
  chains it, or if CI mentions it.
- **The smoke scans the settled page.** Measured mid-fade, axe reports
  `color-contrast` on **both** arms: the scrim is translucent while it arrives, so
  the colours behind it are measured against the backdrop. Settled, both arms
  report nothing. The smoke waits for `document.getAnimations()` to finish, which
  is a browser fact, not a sleep, and says why in the helper.
- **The record comes out of the run.** `AXE_SMOKE_RECORD=1` writes
  `docs/effect-ui/axe-smoke.json` from the spec itself; the default run attaches
  the same JSON to the test report. One code path, one reader of the page.

The gate certifies nothing. It asserts that the scan reached the page (47 and 33
rules passed, zero violations) and reports; AR-1's evidence stays the a11y suite
on today's page, and no accessibility parity is claimed.

## Round 18 — Every example, both arms, one run

The port has per-surface evidence but no single answer to "does the ported page
show our example documents the same way". `e2e-effect/fixtures.spec.ts` adds it:
one preview server per file under `fixtures/`, both pages, one fingerprint each,
compared. Measured: 56 files, 48 identical, 7 with a diagram region, 1 declared
difference.

- **A diagram region is compared by its stamp, not its body.** Today's preview
  page loads the diagram families and draws them, so its region text is an SVG
  the ported page never paints. That is the signed `diagram-region` scope line,
  so the comparison keeps what both arms carry (`family:syntax:coverage` and the
  reservation) and replaces the body with a marker. The scope row's price now
  names this check, and the failure line for one file is asserted by name.
- **The one real difference is copy, not structure.** For
  `render-fidelity/diagrams-translations.md`, today's page tries to draw, fails,
  and replaces the renderer's "the translator cannot express" with "This diagram
  family is not available in this page"; the ported page keeps the renderer's
  line. Both say "showing its source". Declared, asserted, priced by the scope
  line — not a new divergence, because the port does not draw by ruling, not by
  omission.
- **The check reads a settled page.** Two differences the first draft reported
  were mid-flight reads: a diagram draws after two frames and a lazy import, an
  image fallback fires after its error. The fingerprint is now read until two
  readings agree, and the record keeps the lesson next to the result.
- **The bench's generated documents stay out.** `fixtures/generated/*` are
  script-generated bench inputs pinned by the bench's fixture check; reading them
  as examples would duplicate that pin and cost seconds per run.

## Round 19 — The port is openable by its own command

A reviewer asked how to look at the ported page by hand. The answer was a URL
with a hand-written query flag, which is not a way to inspect a document: it is
a way to remember one. `preview` now takes `--arm`, and `bun run preview:effect
<file>` is the port's own preview.

- **One module names the arm.** `src/page-arms.ts` holds the gate's parameter, the
  two entry paths and the address builder; `gate.ts` imports the names, and
  `main.ts` builds the address the reader opens. `page-arms.test.ts` asserts the
  two halves agree — the URL `--arm effect` opens passes `portedArmRequested`,
  today's URL does not.
- **The default arm is `react`.** `preview` and `dev` keep their printed URL and
  their behaviour when the flag is absent, so every existing script and the e2e
  harness that parses that URL are unchanged.
- **`render` refuses the flag.** It writes HTML and has no page; ignoring a flag
  there would let a caller believe it had chosen a page. The parser also stops
  accepting a second file for `render` and an unknown `--flag` for `preview`/`dev`.

## Round 20 — The ported subtree is at zero lint warnings

`becc71c` cleared the repository's lint warnings. The port put 30 back —
`bun run lint` reported 89 warnings and 0 errors, so the gate stayed green while
the baseline quietly moved. All 30 are gone; the repository now reports 59, none
of them in `src/client/effect`.

What the 30 were, and what each became:

| warning                                                | count | change                                                                                                                          |
| ------------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------- |
| `no-unnecessary-type-assertion`                        | 25    | the assertions on already-typed values are removed; 14 of them were `as string` on destructured table cells in `divergences.ts` |
| `consistent-function-scoping` (`setShown`, `anchorAt`) | 2     | hoisted to module scope in `infrastructure.ts`: they captured nothing, so a fresh closure per install was pure cost             |
| `consistent-return` (`messageOf`, `railMessageOf`)     | 2     | the two switches assign and return once, so the shape is a value rather than five exits                                         |
| `no-shadow`                                            | 1     | the mapper test's loop local is `fileText`, not `text`                                                                          |

Two lessons, both from doing it:

- **An autofix can be wrong.** `oxlint --fix` removed `as Record<string, string>`
  from the glyph frame and TypeScript then refused the call: the builder's typed
  attribute list does not spell `focusable`, so the cast was widening on purpose.
  The fix is a `frameOf` helper that names the record's own type — no cast, and
  the reason is in a comment rather than in a rule's assumption.
- **The `consistent-return` pair was not a defect.** Both switches are exhaustive
  over a union, and TypeScript already refuses a missing case on an annotated
  return type. The rule cannot prove it, so the code changed shape rather than
  earning a suppression.

The remaining 59 are outside this subtree: the measurement harness sequences
`await` in loops on purpose (11), the browser collectors need their `__arms`
globals (6), and 12 `missed-pipeable-opportunity` warnings sit in pre-existing
app and core files. Three `missing-concurrency-option` warnings are the port's
only trace — `Effect.all([fs.exists(a), fs.exists(b)])` runs two existence checks
in sequence, which is one syscall of cost and not worth a concurrency option to
say so.

## Round 21 — A session frame repaints, and a mode toggle is remembered

Two rows of the deletion gate are closed, found by running today's `e2e-a11y`
against the ported page: a session frame that changes a theme left
`html[data-theme]` at the old theme, and a mode toggle was never stored, so the
pick did not survive a reload.

- **The appearance rides with the frame.** `session-appearance.ts` is the rule
  today's page applies in its session effect, written once: a configured member
  of the session wins over a pick stamped under another default, the mode axis
  resolves beside the pairs, and the code display follows the code pair. The
  entry resolves it (storage and the media query live there), `Received` carries
  it, and the fold applies it — one render, not two, because a frame that painted
  with the old theme first would be a flash today's page does not have. When the
  answer changes, `Received` runs `ApplySessionAppearance`, which writes the four
  root axes and the head's two code sheets in the order today's page writes them.
- **A mode toggle stores both facts.** Today's page writes the chosen mode and
  the session mode it was chosen under; the port wrote neither. `WriteMode` now
  writes the pair and the axes in one command. Without the stamp a pick made under
  `theme.mode = light` is rejected by the next load's resolution, which is exactly
  the reload row that failed.

Measured: `session-display.spec.ts` passes entirely on the ported page (including
the reload row); `themes.spec.ts` passes 4 of 5, and the remaining one is a
different defect, recorded below.

**Still open, diagnosed:** `themes.spec.ts:51` — choosing `light-plus` swaps the
`light` sheet link to `/theme-sheets/light-plus.css` but the fences keep their
computed background, and after a mode switch to dark the dark slot's option click
does not land. The link swap is visible in the DOM, so the defect is in how the
Sheet link's update reaches the cascade, and in the dropdown's dark-slot
interaction. Next step, not a guess: reproduce both against React's page with the
same probe and compare the DOM the two arms build.

## Round 22 — The press that closes the card closes it now

`themes.spec.ts:51` failed because of a race no earlier probe could see, and the
race is a real difference between the arms.

Today's page writes the card's closed state **inside the press event**, so by the
time a caller's click resolves, `html[…data-state]`, the panel's `hidden`
attribute and the trigger's `aria-expanded` all read closed. The port folds the
dismissal message and renders on the next flush, so the same caller reads the
**open** state a few milliseconds after the press and then acts on it: the a11y
helper `openPanel` sees `aria-expanded="true"`, skips its own click, and the card
closes underneath it. The trigger it wanted was gone, and Playwright reported
"element is not visible" for the rest of the test.

Measured, with a sampler inside the page: the reopen window reads
`exp=true state=open` at 7 ms and `exp=false state=closed` at 24 ms. The React arm
reads closed at 0 ms.

The fix is one write, in the place that already owns the dismissal: an outside
press (and a focus move out of the card) closes the card's own attributes before
the request is sent. The fold agrees on the next flush, so the write covers the
gap and never disagrees with the Model for longer than one flush. A list is left
to its owner, which unmounts it. `imperativeCalls` moves 23 → 26 and the pin is
updated deliberately, not silenced.

Measured after the fix: `themes.spec.ts` **5 of 5 pass** on the ported page, and
the theme group's four rows are closed.

## Round 23 — The stored card, and the measuring method's own bug

Four rows and a fifth closed by two small changes, and one lesson about the
method I measure with.

- **The open card is stored.** Today's page writes `preview-chrome` on every
  toggle and every close, and reopens that card on a reload. The port wrote
  nothing and always started closed, so `a11y.spec.ts:189` and `:412` (which
  reload and expect the card back), `:547` (which asserts the stored value) and
  `design-system.spec.ts:972` (which seeds the value before the document runs)
  all failed. The port now reads the shared `readChromeState` at boot, takes the
  value as a prop, and writes it from `WriteChrome` / `ChromeSettled`, mapping
  the Model's `none` to the page's `nothing`.
- **The measuring method kept a query in the address.** `a11y.spec.ts:405`
  copies the heading's link and compares it with `new URL("#section-heading", url)`
  built from the page's own address. The swap that serves the ported build at `/`
  appended `?arm=effect` with `history.replaceState`, which is honest for the gate
  and wrong for the copied link: the payload read
  `…/?arm=effect#section-heading`. The swap now sets the flag **before** the
  module script and clears it on `DOMContentLoaded`, which fires after the
  deferred module has run: the gate still reads exactly `arm=effect`, and the page
  under test sits at `/` with a clean address, as it will once React is deleted.

Measured with the corrected swap, over `a11y.spec.ts`, `design-system.spec.ts`,
`contrast.spec.ts`: **49 passed, 1 failed** — the remaining row is the design
system's `?specimen` page.

## Round 24 — The frame settles in one pass: card, anchor, cursor

The remaining behaviour rows were not one feature but one missing _settle_ step.
Today's page does five things when a frame arrives — the appearance, the head's
sheets, the card that cannot stay open, the anchor correction, the cursor
placement — and the port did the first two. `Received` now issues one command,
`SettleFrame`, that writes all five, in the order the page paints them.

- **The card cannot outlive its trigger.** When a patch clears the last reason,
  today's page closes the issues card in an effect and focuses `.preview-body`,
  because the trigger that would take focus back is gone. The fold does the same
  and the command stores the closed card and moves focus.
- **The patch anchor.** The socket measures the reader's block _before_ the frame
  folds (`beforeMessage`), and the settle corrects the scroll after the paint.
  The correction waits one frame on purpose: the Command runs after the root's
  flush, and the block list lands in the next one, so measuring immediately reads
  the old layout and finds a delta of zero. Measured: a prepended paragraph moved
  the focused link 67.6 px before the fix, 0.4 px after — inside the page's own
  two-pixel budget.
- **The cursor placement.** `placeCursorHere` uses the shared `placement`,
  `shouldPlace`, `isRestore` and `noteCursor` rules unchanged, with the page's own
  measurements and its `prefers-reduced-motion` answer; a hand scroll pauses
  placement until the next cursor, as today's page does.
- **A restored page re-handshakes.** `pageshow` with `persisted` re-runs the
  socket's handshake, so a back-forward restore re-reads the document instead of
  keeping a dead connection.

Measured: `issues`, `restore`, `reconnect`, `scroll` and `scroll-sync` pass in
full on the ported page; `reconnect` needed the cursor placement before its
restart row could even scroll.

## Round 25 — Two rulings: the anchor's frame, and a measurement anyone can repeat

Both were the reviewer's to place, not mine, so both were asked and both were
answered. They are recorded here with the numbers that justify them.

**The patch anchor corrects one frame after the flush that paints the blocks.**
Today's page corrects in a layout effect of the same commit. The port cannot: its
Command runs after the root's flush, and the block list lands in the flush after
that, so a measurement taken inside the command reads the old layout and finds a
delta of zero. Measured both ways: correcting inside the command left 67.6 px of
drift on a prepended paragraph; correcting on the next animation frame left 0.4 px,
inside the page's own two-pixel budget. The rule is therefore part of the contract
of this port — **same result, one frame later** — and the reason is the runtime's
flush order, not a shortcut. A future runtime that can run a step after the child
flush would let the port match the frame exactly; nothing else would change.

**The deletion measurement is a committed script.** `scripts/check-a11y-port.ts`
builds both pages, swaps the ported one in at `/`, sets the gate's flag before the
module script, clears the address on `DOMContentLoaded`, runs today's `e2e-a11y`
suite, and restores `dist/client/index.html` in a `finally`. `bun run
check:a11y:port` reproduces the 108-of-131 figure, and later the 131 of 131.

The two arrangements that make the number meaningful are both in the script, and
both were learned the hard way: the ported page must sit at the address it will
really have (a copied heading link reads `location.href`, and the stored card is
keyed by origin), and the gate must see exactly `arm=effect` at the instant the
module script evaluates. `check-effect.test.ts` now pins the script: it exists on
both sides, the root `check` never chains it, no CI job runs it, and the script
keeps the clean-address arrangement and the restore.

## Round 26 — Slice 19's review: the specimen that works, and the closures re-recorded

Slice 19 built the two ruled-out features and the design-system page. Its review
found three things that needed a decision rather than a patch, and this is that
decision.

**The specimen is a page, not a picture of one.** The first draft painted still
frames with the frame's own messages wired to an update that ignored them, so the
rail's click cancelled the anchor and moved nothing, and the two lists never
opened. Today's page makes both live, so the port does too: the specimen has its
own Model — the one open list, its active row and placement, the two values the
lists show, and the rail's tab stop — and four Commands do the work the frame
already owns (`PlaceMenu`, `FocusRailRow`, `ScrollHeading`, `FocusTrigger`). `Switch` joined
`effect/controls.ts` so the page can show the field the panel shows, and the
Configuration section, the forced button states and the task checkbox came with
it. What stays still is what today's page leaves still: a button's press, a
switch's toggle, the two chrome frames. `e2e-effect/specimen.spec.ts` is the
evidence: the page mounts with no arm flag, the tab reads its title, a list opens
at its trigger, moves by keyboard, closes on Escape and gives the trigger its
focus back, and a rail row lands its section.

**The specimen is not the experiment, so it carries no arm gate.** Today's page
serves `?specimen` with no flag. The ported entry now branches on `specimen`
before `bootPorted` (`specimenRequested` in `gate.ts`, pinned in `gate.test.ts`),
so the review surface keeps its old address while every other address stays shut.

**The measurement's flag joins the row's query.** The swap used to write
`location.pathname + "?arm=effect"`, which erased the search the row asked for;
the specimen row navigates with `?specimen`, so the flag won the address and the
page lost. The flag now appends to the row's query and the address is still
cleaned on `DOMContentLoaded`, so the rows that read `location.href` do not move.
`check-effect.test.ts` pins the append beside the existing arrangements. This is a
change to a committed measurement script, so it is recorded here rather than
left in the diff.

**Three shared additions the plan did not name**, all behaviour-identical and
kept because the page needs them: `exportedSentence` in `export-copy.ts` (the
banner, the polite region and today's announcement now print one string),
`class` and `disabled` on `buttonView` and `disabled` on the segmented control
(today's two components both take it; the sheet's cancel window is the button's
one caller, and the forced states are the other), and `id`/`scrim` on
`exportView` (the specimen's two frames, whose default pair is byte-identical to
the page's).

**The closures were re-recorded, and the region resets earlier.** The React
entry's closure gained `diagram/paint.ts` when the split moved it out of
`region.tsx`, and the effect entry grew by the specimen's view and the diagram
watch, so `bun run check:bundle -- --record` was run: the React budget keeps its
fixed 114.5 KB (limit 116.5, measured 115.7) with the new module listed, and the
effect record moved 98.3 → 106.5 KB (limit 131.7). The diagram watch now clears a
region the moment its Command runs, as the React effect does, and clears the
fresh body again only when the renderer replaced the node; and `paint.ts` owns
the source's `hidden` write again (`hideSource`), so the ported subtree's
imperative count fell from 31 to 30.

## Round 27 — Four decisions the specimen's second review needed

The second read of slice 19 found the specimen short of the page it replaces: no
mode toggle, no Appearance group, no failure banner, and a list choice that
dropped focus. The first three are markup, and they are in. The fourth needed a
decision about identity, and so did three smaller things.

**A choice closes onto its trigger.** `MenuChosen` closed the list and left focus
on the body; today's `Dropdown` calls `close(true)` after choosing, and the
ported page already does the same in `mount.ts`. The specimen runs
`FocusTrigger` on its own slot, which is what the comment above the branch had
claimed all along.

**One menu name, two lists: the slot is the identity.** The panel's Page theme
list and the specification's Theme mode list are different controls, and today's
page opens them independently because each owns its React state. This frame names
two menu slots, so `MenuOpened` gained an optional `slot` — the list element's
own id — and `MenuTrigger` passes it. The panel leaves the field out; the
specimen uses it to keep the card's value, the mode list's value and the code
list's value apart, and to know which trigger takes focus back. One consequence
stands: this Model holds one open list, where today's page can hold three.

**The card is the panel's frame, not today's picture of it.** The specimen's
inspector card is `role="dialog"` with an `h2` title and `h3` groups, because
that is `system/chrome.tsx`'s card and `view/panel.ts`'s groups; today's specimen
draws a plain div with `h3`/`h4`. The ported specimen shows the surface a reader
will meet, so it takes the panel's shape, and the section's note says "two
groups" again, as today's does, because the card now paints both.

**The card's list is the real enumeration.** Its Page theme list shows the
shipped light group (`mdv-light`, `catppuccin-latte`, `corporate`, `garden`)
from `pageThemesFor`, not today's two stale ids: the specimen is where a reader
checks the control, so it shows what the control offers.

Two smaller notes. The rail paints nine rows, not today's six, because the ported
page really has nine sections and a rail that listed six would link nowhere for
three of them. And the specimen's two export frames are fixed sheets, as today's
are, so a pointer press on a mid-page control can land under one; the keyboard
reaches every control, which is how the new spec drives the card's list.

The specimen's own additions — the mode toggle in both rows, the Appearance
group and its list, the failure banner, the choice's return focus — moved the
effect closure from 106.5 to 106.7 KB gzip, re-recorded with `bun run
check:bundle -- --record`; the limit stays 131.7. `bun run check:a11y:port` still
reports 131 of 131, and the specimen row still prints `specimen 1152px, type
34/16/11px, 11 styles`.

## Round 28 — Round 5 is superseded for one arm, and it is not a reversal

The RPC-and-atoms plan moves the one fold site out of the component update for
the ported arm. Round 5 forbade that shape. This round records what round 5
decided, what replaces it, and what still stands.

**What round 5 decided.** Slice 11 shipped a `seam.ts` that turned a stream of
decoded messages into a stream of Model states and marked `preview:patch` after
the fold. Review refused it twice: the stream had no consumer, the fold ran
twice (seam and component), and one comment claimed the socket marked before its
reducer. Round 5 kept the component's `update` as the one fold site, kept
`withMessage` as the only fold, put the patch mark on the socket edge
immediately after `root.send(...)` returned, and deleted the seam rather than
deferring it.

**What supersedes it.** The ported arm gains an ingest edge between the
transport and the state: one ordered `ServerMessage` stream in, one
`Atom.batch` out, two marks out. The fold runs in the ingest edge, not in a
component update, and both marks are written there. `preview:fold` follows the
batch; `preview:patch` follows the fold mark in the same function.

**Why this is narrower than a reversal.** Round 5 removed a shape that folded
twice and fed one fold from a stream with no consumer. This change keeps the
count it protected. There is still one fold site: the ingest edge is the only
caller of the reducer, and no region, Command or view calls it. The fold moves
from the component update to an ingest edge, which is a change of owner rather
than a second path. And the reducer is still the React arm's
`applyServerMessage`, imported unmodified (`update.ts:146`), so the ported fold
cannot drift from the arm it is compared against.

**What remains forbidden.** A second fold site, in any form. A seam module with
no consumer: the ingest edge is called by the subscription supervisor, the
supervisor is started by the entry, and the entry is called by the boot, so
every step has a caller. A stream of Model states that nothing reads is still
refused for the reason round 5 gave.

**The React arm is untouched.** Round 5's sentence stays true there: its
`update` is the one fold site and the socket edge writes its patch mark after
`root.send` returns. The supersession covers the ported arm only.

Two consequences follow for the record's language. Round 5's "the fold" meant a
component transition; here "the fold" means the reducer call
(`applyServerMessage`) and "the transition" means a region's update over its
own model. And the rubric amendment that lands before the atom slice writes the
three obligations down: the fold is `applyServerMessage` imported unmodified
(dimension 1), the atom writes are the transition's outbound effect (dimension
2), and region updates are pure model-to-model (dimension 6). Without that
paragraph a reviewer could score the same code two ways.

## The wire stays JSON (2026-12-08, after the deciding run)

**The question.** The RPC envelope needs a boundary the page's serializer accepts. Shiki's `pre`
carried an own `data: undefined` member, which JSON cannot hold, and the route hid it with a
per-frame `JSON.parse(JSON.stringify(...))`. That raised the question of switching the page's wire to
the framework's binary format, `RpcSerialization.layerSchemaBinary`.

**The measurement.** Swapping both sides to `layerSchemaBinary` and building the client reads 152.1 KB
gzip for the ported entry against the 131.7 KB ceiling, 20.4 KB over and past the 25.0 KB total. The
JSON wire reads 129.5 KB. The binary format saves about a fifth of the bytes on a small snapshot
(233 → 185 B), but a block tree is mostly `hast`, which takes the schema fallback rather than a
compiled layout, so the byte win is compression and the client pays `effect/encoding/SchemaBinary`.

**The decision.** JSON stays, and the undefined bug is fixed where it is produced instead: the
highlight boundary drops the member, the route has no round trip, and two tests pin the invariant —
the real Shiki path in `highlight.test.ts`, and all 28 fidelity fixtures in `golden.test.ts`, which
cover every other producer (raw HTML, math, images, mentions, diagrams, front matter). The rejection
therefore does not depend on the bug staying fixed.

**Two further reasons, kept for the record.** Today's page speaks JSON, and an arm comparison may
change one variable; a binary port would also change the replay capture, the a11y rows that read
`_tag` from JSON frames, and the golden `/ws` frames. A string-codec boundary was rejected on the
same pass: it moves the JSON into the envelope's unknown holes, so the wire is escaped twice.

## The browser suites run wide (2026-12-08)

**The constraint was an address, not the tests.** All three Playwright configs pinned `workers: 1`
because the harness spawned `main.ts dev`, which binds the one fixed dev port 4317. `dev` now takes
`--port`, the harness passes `--port 0` so each spec gets an OS-assigned address, and the fixed port
stays the default for the human workflow the Vite proxy targets.

**The wall time was one test, not the suite.** `e2e-effect/fixtures.spec.ts` compared all 57 example
documents inside a single test: 2.3 minutes in one worker. It is now one test per fixture, which the
runner schedules across workers and which names the failing document instead of the set. The recorder
stays as one env-gated test (`FIXTURES_RECORD=1`), because it writes one table.

**Two files keep a worker to themselves.** `editor-latency.spec.ts` asserts a CPU budget and
`scroll-sync.spec.ts` reads frame steps; the a11y config puts both in a `timing` project with
`workers: 1`, so a contended tick can never be read as a faster one. Everything else is `fullyParallel`.

| suite                           | before  | after           |
| ------------------------------- | ------- | --------------- |
| `check:a11y` (React, 131 tests) | 1.3 min | 26 s            |
| `check:a11y:port` (131 tests)   | 1.3 min | 27 s            |
| `check:effect` (27 tests)       | 2.8 min | 46 s (83 tests) |
| `bench:browser` (3 tests)       | 22 s    | 22 s            |

## The port ships over the recorded `loss` (2026-12-09)

**The owner decided against the rule, and the record says so.** The deciding run's outcome is `loss`
on the first-block-paint guard (`render-1mb` 460.2 ms against a 376.3 ms limit), which the plan reads
as `react-stays`. The repository owner chose the ported arm anyway. `verdict.md` keeps the `loss` and
adds the override beside it; this entry records the reasoning, so the cleanup is not mistaken for a
scored win.

**Why the port.** Every steady-state path is at parity or faster: patch latency 0.92 / 0.85, scroll
p95 1.00 / 1.00, chrome toggle 0.92 / 0.93. The entry holds 120.9 KB gzip against 131.7, leaving
10.8 KB to spend. The single gap, first block paint at 1.35 on all four fixtures, is per block inside
the ported block list — 673 blocks cost 28 ms, 6,733 cost 118 ms — so it has a measured address rather
than an open question, and it becomes the next experiment.

**What is given up.** The first block paints 35 % later. The heap row is unmeasurable, so it stays out
of the evidence rather than being re-read as a win. Neither number is softened in the record.

**What the cleanup deletes.** React is the losing arm here: its entry and `*.tsx` modules, `e2e/`,
`playwright.config.ts`, and the `/ws` transport. `store.ts`, `outline.ts`, `scroll.ts` and the rest of
the pure modules stay, because the ported page imports them. The decision machinery (§1) goes because
its question is answered; the regression bench (§2) stays, collapsed to one arm with recorded budgets.

**One more thing the override requires.** `check:a11y:port` existed to run the React arm's suite
against the ported page. After the promotion that swap script and the second Vite entry have nothing
to contrast, so they go with React, and the suite runs against the only page the server serves.
