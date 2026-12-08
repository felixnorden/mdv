# Slice 19 — the two losses: diagrams and export generation

The rollout planned a 1:1 replacement. Two features were ruled out early so the
port could be measured (`docs/effect-ui/divergence-debts.md`), and the human has
now asked for both to be built instead of recorded as losses. This slice plans
them, and the design-system page at `?specimen` that the same instruction keeps.

The gate is unchanged: today's `e2e-a11y` suite on the ported page, now run by the
committed `bun run check:a11y:port` (see round 25). Today it measures **108 of
131**; the 23 red rows are 19 diagram rows, 3 export rows and the specimen row.

## What the server already gives both arms

A diagram block arrives as finished markup, and the ported page already renders
it byte for byte:

```html
<div
  data-mdv-diagram="gantt"
  data-mdv-diagram-syntax="gantt"
  data-mdv-diagram-coverage="covered"
  data-mdv-reservation="322"
  style="min-height:322px"
>
  <div data-mdv-diagram-state="pending"></div>
  <pre class="shiki mdv-roles" … hidden><code>…</code></pre>
</div>
```

So the feature needs **no view at all**. Everything after the first paint is a
DOM effect on a region the server drew: replace the pending skeleton with a
sanitised `<svg>`, or reveal the source and append one sentence. That is the
whole of `src/client/diagram/region.tsx`, and it is the only React-coupled file
in the pipeline.

## The pipeline the port reuses unchanged

| module                | React   | what it decides                                                                                            |
| --------------------- | ------- | ---------------------------------------------------------------------------------------------------------- |
| `diagram/state.ts`    | no      | pending → drawn/failed, and that an event from another generation is discarded                             |
| `diagram/engine.ts`   | no      | registers one family module, renders, and classifies a throw as `unregistered` or `rejected` (with a line) |
| `diagram/loader.ts`   | no      | one dynamic import per family, coalesced, scheduled after two frames                                       |
| `diagram/sanitize.ts` | no      | the strict sanitiser; `null` means rejected                                                                |
| `diagram/region.tsx`  | **yes** | `applyState` (skeleton swap, source reveal, the error line) and the effect that runs the pipeline          |

`applyState`, `sourceLineOf` and the region element contract move to a
React-free `diagram/paint.ts` (a rename of the two functions out of `region.tsx`,
no behaviour change); `region.tsx` keeps only the effect, and the port drops the
React half.

## What the port has to add

1. **A per-block draw, keyed by the block's hash.** The fold already knows the
   document; the region element carries no hash, so the draw keeps its own map
   from `blockId` to the hash it started with. A completion compares the map
   before it writes: a patch that changed the hash while the family was loading
   discards its own result, which is what React's `cancelled` flag does.
2. **After-paint scheduling.** The loader already waits two frames; the two
   module imports (`engine`, `sanitize`) go through the same barrier, so no
   renderer byte is fetched before the first paint (the row that asserts no
   diagram chunk is requested during the first paint).
3. **A redraw only on a new hash.** A theme toggle must keep the drawing node
   (`diagram-theming.spec.ts:79`): the SVG takes its colours from the role tokens
   in CSS, so nothing about it is per-theme and it must never be rebuilt.
4. **The failure line in the ported page is the server's sentence.** Today's page
   replaces the renderer's diagnosis with "This diagram family is not available
   in this page" once its own draw fails; the port will fail the same way once it
   draws, so `render-fidelity/diagrams-translations.md` stops being a declared
   difference and `docs/effect-ui/fixtures-report.json` is regenerated.

### Where the code goes

- `src/client/diagram/paint.ts` — `RegionElements`, `sourceLineOf`, `applyState`,
  `clearSettled`, `parseSvg`: moved from `region.tsx`, React-free, still the only
  place this feature writes DOM.
- `src/client/effect/diagram-watch.ts` — the port's half: the generation map, the
  after-paint imports, the engine call, the sanitiser, and the guarded apply.
  It talks to the DOM through `infrastructure.ts` wrappers, like every other role.
- `mount.ts` — one new intent on `SettleFrame`: a frame whose blocks changed asks
  for the pending regions to be drawn. The draw is awaited by the command, not by
  the fold.
- The chunking already works: `loader.ts` imports each family dynamically, and the
  port's build puts those chunks beside the React arm's.

### The 19 rows, grouped by what they prove

| rows                                                 | proof                                                                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `diagrams.spec.ts:15, 91, 118, 422`                  | a covered family draws exactly one `<svg>` in the reserved region                                                                                                               |
| `:64`                                                | an unlabelled gantt draws and a plain fence does not                                                                                                                            |
| `:169, :495`                                         | a rejected fence shows one error line, keeps the blocks below, keeps the source reachable                                                                                       |
| `:204`                                               | a hostile drawing adds no console error and no remote request (the sanitiser)                                                                                                   |
| `:235`                                               | the diagram copy control reads the fence source                                                                                                                                 |
| `:264`                                               | a held module request leaves a silent pending region; a released one draws once                                                                                                 |
| `:331`                                               | no diagram chunk is requested before the first paint, and each arrives once                                                                                                     |
| `:384`                                               | editing a paragraph keeps the drawing's DOM node                                                                                                                                |
| `:532`                                               | a translated renderer line maps back to the author's line (`sourceLineOf`)                                                                                                      |
| `diagram-theming.spec.ts:55, 79, 109, 145, 202, 235` | colours come from role tokens in both themes, the node survives a toggle, series strokes keep the page background, forced colours hide nothing, reduced motion animates nothing |

## The three export rows

`export-sheet.spec.ts:30` (an editor-bound page writes an HTML file beside the
source and names it), `:160` (Escape cancels a running export and writes no file)
and `export-comparison.spec.ts:109` (the exported document uses the code theme the
page shows) are one feature: the port's `ExportConfirmed` currently closes the
sheet because "this arm has nothing to write".

The writing path is shared and React-free in the editor session: the page sends
`pageExport`, the server writes the file, and progress arrives as
`pageExportProgress` / `pageExportResult` frames. The port already folds those
frames into `export` slice members. What is missing is the send and the cancel:
one command (`StartExport`) and one (`CancelExport`), plus the sheet staying open
while `export.running` and the naming the result carries.

## Order of work

1. `diagram/paint.ts` split, no behaviour change, React arm untouched (its
   `region.tsx` re-exports the moved names).
2. The port's `diagram-watch.ts` and the `SettleFrame` intent; the 19 rows.
3. `StartExport` / `CancelExport`; the 3 rows.
4. `?specimen` as an Effect UI page; the last row.
5. Full `check:a11y` on the ported page, expecting 131 of 131, recorded in
   `docs/effect-ui/rollout.md`.
