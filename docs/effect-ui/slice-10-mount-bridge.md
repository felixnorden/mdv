---
date: 2026-12-06T19:20:00.000Z
slug: effect-ui
kind: slice-verdict
session: qrspi-effect-ui
slice: 10
status: pass
---

# Slice 10 verdict — the mount and Model bridge

Committed verbatim from the reviewer. Round 1 returned `rework` (one blocker: every
other build path deleted the ported artifact and the build probe could not see
it). Round 2 returned `pass`, with hard dimensions 1 and 2 both at 2.

## Round 2 review — the mount and Model bridge

### Round-1 blockers

**A — fixed, with one path left behind.** `build:client` runs both passes; `build`, `check:a11y`, `bench:browser` route through it; `check-bundle` now builds twice into one temp dir; `clientPaths` resolves `viteEffectConfig` + `clientEffectIndex`; `buildClient`/`buildClientQuietly` run both passes; all three `ensureClientBuild` sites (export, preview/dev, editor) probe `page && ported` (`packages/app/src/main.ts:193-229`, `:273-285`, `:497-509`); the two-input `rollupOptions` is gone from `vite.config.ts` and `vite.effect.config.ts` is its own pass with `emptyOutDir: false`. The React-only-counts-as-complete failure is closed. One build path is _not_ routed through the script: `packages/app/e2e-arms/measure.ts:buildClient()` still shells `bun x vite build` (React config only), which wipes `dist/client/effect`. That no longer produces a silent 404 — the widened probe makes the spawned server rebuild both — but it is the odd path out and it injects a surprise double build into a measurement run (nit below).

**B — fixed.** The packet carries concrete results for all five commands (5 / 15 / 1 / exit 0 / rebuild), not a claim.

**C — implemented and tested, with a stale doc comment.** `FrameMessage.SessionChanged({ session: Schema.Any })` is real API (`$.evolve`, record-form `update` with `($, member)` are both documented in `node_modules/effect/dist/ui/Component.d.ts:2751-2760`, and the room/note examples); `drive` only calls `root.send`; the test asserts one mount, `sent == [SessionChanged]`, `props == []`, no container writes.

**D — fixed.** The document-frame row quotes `expect(overlap.width).toBeGreaterThan(0)`, a matcher that exists in `e2e-a11y/design-system.spec.ts`; `src/client/effect/main.ts` has no pragma. All 14 contract rows were checked by hand against their named suites and every selector and assertion string is present. The pragma still in `packages/app/src/main.ts:2` is _not_ spurious — that file imports `Digest`/`SecureRandom` from `effect/crypto`, which are `@stability unstable`.

### Dimensions

| #   | Dimension                                  | Score | Evidence                                                                                                                                                                                                                                                                                                |
| --- | ------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Model and update purity — **hard**         | **2** | `model.ts:appearanceOf/identityOf/initModel` are reads of the two props only; `mount.test.ts` runs them twice under `withoutAmbient` (throwing `Date.now`, `document`, `localStorage`, `sessionStorage`); `update` is one `$.evolve` over pure derivations, no I/O, no ambient read, no input mutation. |
| 2   | Commands for effects — **hard**            | **2** | Nothing leaves the component this slice: `drive` → `root.send(message)` (`mount.ts`), the view sends nothing, no effect is fired from a handler or the transition.                                                                                                                                      |
| 3   | Streams for server push                    | **0** | Absent: no socket, no `Subscription`, no stream anywhere in `src/client/effect/`; `main.ts` mounts once from `window.__mdvAppearance`. Advisory, expected to rise in the socket slice.                                                                                                                  |
| 4   | No imperative mutation of rendered content | **2** | The frame/view issues none (`view/frame.ts` has no DOM call); the four entry sites are the container lookup and the fail-closed notice, which no view can express. Count below.                                                                                                                         |
| 5   | Unstable-API containment                   | **2** | Only `mount.ts:1-2` and `view/frame.ts:1-2` import `effect/ui`, each with the pragma **and** a one-line reason; `model.ts`/`gate.ts`/`main.ts` import only stable `effect`; `mount.test.ts` imports the boundary, not the library.                                                                      |
| 6   | Readable decomposition                     | **2** | `view/frame.ts` is ~50 lines and owns the shell alone; `model.ts` the derivation, `mount.ts` the bridge; names are behavioural (`mountFrame`, `drive`, `appearanceOf`), no omnibus view.                                                                                                                |

**Hard dimension 1 now reaches 2 given C**: yes. The transition is `(Model, message)` — the session travels in the payload, no `setProps`, no props churn, no ambient read — which is exactly what the 2 anchor asks. Caveat: the anchor's last clause, "the transition is tested without a host", is only _half_ met — `initModel` is tested host-free, but no test ever runs `update`; the drive test stubs the root, so it proves the message is sent, never that the model changes. I score 2 on purity and flag the missing transition test as a nit.

**Hard zero**: none. Dimension 3's 0 is advisory only (first 0 in that dimension, no escalation).

### Escape hatches (ported subtree, `src/client/effect/`)

