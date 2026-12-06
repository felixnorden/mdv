---
date: 2026-12-06T22:55:00.000Z
slug: effect-ui
kind: slice-verdict
session: qrspi-effect-ui
slice: 12
status: pass
---

# Slice 12 verdict — controls, the imperative-DOM role, core-path parity

Committed verbatim from the reviewer, round 3. Round 1 returned `rework` with
five defects; round 2 returned `rework` on two of them. Round 3 closed both.

## Round 3 review

### Scope note

The packet gives three source files (`core-complete.ts`, `parity.spec.ts`,
`infrastructure.ts`), the plan's amended acceptance bullet, and gate output.
Dimensions whose source is not in the packet (the transition, commands, socket,
the adapter boundary) are marked **n/e** (not evidenced here) rather than
guessed; the round-2 verdict presumably holds for them. Everything below is
anchored to what the packet actually shows.

### 1. Is B4 closed?

**Yes, on the source.** Both halves of the test the round-2 blocker implied now hold.

**`complete` can be false.** `coreComplete` is no longer unconditional:

```ts
export const coreComplete = (facts: CoreFacts): CoreState => {
  if (!facts.shell || !facts.surface) return { complete: false, surfaces: [] };
  return { complete: true, surfaces: surfacesLanded(facts) };
};
```

`CoreFacts` now carries `shell` and `surface`, and `complete` is literally `facts.shell && facts.surface`. So a page with no shell or no reading surface yields `{complete:false, surfaces:[]}`. That is the structural fact that was caller-asserted before; it is now derived.

**The parity facts come from the page.** `factsAt` reads them through `page.evaluate` against the ported DOM:

- `shell` ← `ported.shellClass !== null` ← `attr(".preview-shell","class")`
- `surface` ← `ported.surfaceId !== null` ← `attr("#preview-document","id")`
- `blocks` ← `document.querySelectorAll("#preview-document [data-block-id]").length`
- `rail` ← `document.querySelector(".mdv-toc") !== null`
- `chrome` ← `ported.inspector` ← `document.querySelector(".mdv-inspector, #preview-panel") !== null`
- `exportSheet` ← `document.querySelector(".mdv-export, #preview-export") !== null`

None of the six is a hard-coded `false`/`true` at the assertion site. B4's "three of four facts were caller-supplied" is gone.

Two caveats, neither a blocker:

- The unit test that is said to pin the `complete:false` branch is **not in the packet**, so I can verify the behaviour from the source but not the pin itself. `toEqual({ complete: true, surfaces: [] })` in the parity spec only exercises the _true_ branch — the false branch lives entirely in the unseen unit test.
- `shell`/`surface` are existence checks, not containment checks. `surface`'s doc says "exists _inside it_," but `#preview-document` existing anywhere would pass; only `blocks` is containment-correct (`#preview-document [data-block-id]`). Minor.

### 2. Plan amendment vs. dimension 4 — is `gate-chrome` still a misrepresentation?

The amendment fixes the **disclosure** problem: the list now names all six (`focus, scroll, inert, theme-link, clipboard` + `gate-chrome`) and states why gate-chrome is special. The "list would have been a fiction" defect is resolved — the list now matches the code.

But "marked out of the rubric" is a claim the rubric does not grant. Dimension 4's score-2 requires that every imperative call _"touches only focus, scroll, link elements or clipboard,"_ and the reviewer _"counts the escape hatches."_ `gate-chrome`'s concrete implementation is:

```ts
export const showNotice = (notice, text) => {
  if (notice === null) return;
  notice.textContent = text; // text write
  notice.hidden = false; // attribute write
};
```

That is a `textContent` write and a `hidden` attribute write on a non-link element — exactly score-1's "one reaches into rendered content (text, attributes, children)." So:

- **Scored honestly, dimension 4 = 1**, not 2.
- Marking gate-chrome "out of the rubric" is honest about _what exists_, but if it is used to keep dimension 4 at 2 it **is** a misrepresentation — the rubric gives no such exemption. The legitimate defences are narrower: the notice node is not view-produced content (no view exists), so it isn't "rendered content patched by hand" and does not trip the score-0 clause; but the score-2 target list still excludes it, so it caps at 1.
- To legitimately reach 2: express the fail-closed notice without a hand text/attribute write (template it into the gate's static markup), or amend the rubric to name a "fail-closed notice / pre-view chrome" allowance. Absent that, the plan's phrasing should say dimension 4 is **1**, not gloss it as out-of-rubric.

### 3. Dimension scores (hard marked)

| #   | Dimension                                  | Score   | Hard     | Evidence                                                                                                                                                                                                                                                                                                                         |
| --- | ------------------------------------------ | ------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Model/update purity                        | **2**   | **HARD** | `core-complete.ts`: `surfacesLanded`, `coreComplete`, `selectedSurface` are pure functions of `facts`; no I/O, DOM, clock, randomness. (The message-transition itself isn't in the packet — confirm no regression in the full subtree.)                                                                                          |
| 2   | Commands for effects                       | **n/e** | **HARD** | No transition or view handler in the packet. Caveat to confirm in full subtree: `byId`/`showNotice` are called from the _entry_ (gate bootstrap), outside any transition/command — defensible as out-of-component, but confirm it isn't a component firing an effect inline (that would cap 2 at 1). No hard-zero evidence here. |
| 3   | Streams for server push                    | **n/e** |          | Not in packet.                                                                                                                                                                                                                                                                                                                   |
| 4   | No imperative mutation of rendered content | **1**   |          | `infrastructure.ts` `showNotice`: `notice.textContent =` (text) and `notice.hidden =` (attribute). Listed and contained, but touches text/attributes, not focus/scroll/link/clipboard — score-1 descriptor. See §2.                                                                                                              |
| 5   | Unstable-API containment                   | **n/e** |          | No imports shown in the packet.                                                                                                                                                                                                                                                                                                  |
| 6   | Readable decomposition                     | **2**   |          | `core-complete.ts` and `infrastructure.ts` are each one small, single-purpose module named for behaviour; largest is well under a screen. (Partial subtree only.)                                                                                                                                                                |

**Dimension 4 detail:** present, listed, contained in one module (would be 2 on containment alone) but demoted to **1** by the `showNotice` text/attribute write. Advisory, so it does not fail the gate. It is the score to raise first (§2 gives the two routes).

### 4. Escape-hatch count

**Declared roles: 6** (`infrastructureItems()`): `focus`, `scroll`, `inert`, `theme-link`, `clipboard` (rubric-sanctioned) + `gate-chrome` (out-of-rubric).

**Concrete sites visible in the packet's `infrastructure.ts` — 3:**

1. `byId` — `doc.getElementById(id)` (lookup; not a content edit).
2. `showNotice` — `notice.textContent = text` (text write) ← demotes dimension 4.
3. `showNotice` — `notice.hidden = false` (attribute write) ← demotes dimension 4.

**Discrepancy to verify (nit):** the file implements only `byId` + `showNotice`; the other five roles are enumerated but have **no call sites in this file**, yet the docstring says "the calls that exist today" and "Each is one behaviour…". Either (a) those five are implemented elsewhere — which contradicts "the one module… contacts the document directly" and would be a dimension-4 containment break (and would be caught by `imperativeCalls`, so unlikely given green gates), or (b) they are not yet implemented and the docstring overstates. Reconcile the wording or point to the sites.

### 5. Hard zero / blockers / nits / verdict

**Hard zero:** none evidenced. Dimension 1 (hard) is clean in the packet; dimension 2 (hard) has no zero signal, only a confirm-in-subtree item.

**Blockers:** none remaining. B4 is closed at source; the six-vs-five role list is now disclosed.

**Nits:**

1. Include the unit test that pins `complete:false` — the parity spec only proves the `complete:true` path.
2. "Out of the rubric" overstates dimension-4 cleanliness — score it 1, or amend the rubric to name the fail-closed notice.
3. `infrastructure.ts` docstring "calls that exist today" vs. only `byId`/`showNotice` actually present (§4).
4. `imperativeCalls` semantics worth pinning in its consumer: confirm it excludes `infrastructure.ts` and spec files (specs run `document.querySelector` inside `page.evaluate`), and define whether "count" is distinct lines or hit-per-pattern (a line matching N patterns yields N hits → inflation risk).
5. `surface` fact is existence-only, not containment-in-shell (doc says "inside it").
6. Contextual: react bundle is 115.6 KB against a 116.5 KB limit (~0.9 KB headroom) — not this slice's doing, but tight.

**verdict: pass** — B4 is closed (complete can be false; parity facts read from the ported tree), the role list no longer hides a sixth imperative path, and no hard dimension is at zero. Record **dimension 4 = 1** (the `showNotice` text/attribute write) as advisory and fix nit 2's framing before the final aggregation.

---

## Changes after this verdict

- **Nit 2**: the plan's slice-12 bullet now says dimension 4 stands at 1 until the
  notice is templated into the gate's static markup, instead of calling
  `gate-chrome` out of the rubric.
- **Nit 3**: `infrastructureItems`' docstring says the five rubric roles have no
  call yet and `gate-chrome` is the only one implemented.
- **Nit 4**: the scan's docstring states one hit per matching line and pattern.

Dimension 4 is 1 for this slice, recorded here. It reaches 2 when the notice is
served as markup and the gate performs no write.

## Deviations from the plan

- **Six roles, not five**: `gate-chrome` is the one role implemented today; the
  plan's slice-12 test said the list is exactly the five rubric roles, and a list
  of five would have been fiction. Amended in the plan.
- **Test host, not a double**: the plan said "the control vocabulary double" for
  the unit tests; the tests mount the real `h` on `effect/ui/testing`'s
  `TestHost`, which proves what the browser renders.
- **Two register entries, one cause**: `heading-until-session` and
  `file-name-until-session` share the missing socket edge but differ in selector
  and assertion, which is the register's unit.
