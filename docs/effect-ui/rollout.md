---
date: 2026-12-07T13:40:00.000Z
slug: effect-ui
kind: rollout
session: qrspi-effect-ui
status: in-progress
plan: .qrspi/plans/20261206-effect-ui-v3.md
---

# The 1:1 rollout — from scope-selected port to drop-in replacement

The closing run answered the measured question: `inconclusive`, parity on the
six judged paths, no win. The pre-registered rule therefore leaves React
standing.

The human has chosen a different objective, recorded in round 10 of the grilling
record:
**the ported page becomes a 1:1 replacement for today's page, and React is
deleted only after parity is proven.** The justification is the bundle: 70.1 KB
gzip against 115.6 KB, and React used by no other package. The measured runtime
is parity, not a win, and this rollout does not claim otherwise.

## What "1:1" means here

A reader can do everything on the ported page that they can do today, and every
browser assertion in `e2e-a11y/` that names today's page either passes against
the ported page or is covered by a signed register entry.

`done` requires all of:

1. Every row of `e2e-a11y/` that names the page runs against `/effect/index.html`
   and passes, except entries the register holds.
2. The register is empty — both signed entries were paid by slice 15e, so the
   re-signed count is 0; every debt from
   `divergence-debts.md` is paid or re-signed.
3. The design scan reads the ported class spellings; `check:design` passes.
4. `check:effect` exists and runs the ported page's own suite plus one axe smoke.
5. The two arms' page-level facts match, read from both trees, for every region.
6. React is deleted in one commit, and `bun run check` is green on the ported
   page alone.

## The delta, by region

Counted from `system/chrome.tsx`, `toolbar.tsx`, `inspector.tsx`,
`export-sheet.tsx`, `system/controls.tsx`, `theme-sheets.ts`, `scroll.ts`,
`main.tsx`, the twelve `e2e-a11y/` specs and the two records.

### Toolbar (`mdv-toolbar`)

| what today's page has                                                               | port has | proof today                                  | owner |
| ----------------------------------------------------------------------------------- | -------- | -------------------------------------------- | ----- |
| identity group, `h1.preview-title`, `.preview-file-name`                            | yes      | `parity.spec.ts`                             | —     |
| `.mdv-toolbar__group.mdv-toolbar__actions`                                          | no       | `.mdv-toolbar .mdv-button--icon`             | 15    |
| dark-mode toggle, `[data-mode-icon]`, `aria-pressed`, persisted mode                | no       | `[data-mode-icon]`                           | 15    |
| line-numbers toggle, persisted flag                                                 | no       | `#preview-document[data-line-numbers]`       | 15    |
| issues toggle `[data-issues-toggle]`, count badge, `aria-controls="preview-issues"` | no       | `[data-issues-toggle]`                       | 15    |
| settings toggle `[data-inspector-toggle]`, `aria-controls="preview-panel"`          | no       | `#preview-panel`                             | 15    |
| export primary `[data-export-toggle]`, `aria-haspopup="dialog"`, `canExport` gate   | yes      | `export.spec.ts` (trigger read on both arms) | —     |
| status region `[aria-live="polite"]`                                                | yes      | `parity.spec.ts`                             | —     |

### Panels

| what today's page has                                                                | port has | proof today                                                   | owner |
| ------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------- | ----- |
| inspector `#preview-panel`, `data-state`, close, focus in/out, Escape, outside press | yes      | `chrome.spec.ts` (both arms, same fields)                     | —     |
| issues card `#preview-issues`, same panel recipe, reason list                        | yes      | `chrome.spec.ts`, `issues.test.ts`                            | —     |
| export sheet `#preview-export`, four intents, destination, scrim, inert              | yes      | `export.spec.ts` (open markup, three ways out, Done)          | —     |
| the sheet opens and closes with the connection, and the page scrolls again           | yes      | `reconnect.spec.ts`, `export.spec.ts` (overflow)              | —     |
| the sheet's generated file and its running bar                                       | yes      | `export-sheet.spec.ts` (the bar), `export.spec.ts` (the file) | —     |
| outline rail `.mdv-toc`, roving tab stop, one link per heading                       | yes      | `rail.spec.ts` (both arms, one run)                           | —     |

### Reading surface