6 sites, **none new in this slice**, none touching the frame's rendered tree:

1. `main.ts:26` — `document.getElementById("effect-root")` (container lookup)
2. `main.ts:27` — `document.getElementById("effect-notice")` (notice lookup)
3. `main.ts:31` — `notice.textContent = text` (fail-closed message the view cannot express)
4. `main.ts:32` — `notice.hidden = false` (same notice)
5. `gate.ts:mountEmptyRegion` — `ownerDocument.createElement("main")` + `container.append` (now reachable only from `gate.test.ts`; the page mounts the frame instead)
6. `mount.test.ts:containerDouble` — `replaceChildren`/`append`/`textContent` (test recorder only)

The frame and the Model issue none, so the count does not rise this slice.

### Blocking defects

None.

### Nits

1. **`mount.ts` header contradicts C.** The file doc still says "A session change calls `setProps` on that root, never a second mount" — the exact behaviour round 2 removed. The code and the test are right; the comment now teaches the opposite. Since C is this round's headline change, fix it in the same edit.
2. **Plan/spec drift on C.** `.qrspi/plans/…:1395` still specifies `assert: one mount call, one setProps` and `drive(root, { session: next })`; the implementation asserts _zero_ `setProps` and takes a full `FrameProps`. Amend the plan line (or record it in `decisions.md`) or the next reviewer will read the slice as failing its own red test.
3. **`drive(root, props: FrameProps)` uses only `props.session`.** The signature advertises a prop re-drive (seed included) and silently drops the seed; `drive(root, session)` or `drive(root, message)` would say what it does.
4. **`update` has no host-free test.** `identityOf({ seed: null, session })` in `update` fabricates a props object; one assertion that `SessionChanged` yields `heading`/`fileName` would pin the transition and the fabricated argument.
5. **`measure.ts:buildClient` still runs `bun x vite build` alone** (`packages/app/e2e-arms/measure.ts`). Route it through `bun run build:client`; it is the last build path that deletes `dist/client/effect`, and today it forces an unplanned rebuild inside the measured run.
6. **`check:bundle` React figure moved.** Packet: `react (index): 115.6 KB (limit 116.5, recorded 114.5)` — inside the 2 KB tolerance and the module closure is verifiably unchanged, but the packet's "closure unchanged" is true of the _closure list_, not the bytes; the +1.1 KB is unexplained by any React source change and undercuts the comment in `vite.effect.config.ts` that the split keeps the React page byte-identical.
7. **Contract transcription is file-scoped, not statement-scoped.** `contractEntries` checks the selector and the assertion each appear _somewhere_ in the named file, so a future row could pair a selector from one test with a matcher from another. The document-frame row's `overlap.width` matcher is genuinely about `.preview-document`, so D holds — but the test permits looser rows than it claims.
8. **`e2e-effect/frame.spec.ts` is weaker than it reads**: `toBeHidden()` passes when `#effect-notice` is absent, so the "the gate stayed closed" check would not notice a missing notice node. `toHaveCount(1)` + hidden would.
9. **`gate.ts:mountEmptyRegion` is now production code with a test-only caller.** It survives as an unlisted imperative DOM site; either delete it with slice 9's proof or comment why it stays.
10. Minor: `mount.ts:FramePropsSchema.session = Schema.Any` makes the message payload `any`, so a malformed `SessionChanged` is accepted silently — acceptable given the wire decoder, but it is the one place the "message is data" claim is untyped.

Also verified and sound, for the record: `serveStatic` applies `seedHtml` to _any_ `index.html`, so the ported page does get a configured seed (the seed branch is live, not dead), and `index.html`'s inline `window.__mdvAppearance` runs before the injected `prepaint()` snippet appended to `<head>`, so the pre-paint read sees the seed.

verdict: pass

---

## Changes after this verdict

- **Nit 1**: the `mount.ts` header now says the session sends one message; it no
  longer claims `setProps`.
- **Nit 2**: the plan's slice-10 test line reads `drive(root, next.session)` and
  "one message, zero `setProps`", with the revision noted.
- **Nit 3**: `drive` takes the session, not a props bundle.
- **Nit 4**: `sessionFields` in `model.ts` is the transition's pure core, and
  `mount.test.ts` proves it host-free (six tests now).
- **Nit 5**: `measure.ts` builds through `bun run build:client`, so it no longer
  deletes the ported artifact.
- **Nit 8**: the spec asserts the notice exists and is hidden.
- **Nit 9**: `mountEmptyRegion` is deleted; the browser spec carries the
  "zero blocks" claim.

## Deviation from the plan: two build passes, not one

The plan said one build with two html inputs. That build measured the React
page at 121.1 KB gzip, up from 115.6: rollup hoisted the modules both pages use
into a shared chunk, and the React page fetched the ported code's share. The
React arm must stay byte-identical for the comparison, so the build became two
passes — `vite.config.ts` unchanged for React, `vite.effect.config.ts` for the
ported page, one output directory, `emptyOutDir: false` on the second. The
React page measures 115.6 KB again with an unchanged closure. Recorded in
`decisions.md` round 4.
