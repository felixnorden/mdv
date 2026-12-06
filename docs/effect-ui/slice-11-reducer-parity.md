---
date: 2026-12-06T20:40:00.000Z
slug: effect-ui
kind: slice-verdict
session: qrspi-effect-ui
slice: 11
status: pass
---

# Slice 11 verdict — reducer parity

Committed verbatim from the reviewer, round 3. Round 1 returned `rework` on the
`preview:patch` anchor; round 2 returned `rework` again, because the seam that
carried the mark had no consumer and the fold ran twice. The seam was deleted and
the anchor's home recorded in `decisions.md` round 5.

## Round 3 review

**Slice**: 11 — the shared reducer drives the ported update, and a scripted sequence yields the same document.

### The three questions

**1. Blockers: resolved.** Round 2's blocker had two halves and the deletion plus the recorded rule settles both.

- _Double fold_: gone. `seam.ts` no longer exists (read → ENOENT), `update.test.ts`'s guard proves no ported file defines or imports a second reducer, and `mount.ts`'s `Received: ($, { message }) => $.set(withMessage($.model, $.props, message))` is the only caller of `withMessage`. `init` derives through `initPortModel`, not through a fold. One fold, one rule (`fold` delegates to the shared `appearanceOf`/`identityOf`).
- _Anchor on an unconsumed stream_: gone with the stream. This slice now ships **no** `preview:patch` mark anywhere in `src/client/effect/` (I checked `view/frame.ts`, `main.ts`, `gate.ts`, `mount.ts`, `model.ts`, `update.ts` — no `performance.mark`, no `socket.ts` import). So there is no anchor here to owe evidence for. The slice does not "owe the anchor evidence now"; it owes the _record_, which it has.

**2. Is the recorded rule sound?** Yes — and it is stronger than the doc quote it cites. `Renderer.js` ~275–280 says an update's events arrive "inside `send`, both before the container shows the new view". The implementation agrees: `kernel.js` `receive()` (reached synchronously from `send`) calls `inst.component.update(...)`, then `if (next.model !== inst.model) { inst.model = …; markDirty(inst) }`, and `markDirty` → `wake` → `tree.schedule(() => flush(tree))`. So when `root.send(...)` returns: the fold has run, the model is stored, the paint is only queued. Marking immediately after `send` is exactly React's window — `main.tsx` `onMessage` does `setState((current) => applyServerMessage(current, message))` and `socket.ts:112–119` marks after `options.onMessage` returns. Two side findings from that same line of code: (a) `update.ts`'s "a stale frame costs no render" is _true_, not an overclaim — the identity check is the renderer's own gate, so returning the same `PortModel` genuinely skips the view; (b) the `Update` log entry is recorded even when the model is unchanged, so `root.send` returns "Updated" and the mark fires on every decoded frame, matching the React arm's mark-on-every-message.

