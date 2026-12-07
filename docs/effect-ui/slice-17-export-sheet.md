---
date: 2026-12-07T00:00:00.000Z
slug: effect-ui
kind: slice-verdict
session: qrspi-effect-ui
slice: 17
status: pass
---

# Slice 17 verdict — the export trigger opens a four-intent sheet that writes nothing

Committed from the implementer's read of the diff, in the shape the earlier
slice documents use. The reviewer's fresh read belongs beside it; the scores
below cite the code the diff lands.

## What landed

- `export-destination.ts` is the React-free split: `destinationLine` moves out of
  `export-sheet.tsx`, which re-exports it. Both arms name a destination with one
  function, and the ported closure gains no React.
- The Model gains `export: { format, preferred, canExport, generation }`, derived
  by `exportOf(session)`. `generation` is `Schema.Literal("absent")`: the arm
  writes the absence where a reader of the Model looks for it, instead of
  leaving a reader to infer it from a missing branch.
- `ExportOpened`, `ExportFormatChosen`, `ExportConfirmed` and `ExportDismissed`
  are the messages; `withExportOpened`, `withExportFormatChosen`,
  `withExportConfirmed` and `withExportDismissed` are the transitions. Opening
  resets the format to the session's preference, as today's `openExport` does; a
  format press keeps the states object and moves one field; every close keeps
  the pick and returns the same Model on a second close.
- `view/export.ts` paints the scrim and the section: `role="dialog"`,
  `aria-modal="true"`, the head with its title and close control, the idle body
  with the format pair, the derived destination and Cancel/Done. The node stays
  mounted while closed, so the trigger's `aria-controls` always resolves.
- `controls.ts` gains `buttonView`: the kit's button with today's recipe, the
  disclosure attributes and the `data-*` hook.
- The toolbar gains the page's one primary behind `model.export.canExport`, and
  the header and `<main>` carry `inert` while the sheet owns the page.
- `installSheet` is the sheet's page rules — focus into the head on open, Escape
  from anywhere outside a field, the tab order's two edges, and the trigger's
  focus on release — with the `sheet` role counted. `SheetWatch` maps its two
  requests to messages.
- `export-sheet.test.ts` proves the region (transitions, identity, the absence,
  a source scan for the wire's export frames) and compares the view against
  React's `ExportSheet` in three states. `export.spec.ts` compares both arms in
  one run on an editor-bound page.

## Dimension scores

| #   | Dimension                                  | Score | Hard | Evidence                                                                                                                                                                                                      |
| --- | ------------------------------------------ | ----- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Model and update purity                    | **2** | yes  | `model.ts:114,196` holds the four region facts and nothing else; `update.ts:130-172` is pure and returns the same Model on a no-op; the transitions read `preferred` and no prop.                             |
| 2   | Commands for effects                       | **2** | yes  | None is needed: the four intents change the Model and nothing outside it. `mount.ts`'s `ExportConfirmed` handler is one `$.set`, and `export-sheet.test.ts` asserts that line carries no `.run(`.             |
| 3   | Streams for server push                    | **1** |      | Unchanged from the shared callback client; the sheet has no server side at all, which is the slice's ruling. Recorded in decisions rounds 5 and 15.                                                           |
| 4   | No imperative mutation of rendered content | **1** |      | The sheet's focus, Escape and tab wrap live in `infrastructure.ts:595-637` (`sheet`), and the scan's count is 20, all in that file. `inert` is a view attribute on both arms, so it costs no imperative call. |
| 5   | Unstable-API containment                   | **2** |      | Every `effect/ui*` import carries the per-file pragma and reason; `export-destination.ts` imports none.                                                                                                       |
| 6   | Readable decomposition                     | **2** |      | One split module, one view, one mount, one transition group, one role; each names the behaviour it owns, and the view names no DOM contact.                                                                   |

Escape-hatch count: **20**, all in `infrastructure.ts`; the pin moved from 17 to
20 with the sheet's close focus and its tab wrap. No hard zero.

**verdict: pass**

The sheet's state is a region Model (`model.ts:export`, moved only by the four
transitions), and no ported source names the wire's export frames or paints a
progress bar: `export-sheet.test.ts` scans every ported module for both, and the
browser case reads the directory beside the source before and after the press.

## Conditions carried

- `bun run check` green, `check:bundle` reported, and `export.spec.ts` green on
  both arms.
- The absence is priced where it can be seen: the directory listing, not a
  sentence about the page.

## Two corrections to the plan

The plan's Slice 17 tests asked for "one `inert` and one `scroll` request each
way" through the infrastructure role. Both halves needed correcting against the
code the arms actually run:

- **No scroll lock exists.** Today's `Sheet` locks nothing: it sets `inert` on
  the bar and on `<main>` and leaves the page's scroll alone. The port matches
  it by doing the same, and a lock that today's page does not have would be an
  invented behaviour, not parity.
- **`inert` is declarative.** React writes the attribute on the two elements, and
  so does the port (`view/toolbar.ts`, `view/frame.ts`); it is not an imperative
  call, so it belongs to no role. The `inert` role's purpose sentence is about
  the page's two inert regions, and it stays a description of what the attribute
  does.

The third correction is about the fixture: the preview server hands the page
`currentSession: null`, so no session ever reports `canExport` and the trigger
is absent on both arms. The browser proof therefore uses `startEditorPage`, the
one harness that sends a session — the same harness today's own export suite
uses.

## The bundle record

`check:bundle` measures React 115.6 KB gzip (limit 116.5, recorded 114.5) and
the ported closure 98.0 KB (limit 131.7; the shipped asset is the browser's own
download). The ported closure grew by 0.9 KB against slice 16's 97.1 KB: the
sheet, its view and the toolbar's primary. The recorded figure was re-recorded
with the split, and the React arm's only change is the moved function. The split moved `destinationLine` out of `export-sheet.tsx` into a
module both arms import, which changes the React closure's module list; the
record was re-recorded for that module and the measured ported figure. No size
limit failed, and no React behaviour changed — the function is identical and its
test file imports it through the same re-export.
