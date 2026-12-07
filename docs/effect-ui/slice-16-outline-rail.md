---
date: 2026-12-07T00:00:00.000Z
slug: effect-ui
kind: slice-verdict
session: qrspi-effect-ui
slice: 16
status: pass
---

# Slice 16 verdict — the outline rail paints one roving tab stop from the shared derivation

Committed from the implementer's read of the diff, in the shape the earlier
slice documents use. The reviewer's fresh read belongs beside it; the scores
below cite the code the diff lands.

## What landed

- The React-free split (`outline-live.ts`) moves the live measurement out of the
  hook: `READING_LINE`, the heading-top reader, `activeFromLayout`, `watchOutline`
  and `scrollToHeading`. `outline.ts` is now a thin hook over `watchOutline` and
  re-exports the same names, so `app.tsx` is unchanged and both arms measure
  once.
- `view/outline.ts` paints today's `nav.mdv-toc` attribute for attribute:
  the hidden eyebrow with `ListIcon`, one `li > a.mdv-toc__link` per derived
  heading, `aria-current="location"` on the reading line, `data-level`, and one
  `tabindex="0"` on `focusedId ?? activeId ?? entries[0].id`. Fewer than two
  rows paints nothing.
- The Model holds `rail: { active, focused }` and nothing else about the
  outline; `states.outline` is deleted, so a stored copy cannot disagree with
  the rows the frame derives.
- `RailKeyPressed`, `RailFocused`, `RailActive` and `RailNavigated` are the
  messages. The update reproduces today's arithmetic (`from = max(0, index of
  focused)`, `ArrowDown min(from + 1, last)`, `ArrowUp max(from - 1, 0)`,
  `Home 0`, `End last`) and returns the same Model when nothing moved.
- `FocusRailRow{index}` and `ScrollHeading{id, smooth}` are the Commands.
  `RailKeyPressed` issues the focus move only when the identity moved, and a
  row's own `RailFocused` repeats the id it already holds, so the command's
  focus is a no-op render.
- `rail-keys` and `rail-active` join the infrastructure role list; `installRailKeys`,
  `watchRailActive`, `railElement` and `focusRailRow` keep every DOM contact in
  `infrastructure.ts`, and `RailWatch` maps its requests to messages.
- `view/frame.ts` derives the rows once with `outlineOf(document.order, document.blocks)`,
  paints the rail between the cards and `<main>`, and sets `data-outline` from
  `entries.length >= 2`.
- `rail.spec.ts` compares both arms in one run on `kitchen-sink.md` and on the
  one-heading `wide-fence.md`; `parity.spec.ts` now names the rail and compares
  the shell's `data-outline`.

## Dimension scores

| #   | Dimension                                  | Score | Hard | Evidence                                                                                                                                                                                                                                       |
| --- | ------------------------------------------ | ----- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Model and update purity                    | **2** | yes  | `model.ts:84,144,217` holds only the two rail ids; `update.ts:251-291` is pure over `outlineOf`, returns the same Model on a no-op, and `outline-rail.test.ts` runs `withRailKey` under a `document`/storage guard that throws.                |
| 2   | Commands for effects                       | **2** | yes  | `commands.ts:135-153` declares `FocusRailRow` and `ScrollHeading`; `mount.ts:191-207` issues them from the transition, and `view/outline.ts`/`installRailKeys` only emit requests and messages.                                                |
| 3   | Streams for server push                    | **1** |      | The socket is unchanged from the shared callback client; rail measurement enters as `RailActive`/`RailFocused` messages. Recorded in decisions round 5.                                                                                        |
| 4   | No imperative mutation of rendered content | **1** |      | The rail queries and focuses through `infrastructure.ts:560-620` (`rail-keys`, `focus`, `scroll`); the scan's count is 17, all in `infrastructure.ts`. The heading scroll reuses today's `scrollToHeading`, as `root-axes` reuses `applyView`. |
| 5   | Unstable-API containment                   | **2** |      | Every `effect/ui*` import carries the per-file pragma and reason; the split module and `outline-live.ts` import none.                                                                                                                          |
| 6   | Readable decomposition                     | **2** |      | One moved live-measurement module, one rail view, one mount, one transition group, one role pair; each names the behaviour it owns.                                                                                                            |

Escape-hatch count: **17**, all in `infrastructure.ts`; the pin moved from 16 to
17 with the rail row's focus call. No hard zero.

**verdict: pass**

The focused identity lives in the Model (`model.ts:rail`, moved only by
`withRailFocused`/`withRailKey`) and the rail's source has no direct scroll call:
the row asks for the heading with a `navigate` request, and `ScrollHeading` is
the only caller of `scrollToHeading`.

## Conditions carried

- `bun run check` green, `check:bundle` reported, and `rail.spec.ts` green on
  both arms.
- The `data-outline` attribute is compared against today's value, not merely
  present.

## The bundle record

`check:bundle` measures React 115.6 KB gzip (limit 116.5, recorded 114.5) and
the ported closure 97.1 KB (limit 131.7; the shipped asset is 99.40 kB gzip,
because the gate re-gzips the closure the entry reaches). The React-free split adds
`outline-live.ts` to the React closure, which is the one module the gate names
as moved; the record was re-recorded for that module and the measured ported
figure. No size limit failed, and the React source is unchanged — the split only
moves the live measurement out of the hook.
