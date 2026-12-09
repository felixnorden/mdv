---
date: 2026-12-06T14:40:00.000Z
slug: effect-ui
kind: review-rubric
session: qrspi-effect-ui
git_commit: ca20102de02592483fe07565ff5bdeec151e3d44
branch: feat/effect-ui
repository: mdv
status: committed
design: .qrspi/designs/20261206-effect-ui-v3.md
record: docs/effect-ui/decisions.md
---

# Idiom Rubric: effect-ui

Scores how idiomatic the Effect code in the ported subtree is. One reviewer, one slice at a time, from the diff and the plan. The reviewer never writes code and never scores its own work.

## Why this exists

The experiment asks two questions: is it faster, and is it better Effect code. The measurement harness answers the first. This rubric answers the second, with anchors fixed before the port starts so the score cannot drift toward whatever got built.

## Scoring

Six dimensions, each scored 0, 1 or 2. A score cites evidence in the ported subtree: a file and a line range, or a named construct. A score without evidence is a 0.

| Score | Meaning                                                                              |
| ----- | ------------------------------------------------------------------------------------ |
| 0     | The dimension is absent, faked, or contradicted by the code                          |
| 1     | The dimension is present but partial, inconsistent, or carried by a bridge           |
| 2     | The dimension is the natural shape of the code; a reader sees it without explanation |

Two dimensions are **hard**. A 0 in either fails the slice gate and the slice is reworked. A second 0 in the same dimension across the port escalates to the design phase: the shape is wrong, not the code.

The other four are advisory. An advisory 0 is recorded and carried into the final verdict; it does not block.

## Scoring the ingest edge

The ported page's fold is `applyServerMessage` from `packages/app/src/client/store.ts`, imported
unmodified: the same reducer the React arm's component update calls. The ingest edge owns the
transition's outbound effects, so score the edge under the dimensions below and not twice in one:

- The fold is the transition. Score it under dimension 1 from `applyServerMessage` itself, not from
  the edge that calls it. An imported reducer is not "carried by a bridge".
- The atom writes are the transition's outbound effect. Score them under dimension 2. They are not a
  purity defect: the transition returns data, and the edge writes that data into the atoms.
- Region updates are pure model-to-model. Score them under dimension 1 from the region's own update.
  A region that reads a document prop or calls a registry setter directly loses dimension 1.

The ingest edge is the array's one fold site for the ported arm. Do not demand a second fold, and do
not accept a copy of `applyServerMessage` as the price of one.

## Dimensions

### 1. Model and update purity — hard

The state transition is a pure function of the previous model and one message. No I/O, no time reads, no DOM access, no randomness inside it.

- **2**: every message maps model to model; side effects leave as data; the same inputs always give the same model; the transition is tested without a host.
- **1**: mostly pure, but one branch reads ambient state (clock, storage, globals) or mutates its input.
- **0**: the transition performs I/O, reads time or the DOM, or the model is mutated in place outside the transition.

### 2. Commands for effects — hard

Work that leaves the component (socket frames, clipboard, fetch, focus requests) is issued as a command from the transition, not fired inline from a view handler.

- **2**: every outbound effect is a declared command; handlers send messages only; a command's result returns as a message.
- **1**: commands exist, but some effects are fired directly from view handlers or from outside the transition.
- **0**: effects are invoked inline from rendering or handlers, or the transition performs them itself.

### 3. Streams for server push

The socket is modelled as a stream folded into the model, not as a callback that pokes state.

- **2**: the connection is a stream, its frames are messages, reconnect and lifecycle are stream state, and the model sees only messages.
- **1**: a stream exists, but lifecycle, reconnect or error handling falls back to callbacks or timers outside it.
- **0**: the socket subscribes with a callback that writes state directly.

### 4. No imperative mutation of rendered content

Rendered content is produced by the view and never patched by hand. Imperative DOM work is confined to the infrastructure role and limited to things the view cannot express: focus moves, scroll anchoring, inert toggling, theme link swapping, clipboard.

- **2**: every imperative call sits in the infrastructure role, is listed there, and touches only focus, scroll, link elements or clipboard. The rendered tree is never queried for content edits.
- **1**: imperative calls are listed and mostly contained, but one reaches into rendered content (text, attributes, children) or lives outside the infrastructure role.
- **0**: rendered content is mutated imperatively, or imperative calls are scattered without a list.

The reviewer counts the escape hatches and records the count with the score. A rising count across slices is itself evidence for the final verdict.

### 5. Unstable-API containment

Every import of the unstable UI library sits behind the adapter boundary and carries the repo's per-file diagnostic pragma. No feature module, test fixture or shared utility imports it directly.

- **2**: the boundary is the only importer; each file carries the pragma with a one-line reason; no leaks in tests or stories.
- **1**: containment holds, but the pragma is missing somewhere or a test imports the library directly.
- **0**: the library is imported outside the boundary.

### 6. Readable decomposition

Components are small enough to read in one sitting, named for the behaviour they own, and free of a single omnibus view.

- **2**: each component owns one behaviour, its props read as a contract, and the largest view is under roughly a screen of code.
- **1**: one component carries several concerns or one view file is large enough that reviewers scroll to follow it.
- **0**: a single component renders the whole surface, or naming describes markup rather than behaviour.

## Reviewer process

1. Read the slice in the plan, then the diff and the ported files it touched.
2. Score all six dimensions with evidence. Record the imperative escape-hatch count.
3. Write the verdict file. State the slice, the six scores with evidence, the escape-hatch count, any hard-zero consequence, and one sentence on what would raise the lowest score.
4. If a hard dimension scores 0, fail the slice gate and say what must change. Do not accept a fix that moves the impurity into another dimension.
5. Commit the verdict beside this rubric as `slice-<n>-<behavior>.md`.

## Final aggregation

The final verdict includes a table of every slice's six scores, the trend per dimension, and the total escape-hatch count. The idiom answer is a written judgement backed by that table, not a single number. Runtime wins do not excuse a hard-zero trend, and a clean rubric does not excuse slower rendering: the two answers stay separate in the verdict.