| what today's page has                                                 | port has | proof today                                               | owner |
| --------------------------------------------------------------------- | -------- | --------------------------------------------------------- | ----- |
| block list: ids, order, text, mapper rules                            | yes      | `document.spec.ts`, `mapper.test.ts`                      | —     |
| heading copy-link control                                             | yes      | `document.spec.ts` (one per heading)                      | —     |
| code/table/diagram copy clusters                                      | yes      | `document.spec.ts` (attributes and press)                 | —     |
| image fallback placeholder                                            | yes      | `document.spec.ts` (nodes compared)                       | —     |
| markdown-link interception                                            | yes      | `document.spec.ts` (both pages hold still)                | —     |
| mention tooltip reveal (`data-shown`)                                 | yes      | `document.spec.ts` (four questions)                       | —     |
| scrollable fence: tab stop, `role="group"`, name, `data-mdv-scroll`   | yes      | `document.spec.ts` on `wide-fence.md`                     | —     |
| `data-line-numbers` on the surface                                    | yes      | `chrome.spec.ts` (read from today's page)                 | —     |
| shell width/font custom properties                                    | yes      | `document.spec.ts` on an editor page                      | —     |
| configured theme sheets (`link[data-slot]`)                           | yes      | `document.spec.ts` (slot by slot)                         | —     |
| status region and its `[role="alert"]` banners                        | yes      | `parity.spec.ts`, `reconnect.spec.ts`                     | —     |
| reconnect notice while the socket is down, cleared on the first frame | yes      | `reconnect.spec.ts` (both arms, one run)                  | —     |
| diagram regions                                                       | yes      | `diagrams.spec.ts`, `diagram-theming.spec.ts` (both arms) | —     |

### Behaviours no assertion names yet

These are on the page today and have no browser assertion, so the rollout must
add the assertion before it can claim parity:

- scroll-anchor restore after a patch (`useScrollAnchor`);
- cursor placement after an export-intent return (`useCursorPlacement`);
- runtime theme switching when a session changes mode;
- clipboard failure feedback in the status region;
- focus return after a sheet closes;
- ~~inspector focus-out dismissal~~ — asserted by `chrome.spec.ts`'s dismissal case.

## The sequence

| step | deliverable                                                                                                                               | gate                                          |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 15a  | message edge and model states: mode, line numbers, inspector, issues, export — **landed `7280aff`**                                       | unit test over `update`                       |
| 15b  | toolbar actions group and the four toggles — **landed `892ab57`**                                                                         | `chrome.test.ts`, `chrome.spec.ts`            |
| 15c  | view state and panel landed `c90c131`, `3e1d85c`; dropdowns landed `72aacbf`; dismissal landed `acbb8c7`                                  | a panel fidelity case, `chrome.spec.ts`       |
| 15d  | issues card, blocked by the shared dismissal — landed `2baa8ff`                                                                           | the same files                                |
| 15e  | register entries and debts — paid: `00f396e`, `1032323`, `6156e69`, `77f0f21`, `de6e549`, `2d9600a`, `d4e9a12`, `14263f0`; all seven paid | each assertion in its own suite               |
| 16   | outline rail with one roving tab stop — landed as `9bc84b5`                                                                               | `rail.spec.ts`                                |
| 17   | export sheet, four intents, inert, scroll lock, connection edges — **landed `cbcfbf2`, reviewed and fixed in `23cea14`**                  | `export.spec.ts`                              |
| 18   | `check:effect`, one axe smoke, every example file on both arms, and `preview:effect` — landed `b66f64b`, `ad5e716`, `8fa4916`             | `bun run check:effect`                        |
| 19   | the five open behaviours above, each with a new assertion                                                                                 | `behaviour.spec.ts`                           |
| 20   | React deleted; docs, contract and register updated                                                                                        | `bun run check`, `check:bundle`, `check:a11y` |

Order is fixed by the dependency: the panels need the message edge, the sheet
needs the export state, the rail needs the outline derivation the port already
imports, and the deletion needs everything else.

## The register, re-signed

The signed checkpoint allowed 2 exceptions. The rollout closed both by
implementation, so the register is empty, and slice 19 paid the two scope lines
(`diagram-region` and `export-generation`) instead of re-signing them: no ruling
stands outside the register for either feature.
That is a signature from the human, not an author's decision; it was requested in
the cleanup checklist and recorded in the grilling record.

## What 15b settled, and what blocks 15c

The toolbar is now the port's own module, and its fidelity is compared against
React's `DocumentToolbar` for three page states: same tags, same attributes,
same words. Two corrections came out of that work and belong to the record:

- the line-number attribute sits on `#preview-document`, where today's page and
  its stylesheet read it; the shell never carried it;
- `diagnostics.ts` reads `hast-tree.ts` directly, so counting the reasons a
  mention did not expand no longer drags React into the ported closure.

The export button was deferred to slice 17 with its sheet. A control that opens
nothing is a dead button, not parity, and the browser assertion for it belonged
with the sheet it opens — it landed there, and the button is now the toolbar's
one primary wherever the session reports a destination.

Slice 15c cannot start from the panel alone. Its controls edit a state the port
does not hold yet: `axes.ts` names the one write site, `applyView(view, root)`,
four attributes on the document element (`data-theme`, `data-color-mode`,
`data-width`, `data-scale`), and today's page calls it on boot and after each
change. So 15c starts with the view state — `pageTheme`, `colorMode`, `width`,
`scale` in the Model, a preset message, and one Command that runs `applyView` on
the document element and persists the two presets — and only then paints the
panel. The scheme toggle from 15a becomes real at that point, which is why
`data-color-mode` is not painted on the shell today: an attribute that claims a
scheme without applying one would be a lie the reader cannot see.

## 15c in two landings

The view state landed first (`c90c131`), because the panel's controls edit it. The
Model now holds what the page paints (`view`: the four axes) and what it
remembers (`slots`: one page theme per scheme), `states.mode` is gone, and the
entry runs the page's own boot rule instead of guessing from one attribute. The
write is a role, `root-axes`, in `infrastructure.ts`, and it delegates to today's
`applyView`, so both arms paint from one implementation. Two silent Commands
carry it, and neither is issued when the transition returned the same Model.

The panel's frame and its Reading group landed second (`h` below). Two things
came out of it and belong here:

- the panel is a dialog that is `hidden`, not unmounted, so the trigger's
  `aria-controls` relation survives every render;
- ids differ between the arms by construction. React generates one per `useId()`
  and the port names its own, so `panel.test.ts` renumbers ids in both trees
  before comparing, and a reference to an id no element carries still fails.

The React arm's own label and glyph tables moved to `presets.ts` so both arms
read one spelling. That module is inside the React entry's closure, so
`entry-closures.json` was re-recorded (`--record`): the React size did not move
(115.6 KB gzip), and the ported entry now records 82.1 KB after the boot-rule and
panel pull-in, up from 70.1. The growth is the slice's own work — `boot.ts`,
`display.ts`, the panel, the two controls and the tables — not a dependency.

Both halves are now landed: the Appearance group's two dropdowns with the
listbox's ids, keyboard model and placement (`72aacbf`), and the one dismissal
the panel, both lists and the issues card share — focus in on open, focus back to
the trigger, Escape, outside press, focus-out (`acbb8c7`, `2baa8ff`).

## Spot check after rollouts 15–17

The verdict run measured `e4ef36d`, before the chrome, rail and sheet landed. A
raw spot check on the committed build (`07c4bcb`) re-measured the chrome-heavy
fixture with both arms in one run, `kitchen-sink`, 256 windows, both conditions.
It is not a rescoring: the pre-registered rule already decided, and
`verdict:arms` was not run.

| path              | condition   | React median ± MAD | port median ± MAD | ratio |
| ----------------- | ----------- | ------------------ | ----------------- | ----- |
| first-block-paint | unthrottled | 66.80 ± 3.35       | 66.65 ± 3.40      | 1.00  |
| first-block-paint | 4× CPU      | 146.95 ± 12.35     | 139.55 ± 10.95    | 0.95  |
| gesture-latency   | unthrottled | 35.95 ± 3.60       | 35.70 ± 4.20      | 0.99  |
| gesture-latency   | 4× CPU      | 56.65 ± 10.25      | 56.00 ± 12.40     | 0.99  |
| scroll-p95        | both        | 16.80              | 16.80             | 1.00  |

React's own medians moved by 0.35 ms at most against the committed run
(67.00 → 66.80, 147.30 → 146.95), so the machine was in a comparable state and
the pair is directly readable. Every difference is inside one MAD; the
first-block-paint guard (React × 1.10 = 161.6 ms at 4× CPU) clears by 22 ms.

So the three slices cost nothing measurable, and the throttled first-block-paint
is 7 ms lower than React's rather than higher. `pinned-document` did not finish
inside the run's budget — 256 windows is about 27 minutes per fixture on this
machine — and its heap path is document-bound (identical to the byte in the
verdict run), so it was left unmeasured rather than reported from an assumption.

## The deletion gate, measured

Deleting React means the shipped page must pass the suite that describes it.
Today's `e2e-a11y` was run against the ported entry — the built page swapped in
as the default for the run, `dist/` only, restored afterwards — with a 15 s
per-test timeout so the failures fail instead of waiting out 180 s:

| suite target    | result                             |
| --------------- | ---------------------------------- |
| React's page    | 131 passed (1.4 min)               |
| the ported page | **87 passed, 44 failed** (9.1 min) |

The 44 rows, grouped, and what each group is:

| rows | group                                                    | what it is                                                                                              |
| ---- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 19   | `diagrams.spec` 13, `diagram-theming.spec` 6             | the then-ruled-out `diagram-region` line, paid by slice 19: today's page drew SVG, the port did not yet |
| 3    | `export-sheet.spec` 2, `export-comparison.spec` 1        | the then-ruled-out `export-generation` line, paid by slice 19: no file, no download, no print then      |
| 7    | `scroll-sync.spec`                                       | cursor placement and the editor's scroll protocol                                                       |
| 7    | `a11y.spec` 4, `design-system.spec` 2, `contrast.spec` 1 | chrome a11y metadata, focus rings, composed colours                                                     |
| 4    | `themes.spec` 2, `session-display.spec` 2                | a session frame's theme change does not repaint                                                         |
| 2    | `scroll.spec` 1, `restore.spec` 1                        | the scroll anchor and the restore handshake                                                             |
| 2    | `reconnect.spec` 1, `issues.spec` 1                      | recovery after a restart, the issues action                                                             |

**22 of the 44 are the two features the plan ruled out of scope**; the other 22
are behaviour gaps, and they were the gate for the deletion. That run's target —
109 of 131, everything but the diagram and export rows — was overtaken by slice
19, which built both features instead of excusing them.

One gap is diagnosed to the assertion: with the ported page served, a session
frame that changes the configured page theme leaves `html[data-theme]` at
`mdv-dark` where today's page writes `catppuccin-mocha`. The port writes the axes
on a reader's pick and at boot, and today's page re-derives them on every
session; that single omission is four rows.

## The deletion gate, green

The two features the plan had ruled out — the diagram region and the export
sheet's generation — were asked for instead of recorded, and so was the
design-system page at `?specimen`. `bun run check:a11y:port` measured the same
suite again after slice 19:

| suite target    | result                   |
| --------------- | ------------------------ |
| React's page    | 131 passed (1.4 min)     |
| the ported page | **131 passed** (1.3 min) |

The 23 rows the previous measurement counted red are all paid:

| rows | group                                             | what paid it                                                                                                                |
| ---- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 19   | `diagrams.spec` 13, `diagram-theming.spec` 6      | one draw per covered region, keyed by the block's hash, after the paint barrier and through the shared engine and sanitiser |
| 3    | `export-sheet.spec` 2, `export-comparison.spec` 1 | `StartExport` and `CancelExport` send the page's own frames; the sheet runs a bar and the result closes and names the file  |
| 1    | `design-system.spec` 1                            | `?specimen` mounted as an Effect UI page from the port's own recipes                                                        |

The specimen's own measurement, printed by the row: `specimen 1152px, type
34/16/11px, 11 styles` — the same column, the same scale and the same eleven type
styles the React page showed.

Two arrangements had to move with the page. The measurement script's gate flag now
joins the query a row asked for instead of replacing it, so `?specimen` reaches
the ported specimen page; the address is still cleaned on `DOMContentLoaded`, so
the rows that read `location.href` are unaffected. And the funnel's per-file
record was regenerated (`FIXTURES_RECORD=1`): both arms now draw the same
regions and print the same renderer sentences, so
`render-fidelity/diagrams-translations.md` stopped being a declared difference,
and the two scope lines in `divergence-debts.md` are paid rather than excused.

### After the review

The review's findings moved four things, all recorded in rounds 26 and 27 of the
grilling record. The specimen page now works where today's page works: its rail lands a
section, its lists open, move, choose and close, a choice returns focus to its
trigger, the mode toggle is in both rows, the inspector card paints its
Appearance group with the real Page theme list, and the export section shows the
failure banner beside the success one. `Switch` joined the port's controls, and
the Configuration section, the forced button states and the task checkbox came
with it. The review surface is also no longer behind the arm gate, because
today's page serves `?specimen` with no flag. The measurement script's flag now
joins the query a row asked for, and `check-effect.test.ts` pins it.
`e2e-effect/specimen.spec.ts` is the new evidence for the page itself: four
cases over the address, the scale, the rail and the lists.

The specimen still measures `specimen 1152px, type 34/16/11px, 11 styles`: the
same column and the same eleven text styles as the page it replaces.

The closures were re-recorded with `bun run check:bundle -- --record`: the React
entry lists `diagram/paint.ts` after the split and keeps its fixed 114.5 KB budget
(limit 116.5, measured 115.7), and the effect entry's record moved 98.3 → 106.7 KB
(limit 131.7) with the specimen's view and the diagram watch. `bun run
check:bundle` now exits 0.