**3. Does the remaining work belong to slice 14?** Yes — the mark is a property of a socket edge that does not exist yet, and `patch-latency` cannot be measured for this arm until it does. But slice 14's plan text **does not yet carry it**: slice 11's reason paragraph names the new home ("slice 14 … sits right after `send` returns"), while slice 14's section lists only `view/blocks.ts`, `block-identity.ts`, `comparability.ts`, `patch.spec.ts` and its gate says merely "the `preview:patch` anchor is unchanged". The decisions entry's committed assertion (a `performance.measure` between the socket's mark and the next frame) is in no slice's Tests First block. That is not a slice-11 blocker — slice 11's own plan line is accurate — but it must be added to slice 14 before that slice runs, or the anchor moves into a slice that never proves it, which is the failure mode round 2 rejected in a different shape.

### Scores

| #   | Dimension                                  | Score | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Model and update purity (hard)             | **2** | `update.ts` `withMessage`/`fold`: `applyServerMessage` plus two derivations, no I/O, no clock, no DOM, no mutation of `model`; `store.ts` `applyServerMessage`/`applyPatch` clone the block `Map` and never write the input; `mount.test.ts` `withoutAmbient` makes `Date.now`, `document`, `sessionStorage`, `localStorage` throw around `initModel`/`withMessage`; `update.test.ts` proves parity with no host at all.                                                                                                                                                                                                                                                                                      |
| 2   | Commands for effects (hard)                | **2** | `mount.ts`'s `Received` returns `$.set(...)` with no Command and no inline call; the ported subtree issues no outbound effect of any kind (`gate.ts`, `main.ts`, `model.ts`, `update.ts`, `view/frame.ts` contain no send/fetch/clipboard/focus). Scored 2 by the letter (every outbound effect is a declared command — there are none), so it is a vacuous 2: the first slice that adds an outbound intent must start from a Command, not from this shape.                                                                                                                                                                                                                                                   |
| 3   | Streams for server push                    | **1** | The ported inbound edge is a message (`FrameMessage.Received`, `mount.ts`), and `drive` sends exactly one per session; nothing in the ported subtree reads `socket.ts`, so the 0 shape (a callback poking state) is absent. What is absent is the stream: `seam.ts` was deleted by decision, and the socket that will call `root.send` is slice 14's. (Letter-strictly a 0 is arguable — no stream exists — but 1 names the truth better: the model sees only messages.) Note this caps the dimension at 1 unless the inbound edge is later expressed as the framework's `Subscription`; the plan's slice-11 "Patterns to Follow" still tells the reader to use one, which is why this needs saying out loud. |
| 4   | No imperative mutation of rendered content | **1** | 4 escape hatches, all in `main.ts` (`mountPage`): `document.getElementById("effect-root")`, `document.getElementById("effect-notice")`, `notice.textContent = …`, `notice.hidden = false`. None touches the tree the view renders — the notice is dev-gate chrome beside the mount — and the frame itself is purely declarative (`view/frame.ts`). It is 1, not 2, because the infrastructure role and its enumerated list do not exist yet (slice 12), so the calls are contained but not listed or owned.                                                                                                                                                                                                   |
| 5   | Unstable-API containment                   | **2** | `mount.ts:1–2` and `view/frame.ts:1–2` carry `// @effect-diagnostics unstableApiUsage:off` with a one-line reason; the only other files (`update.ts`, `model.ts`, `gate.ts`, `main.ts`) import `effect` or local modules only, and no test imports `effect/ui`.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 6   | Readable decomposition                     | **2** | Each module owns one behaviour and is named for it: `update.ts` the fold, `model.ts` the derivation, `view/frame.ts` the frame, `mount.ts` the bridge (`Frame`/`mountFrame`/`drive`), `gate.ts` the predicate, `main.ts` the entry. Largest file is ~120 lines.                                                                                                                                                                                                                                                                                                                                                                                                                                               |

**Escape-hatch count for `src/client/effect/` (production sites only): 4** — two element reads and two writes in `main.ts`; zero on rendered content; a list is owed by slice 12.
**Hard zeros: none.** Dimensions 1 and 2 are both 2, so the hard-dimension gate passes; no `escalateToDesign`.

### Blockers

None.

### Nits (none blocking)

1. **Slice 14's plan text must carry the anchor**: add the socket edge (`root.send` + mark immediately after it returns) to slice 14's Implementation and the `performance.measure`-between-mark-and-next-frame assertion to its Tests First; replace "the `preview:patch` anchor is unchanged" with the placement claim the decisions entry committed to.
2. **Stale pattern bullet**: slice 11's "Patterns to Follow" still says `Subscription`/`Stream` for the inbound edge, which Round 5's decision contradicts. Either delete it or note that a `Subscription` emitting _messages_ is the streaming shape the port declined — otherwise slice 14 will read the bullet and re-invent the seam.
3. **`drive` still has no production caller**: `main.ts` mounts with `session: null` and never calls it; only `mount.test.ts` does. That is fine if slice 14 is the consumer, but if slice 14's socket edge calls `root.send` directly, `drive` (and `FrameRoot`'s re-drive contract) becomes dead code with a test — decide which of the two is the edge.
4. **`initPortModel` shares `emptyPreviewState`'s `blocks` Map and `order` array** by spread. Safe today only because `applyServerMessage` clones; one in-place mutation anywhere would leak across every model and the tests (which share the same singleton) would not see it. Either copy the two fields or say in the comment that the reducer's copy-on-write is the reason the sharing is safe.
5. **The reducer guard test is name-shaped**: it catches `const|function applyServerMessage` and `import … applyServerMessage` outside `update.ts`, so a hand-written fold called something else passes. A cheaper, stronger guard: assert that exactly one ported module imports `../store.ts`'s reducer, and that `withMessage` is the only export taking a `ServerMessage`.
6. **`document === model.document` only catches a stale document.** `session`, `cursor` and `exportProgress` messages all return a new `PreviewState`, so once the socket edge exists the frame re-folds and re-renders for changes it does not paint. Worth deciding in slice 14 whether the frame receives those at all.
7. Observation, not this slice's finding: `check:bundle` shows React at 115.6 KB against a recorded 114.5 (inside the 2 KB tolerance) and a 116.5 limit — 0.9 KB of headroom. Not a slice-11 issue; flagging it because slice 9's closure check now has very little slack.

### Verdict

**verdict: pass**

What would raise the lowest score: expressing the socket edge as one stream/subscription of messages (dimension 3, now 1) — or, if the port keeps the callback, recording in the final verdict that dimension 3 stands at 1 by design and why — and giving `main.ts`'s four notice calls a listed home in `infrastructure.ts` at slice 12 (dimension 4, now 1).

---

## Changes after this verdict

- **Nit 1**: slice 14's plan now carries the socket edge and the mark-placement test.
- **Nit 2**: slice 11's stale `Subscription`/`Stream` bullet says why the stream was
  declined, so slice 14 does not re-invent the seam.
- **Nit 4**: `initPortModel` builds fresh `order`/`blocks`, not the singleton's.
- **Nit 5**: the guard now asserts exactly one ported module imports the store's
  reducer and exactly one export takes a `ServerMessage`.

## Deviation from the plan: no seam module

The plan named `seam.ts`. It was written, reviewed twice, and deleted: it had no
consumer, and the component folded the same message a second time. `Renderer` runs
an update inside `root.send`, so the socket edge is a callback and the mark sits
right after the call — the React arm's order. Recorded in `decisions.md` round 5.

## Found by the gate, not by review

`entryKeyOf` stripped the last hyphen segment, so a vite hash containing a hyphen
(`effect-B-moB3E4.js`) produced the key `effect-B`, and `check:bundle` failed with
`effect: entry missing from the build`. The chunk's own rollup `name` is now the
key, `entryKeyOf` is the fallback, and two tests pin both paths.
