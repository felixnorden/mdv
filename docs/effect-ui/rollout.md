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
six judged paths, no win (`docs/effect-ui/verdict.md`). The pre-registered rule
therefore leaves React standing.

The human has chosen a different objective, recorded in `decisions.md` round 10:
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
2. The register is at most the re-signed count; every debt from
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

| what today's page has                                                               | port has | proof today                            | owner |
| ----------------------------------------------------------------------------------- | -------- | -------------------------------------- | ----- |
| identity group, `h1.preview-title`, `.preview-file-name`                            | yes      | `parity.spec.ts`                       | —     |
| `.mdv-toolbar__group.mdv-toolbar__actions`                                          | no       | `.mdv-toolbar .mdv-button--icon`       | 15    |
| dark-mode toggle, `[data-mode-icon]`, `aria-pressed`, persisted mode                | no       | `[data-mode-icon]`                     | 15    |
| line-numbers toggle, persisted flag                                                 | no       | `#preview-document[data-line-numbers]` | 15    |
| issues toggle `[data-issues-toggle]`, count badge, `aria-controls="preview-issues"` | no       | `[data-issues-toggle]`                 | 15    |
| settings toggle `[data-inspector-toggle]`, `aria-controls="preview-panel"`          | no       | `#preview-panel`                       | 15    |
| export primary `[data-export-toggle]`, `aria-haspopup="dialog"`, `canExport` gate   | no       | `#preview-export`                      | 17    |
| status region `[aria-live="polite"]`                                                | yes      | `parity.spec.ts`                       | —     |

### Panels

| what today's page has                                                                 | port has | proof today                      | owner |
| ------------------------------------------------------------------------------------- | -------- | -------------------------------- | ----- |
| inspector `#preview-panel`, `data-state`, close, focus in/out, Escape, outside press  | no       | `#preview-panel` (15 assertions) | 15    |
| issues card `#preview-issues`, same panel recipe, reason list                         | no       | `#preview-issues`                | 15    |
| export sheet `#preview-export`, four intents, destination, scrim, inert + scroll lock | no       | `#preview-export`                | 17    |
| outline rail `.mdv-toc`, roving tab stop, one link per heading                        | no       | `.mdv-toc`                       | 16    |

### Reading surface

| what today's page has                                               | port has | proof today                          | owner               |
| ------------------------------------------------------------------- | -------- | ------------------------------------ | ------------------- |
| block list: ids, order, text, mapper rules                          | yes      | `document.spec.ts`, `mapper.test.ts` | —                   |
| heading copy-link control                                           | no       | register `heading-copy-link`         | 15                  |
| code/table/diagram copy clusters                                    | no       | debt `block-action-cluster`          | 15                  |
| image fallback placeholder                                          | no       | register `image-fallback`            | 15                  |
| markdown-link interception                                          | no       | debt `markdown-link-click`           | 15                  |
| mention tooltip reveal (`data-shown`)                               | no       | debt `mention-tooltip`               | 15                  |
| scrollable fence: tab stop, `role="group"`, name, `data-mdv-scroll` | no       | debt `scrollable-fence`              | 15                  |
| `data-line-numbers` on the surface                                  | no       | debt `line-numbers`                  | 15                  |
| shell width/font custom properties                                  | no       | debt `shell-layout-style`            | 15                  |
| configured theme sheets (`link[data-slot]`)                         | no       | debt `theme-sheets`                  | 15                  |
| diagram regions                                                     | no       | scope line `diagram-region`          | re-sign or stay out |

### Behaviours no assertion names yet

These are on the page today and have no browser assertion, so the rollout must
add the assertion before it can claim parity:

- scroll-anchor restore after a patch (`useScrollAnchor`);
- cursor placement after an export-intent return (`useCursorPlacement`);
- runtime theme switching when a session changes mode;
- clipboard failure feedback in the status region;
- focus return after a sheet closes;
- inspector focus-out dismissal.

## The sequence

| step | deliverable                                                                                                                             | gate                                          |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 15a  | message edge and model states: mode, line numbers, inspector, issues, export                                                            | unit test over `update`                       |
| 15b  | toolbar actions group and the four toggles                                                                                              | `chrome.test.ts`, `chrome.spec.ts`            |
| 15c  | inspector panel, focus in/out, Escape, outside press                                                                                    | the same files                                |
| 15d  | issues card                                                                                                                             | the same files                                |
| 15e  | register entries and debts: copy-link, clusters, fallback, interception, tooltip reveal, fence, line numbers, shell style, theme sheets | each debt's assertion in `chrome.spec.ts`     |
| 16   | outline rail with one roving tab stop                                                                                                   | `rail.spec.ts`                                |
| 17   | export sheet, four intents, inert and scroll lock                                                                                       | `export.spec.ts`                              |
| 18   | `check:effect` plus one axe smoke on the ported page                                                                                    | `bun run check:effect`                        |
| 19   | the six behaviours above, each with a new assertion                                                                                     | `behaviour.spec.ts`                           |
| 20   | React deleted; docs, contract and register updated                                                                                      | `bun run check`, `check:bundle`, `check:a11y` |

Order is fixed by the dependency: the panels need the message edge, the sheet
needs the export state, the rail needs the outline derivation the port already
imports, and the deletion needs everything else.

## The register, re-signed

The signed checkpoint allowed 2 exceptions. The rollout closes both by
implementation, so the register's cap must fall to 0 before React is deleted, and
the seventh debt (`diagram-region`) is either paid or re-signed as out of scope.
That is a signature from the human, not an author's decision; it is requested in
`cleanup.md` and recorded in `decisions.md`.
