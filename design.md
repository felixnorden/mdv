# Design: mdv

The locked system for the viewer's interface. Read it before changing chrome, a control, or the
reading surface. Change it on purpose; the file is the rule, and a local override is a bug.

The product is a document reader. The document is the task; the chrome steps back, keeps one
measure, and never covers the text. The system is Apple's Human Interface Guidelines read as a
web grammar, not a clone: the rules are taken from HIG, the palette is ours and measured.

## System

- Genre: modern-minimal, app screen.
- Shape: toolbar + trailing inspector. The document sits in the frame with its own reading measure.
- Theme: `mdv-light` / `mdv-dark`, declared in `packages/app/src/client/daisyui.css`. Four daisyUI
  presets stay selectable; they are not the default and they keep their own palettes.
- Scope: chrome, controls, states, the reading surface, and the specified configuration, export,
  and print surfaces.

## Sources

HIG pages read for this system (fetched 2026-11-26, developer.apple.com/design/human-interface-guidelines):
layout, typography, color, buttons, toolbars, sidebars, sheets, segmented-controls, toggles,
pickers, settings, progress-indicators, printing, accessibility, motion, popovers, alerts, menus,
lists-and-tables, text-fields. The mapping below names what each page decided.

| HIG guidance                                                                            | What it decided here                                                                  |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Layout: respect margins; restrict text width for readability; adapt by size class       | A capped frame, one 48rem column for every block, and four width rules                |
| Typography: 17pt body, 11pt floor, named text styles, avoid light weights               | The eleven-step scale in rem, body 1rem/16px, caption 11px, weights 400/500/600 only  |
| Color: semantic roles, light and dark variants, never colour alone                      | Ten colour roles aliased onto theme tokens; state plus shape, never colour only       |
| Buttons: 44×44pt hit region, one or two prominent buttons, style over size, verb labels | 32px paint with a 44px hit region, one primary variant, sentence-case verbs           |
| Toolbars: leading title, trailing persistent actions, at most three groups              | Two groups: identity leading, quick actions trailing                                  |
| Sidebars: leading, two levels at most, hideable                                         | The outline rail is the one leading surface: two levels, expanded, hidden under 72rem |
| Sheets: one scoped task, one at a time, Cancel and Done paired, no nested sheets        | The inspector floats as a non-modal card; export is the one modal sheet               |
| Segmented controls: two or more equal segments, about five at most, a single choice     | Width and scale use three segments each; a dropdown takes over beyond five            |
| Toggles: opposing states, obvious difference, not colour alone                          | Toolbar toggles are pressed buttons; list settings use a switch with a knob           |
| Settings: good defaults, in-context options first, grouped related settings             | Reading options live in the inspector; the toolbar keeps the two most used            |
| Progress: determinate when possible, accurate, moving, cancellable                      | The export spec requires a determinate bar, a percentage, and Cancel                  |
| Printing: discoverable, page setup, preview the effect, keep settings                   | The export sheet owns page size, orientation, and margins; print reuses them          |
| Accessibility: 4.5:1 text, 3:1 non-text, 44×44pt, 200% text, reduce motion              | Proved by `palette.test.ts` and the browser suite; rem type and a motion fallback     |
| Motion: avoid frequent UI motion, reduce it on request                                  | Colour on hover, a check pop, one mode turn, one sheet entrance; all removable        |

Numbers lifted from HIG are cited as rules, not as Apple assets. No SF font, no Apple colour value,
no glass material is shipped; the system uses the system font stack and its own measured palette.

## Principles

1. **The document is the task.** Chrome earns its pixels. The toolbar holds identity and three
   actions; everything else waits in the inspector.
2. **One measure, always.** Every block shares a 48rem column, and the column does not depend on
   the inspector. The session width is the frame around it; nothing grows to fill the frame.
3. **One idea per surface.** A button does one thing. A group holds one area of effect. A sheet
   holds one task.
4. **State before decoration.** Every control shows default, hover, focus, pressed, disabled;
   loading, error, and success exist where the action can produce them.
5. **Feedback in place.** Confirmation appears where the action happened: the copy glyph becomes a
   check, the switch moves, the pressed control tints. A banner sits above the document, not over
   it; a field's error sits under the field. The polite live region stays off-screen, so an
   announcement never moves the page.
6. **Familiar over invented.** Native checkbox in task lists, standard focus ring, standard
   landmarks, and one authored listbox (the dropdown) built to the APG pattern. A custom control
   exists only when the platform lacks the shape.

## Layout

### Shell

`view/page.ts` (`shellView`) renders a grid:

```txt
toolbar                              (row 1)
document (row 2, full width)
panel    (floating card, top-trailing, above the document)
```

- The inspector is a floating card under the trailing edge of the toolbar. It never takes a column,
  so the frame, the rail, and every line of prose keep their exact box when it opens.
- It is non-modal: no scrim, no `inert`, no scroll lock. The page stays readable and scrollable
  behind it.
- Escape, Close, a pointer outside, and focus leaving all dismiss it. Focus enters on open and
  returns to the Settings button when the card closes.
- Container: `--content-gutter: clamp(1rem, 4vw, 3rem)`. The frame is capped by the session width;
  the prose is capped by `--measure: 48rem` times the reading preset's factor, so the column
  follows the preset instead of standing still inside a resized frame.
- Width rules: 40rem hides the file name; 72rem shows the outline rail.
- At 72rem and above a rail that renders owns a leading gutter: `.preview-main` reserves
  `--outline-width` + `--space-5`, so the frame starts to its right. The session width is a
  maximum; the frame takes the smaller of it and the room beside the rail.
- The gutter is the rail's, not the breakpoint's. A document with fewer than two headings renders
  no rail, leaves `data-outline` off, and keeps the whole width.
- No horizontal scroll is allowed at any width; `overflow-x: clip` on `html` and `body`.

### Toolbar

`view/toolbar.ts` (`toolbarView`) inside the toolbar region.

- Leading group: the page's only `h1` (17/22, semibold) and the file name (13/18, muted, hidden
  under 40rem).
- The polite live region is a 1×1 clipped node inside the bar. It announces copy results and
  failures to assistive tech, and it never paints: a confirmation cannot change the bar's height.
- Trailing group: Dark mode, Line numbers, Issues, Settings. Four icon buttons, 32px paint,
  44px hit region. The Issues action appears only while something did not expand; its accessible
  name carries the count and its badge is decorative.
- The appearance toggle keeps both glyphs mounted in one 1rem grid. The outgoing glyph turns 90°
  and fades; the incoming one lands upright, at `--dur-short`. The paint box never changes, and
  under reduced motion the exchange is instant.
- Two groups, never more. The title wraps rather than truncating; the file name truncates. The
  actions never wrap into a menu today.
- Sticky at the top, page-coloured, one hairline border below. No shadow, no glass.
- The Settings button carries `aria-expanded`, `aria-controls="preview-panel"`, and
  `data-inspector-toggle`; it is one of the chrome's disclosures. The Issues button carries
  `aria-expanded`, `aria-controls="preview-issues"`, and `data-issues-toggle`, and reuses the alert
  glyph.

### Inspector

`view/panel.ts` inside the settings-panel region.

- Trailing edge, 20rem wide, `--color-surface`, one hairline all round, and no shadow: the same
  flat card as the rail. Only the radius differs, and the radius scale allows it (12px card, 16px
  rail).
- Fixed under the toolbar's trailing corner, so it overlays the document instead of taking a
  column: the frame, the rail, and the prose keep their boxes.
- A heading (“Settings”) and a Close button; then titled groups. Today: Appearance (Page theme,
  Code theme) and Reading (Reading width, Font scale).
- Non-modal: `role="dialog"`, labelled by its heading, no `aria-modal`, no scrim, no `inert`. The
  page keeps its tab order, its scroll, and its reading.
- Focus moves to Close on open and returns to the Settings button on close. Escape, Close, a
  pointer outside, and focus leaving the card dismiss it.
- The panel id is `preview-panel`, mounted with `hidden` while closed, so `aria-controls` always
  resolves.
- Group titles are `h3` under the panel's `h2`.
- One sheet at a time. The modal export sheet closes the floating inspector when it opens, per HIG.
- The issues card is a second non-modal `Inspector` under its own id (`preview-issues`), title
  (“Issues”), and toggle. The two cards are mutually exclusive through one `preview-chrome` value,
  so no rule two handlers remember can drift. It uses the same flat card recipe: no second sheet,
  scrim, or layer-table row.

### Outline rail

`view/outline.ts` (`railView`).

- Leading gutter, fixed below the toolbar at `--outline-width: 14rem`: a surface card with a
  hairline and no shadow, the list glyph and title at the top, one row per section heading.
- One shape at rest. The rail does not expand on hover or focus, so no tick, label, or padding
  moves under the pointer. Every row carries its heading text as `aria-label`; the visible label
  is decorative.
- Rows are 44px, 13/18, muted. Hover paints a 8% foreground tint; the active row is `--color-fg`,
  semibold, on the shared selection tint, with an accent tick. The tint paints the full target, so the row
  height is legible without shrinking the target.
- Two levels only: the rendered `h2` and `h3` (a document `h1` renders as `h2`). Fewer than two
  headings renders nothing.
- One tab stop, not one per row. A roving tabindex keeps the reading line in the order (the first
  row before a section is active); Arrow Up/Down, Home and End move inside the rail; leaving it
  hands the tab stop back to the reading line. Twelve headings cost one Tab.
- A click scrolls the heading clear of the sticky toolbar (`scroll-margin-block-start`), honours
  `scroll.smooth` and reduced motion, and writes the hash.
- At 72rem and above the rail owns the leading gutter. `.preview-main` reserves the rail's width
  plus a space step, so the frame centres to its right and no fence, table, or figure ever passes
  under it; the 48rem prose measure is untouched. Under 72rem, and for a document with fewer than
  two headings, the rail is hidden and the frame keeps that space. An open inspector never hides
  it: the card sits above the rail, not in its gutter.

### Skip link

The first tab stop is "Skip to document", visually hidden until focused. It targets
`#preview-document`, the article, which accepts focus so the jump lands in the text, not the rail.
Hidden means unpainted: the unfocused link is fully transparent and clipped, so no scroll can
reveal it, while its box keeps the 44px target for the moment it takes focus. Position is not
hiding: a box parked above the sticky bar still paints, and a trackpad bounce over the top edge
translates the page and shows whatever sits there. Focusing restores the paint and the ring. The
revealed link is a quiet chip on the surface with a hairline, never an inverted pill: the ring
says it has focus, the chip stays in the system's own voice.

## Type

Eleven styles, the HIG text styles at the iOS Large sizes. Sizes are rem, so the browser's own
text-size setting scales the chrome. Prose uses the session size and `em` ratios, so the font-scale
preset zooms the document without resizing the panel.

| Token                | px  | Leading | Weight | HIG style   | Use                               |
| -------------------- | --- | ------- | ------ | ----------- | --------------------------------- |
| `--text-large-title` | 34  | 41      | 400    | Large Title | Specimen only                     |
| `--text-title1`      | 28  | 34      | 400    | Title 1     | Specimen, future empty states     |
| `--text-title2`      | 22  | 28      | 600    | Title 2     | Specimen section titles           |
| `--text-title3`      | 20  | 25      | 400    | Title 3     | Reserved                          |
| `--text-headline`    | 17  | 22      | 600    | Headline    | Toolbar title                     |
| `--text-body`        | 17  | 22      | 400    | Body        | Chrome body copy, prose fallback  |
| `--text-callout`     | 16  | 21      | 400    | Callout     | Buttons, dropdowns, banners       |
| `--text-subhead`     | 15  | 20      | 400    | Subhead     | Inspector panel title             |
| `--text-footnote`    | 13  | 18      | 400    | Footnote    | File name, group titles, segments |
| `--text-caption1`    | 12  | 16      | 400    | Caption 1   | Specimen labels, metadata         |
| `--text-caption2`    | 11  | 13      | 400    | Caption 2   | The floor; nothing smaller        |

Rules:

- Two weights dominate: 400 and 600. 500 is for control labels only.
- Never a light weight. Never an italic word inside a roman heading.
- Labels are the body face, one step smaller, sentence or lower case, untracked. No uppercase,
  tracked, or small-caps labels.
- Chrome uses rem; prose uses em. Mixing them would let the font-scale preset resize the panel.
- Code uses `--font-mono` at `0.9em` with 1.5 leading: fences, inline code, and line numbers share
  one face and scale with the document.

## Space, radius, motion

- Space: 4, 8, 12, 16, 24, 32, 48, 64 (`--space-1`…`--space-8`). Every gap and padding uses one.
- Radius: 8px controls (`--radius-sm`), 12px cards and code (`--radius-md` = `--radius`), 16px for
  the outline rail and a future large surface, full pill for the switch. One radius per nesting
  level.
- Motion: `--dur-micro` 100ms (hover colour, switch, copy confirmation), `--dur-short` 160ms
  (sheet entrance), `--ease-standard: cubic-bezier(0.2, 0, 0, 1)`.
- Hover and selection read as colour: buttons, segments, dropdown rows, rail rows, and the switch
  track fade their background, border, and text at `--dur-micro`. Press has no curve: a press
  must land under the finger. The check that follows a copy pops from 0.8 scale and 0 opacity.
- The appearance toggle is the one rotation: both glyphs share a 1rem grid, the outgoing sun or
  moon turns 90° and fades, and the incoming one arrives upright at `--dur-short`. Rotation is
  used once, for a single 32px control; nothing else spins.
- Nothing else enters: the dropdown appears at once (a menu that fades delays focus feedback), the
  sheet does not animate out, and the rail never changes shape.
- Only `transform` and `opacity` carry continuous motion; state colour fades at `--dur-micro`, as
  above. Never animate `width`, `height`, `top`, or `left`, and never `transition: all`.
- Under `prefers-reduced-motion: reduce` no hover colour fades, the copy confirmation appears
  without its pop, the appearance glyphs swap instantly, the sheet does not travel, the switch
  does not slide, the press does not translate, and the diagram skeleton does not fade.
- Elevation belongs to one surface: the sheet, which covers the page wholesale. Everything else that
  floats is a flat card with a hairline — the open dropdown, the inspector, the outline rail, and the
  hover tooltip — so a surface is told apart by its edge and its fill, not by a glow.
  `bun run check:design` refuses a `box-shadow` on any of them.
- Layers: `--layer-outline` 20, `--layer-toolbar` 30, `--layer-inspector` 32, `--layer-scrim` 35,
  `--layer-sheet` 40, `--layer-dropdown` 45, `--layer-skip` 50. A new fixed surface takes a name,
  never a bare number; the floating card sits above the bar and below the scrim, so a modal always
  owns the page.

## Colour

Ten roles alias the theme tokens in `styles.css`; the palette values live only in `daisyui.css`.

| Role       | Token             | Use                                                 |
| ---------- | ----------------- | --------------------------------------------------- |
| Background | `--color-bg`      | Page, toolbar, dropdown triggers                    |
| Surface    | `--color-surface` | Inspector, segments track, inline code, table heads |
| Border     | `--color-border`  | Hairlines, table rules, field outlines              |
| Foreground | `--color-fg`      | Primary text                                        |
| Muted      | `--color-muted`   | Secondary text, captions, disabled labels           |
| Accent     | `--color-accent`  | Links, focus ring, selection tint                   |
| Primary    | `--color-primary` | The one prominent button fill                       |
| Warning    | `--color-warning` | Reconnecting banner                                 |
| Error      | `--color-error`   | Error banner, destructive button                    |
| Success    | `--color-success` | Completed action (specimen, export)                 |

Measured pairs (browser arithmetic, `palette.test.ts`):

- Light: foreground 18.8:1 and 17.3:1 on background and surface; muted 9.8 and 9.1; accent 8.6 and
  7.9; warning banner 8.1; focus ring 8.6 and 7.9.
- Dark: foreground 16.6 and 15.4; muted 8.7 and 8.1; accent 10.9 and 10.2; warning banner 9.1;
  focus ring 10.9 and 10.2.

Selection has one tint. `--tint-selected` (12% of the accent, mixed with transparent) fills the
current rail row and a pressed control; `--tint-selected-hover` (18%) deepens it on hover. Because
the mix composites over the surface, one value works in both schemes. `palette.test.ts` measures
foreground and accent text on both tints in both schemes: the lowest pair is 5.84:1 (the accent on
the 18% tint in the light scheme).

Thresholds: 4.5:1 for text, 3:1 for the focus ring and other non-text signals. Borders are
decorative hairlines and are not a state signal; a control is never identified by its border alone.

Colour is never the only signal: pressed buttons carry `aria-pressed` and a tint plus a shape change,
the error banner carries text, the focus ring is a ring.

## Reading surface

`styles.css` governs rendered Markdown.

- Body: `calc(var(--preview-font-size, var(--text-body)) * var(--preview-scale))`, line-height 1.6.
  The session value wins; the system fallback is `--text-body`, 1rem. Long-form reading keeps 1.6
  rather than HIG's 22/17 UI leading, because paragraphs are not labels.
- Frame and measure are separate, and the preset scales both. `--preview-width` (session) is the
  frame; `--measure` (48rem) times `--preview-width-factor` is the column inside it, capped by the
  frame, so the three width steps move the text rather than only the frame's margins. Every block — text, fence, table, figure, diagram — shares that column, so
  the page's edges line up. A block that does not fit scrolls inside the column: a fence scrolls
  itself, a table, figure, or diagram scrolls as a block. A block that scrolls is a labelled tab
  stop (`role="group"`, "Code block", "Table", "Figure", "Diagram"), so the keyboard can reach the
  part the column hides; a block that fits gives the stop back.
- Headings, against the 1rem body: h2 1.75em (28px) semibold, h3 1.5em (24px) semibold, h4
  1.0625em (17px) semibold, h5 0.9375em (15px) semibold, h6 0.8125em (13px) semibold muted. Margins: 1.5em above, 0.5em below,
  line-height 1.25.
- The document's `h1` is demoted to `h2` in `hast.tsx`: the toolbar owns the page's only `h1`.
  Core render goldens are unchanged; the mapping is a page concern.
- Paragraph rhythm: 1em between blocks; list items 0.25em; blockquote 4px inline-start rule with
  1em padding; table cells 0.25em/0.75em with hairline rules; inline code 0.9em on the surface.
  A table is only as wide as its cells and starts at the column's edge; a wider table scrolls
  inside the column.
- Code fences: Shiki token colours and the code theme's own background. The block is a card:
  `--radius` 12px, one hairline, padding `--space-3`/`--space-4`, `overflow-x: auto`, `tab-size: 4`.
  Code text is `--font-mono` at `0.9em` with 1.5 leading, so the reading preset scales it one step
  under the body. Optional line numbers from a CSS counter (tabular figures, comment token). Copy
  control overlays the top-right and never reserves space. Inline code is `0.9em` on
  `--color-surface` with an 8px radius. The code background stays with the theme: a token colour is
  designed against it, and moving the surface broke 4.5:1 in the default light pair.
- Images: `max-width: 100%`. A failed image becomes a dashed placeholder with the resolved path.
- Math: KaTeX, no custom chrome. Footnotes and definition lists keep the document defaults.
- Reading presets scale the frame and its column (`narrow` 0.75, `wide` 4/3) and the prose
  (`small` 0.9, `large` 1.15). Both are factors of the session value, never replacements; the frame
  caps the column, so `wide` reaches 64rem only when the window has the room. The factors are
  geometric around the middle (`0.75 x 4/3 = 1`), so `normal` is the middle of 36, 48, and 64rem at
  the shipped measure and `normal` is the default preset.

## Component inventory

Every element the viewer renders today, and who owns it.

| Element                       | Source                                                                     | Notes                                                                  |
| ----------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Shell grid                    | `view/page.ts`, `styles.css` `.preview-shell`                              | One column at every width; the panel floats                            |
| Skip link                     | `controls.ts` `skipLink`                                                   | First tab stop                                                         |
| Toolbar                       | `view/toolbar.ts` `toolbarView`                                            | Banner landmark, two groups                                            |
| Toolbar title                 | `Toolbar`                                                                  | The page's only `h1`, 17/22 semibold                                   |
| File name                     | `Toolbar`                                                                  | 13/18 muted, hidden under 40rem                                        |
| Live region                   | `Toolbar`, written by `controls.ts`                                        | Polite, off-screen, never paints; one per page                         |
| Icon button                   | `controls.ts` `iconButton`                                                 | Dark mode, Line numbers, Issues, Settings, Close                       |
| Appearance toggle             | `view/toolbar.ts`, `styles.css` `.mdv-mode-icon`                           | Sun/moon exchange, 160ms turn, instant under reduce                    |
| Inspector                     | `view/panel.ts`, `regions/settings-panel.ts`                               | Floating card, `#preview-panel`; the issues card is a second instance  |
| Count badge                   | `controls.ts` `countBadge`                                                 | Decorative count beside an action's accessible name, no cap            |
| Issues list line              | `view/panel.ts` `issuesCardView`, `styles.css` `.mdv-issues__line`         | One clause per reason, footnote type and space from tokens             |
| Hover tooltip                 | `view/blocks.ts` `withMentionReason`, `styles.css` `.mdv-tooltip`          | Flat card, `aria-hidden`, pointer-only, hoverable, Escape dismissible  |
| Diagnostic mention            | `view/blocks.ts` `withMentionReason`                                       | Unresolved occurrence keeps its characters and gains its reason        |
| Group                         | `controls.ts` `groupView`                                                  | Section + heading, `aria-labelledby`                                   |
| Dropdown                      | `controls.ts` `dropdownView`                                               | Page theme, Code theme, specimen fields                                |
| Dropdown listbox              | `Dropdown`                                                                 | Mounted-hidden; fixed to the trigger while open                        |
| Segmented control             | `controls.ts` `segmentedView`                                              | Reading width, Font scale, export format                               |
| Switch                        | `controls.ts` `switchView`                                                 | Specimen; configuration contract                                       |
| Progress bar                  | `styles.css` `.mdv-progress`, specimen                                     | Export contract                                                        |
| Scrim                         | `view/export.ts` `sheetView`                                               | Export sheet only                                                      |
| Banner                        | `controls.ts` `bannerLandmark`                                             | Warning (reconnect), error (failure), success (export)                 |
| Document frame                | `view/page.ts` `.preview-document`                                         | Session width, centred                                                 |
| Document body                 | `styles.css` `.preview-body`                                               | Session size, 48rem column                                             |
| Rendered `h1`                 | `hast.tsx` `renderedTag`                                                   | Demoted to `h2`                                                        |
| Prose `h2`–`h6`               | `styles.css`                                                               | Reading scale, 1.5em/0.5em rhythm                                      |
| Paragraphs, lists, task lists | `styles.css`                                                               | Markers, 0.25em item gap                                               |
| Blockquote                    | `styles.css`                                                               | 4px rule, muted, 1rem inset                                            |
| Table                         | `styles.css`, `view/blocks.ts`                                             | Hairlines, surface head, copy control                                  |
| Code fence                    | `styles.css` `.shiki`, Shiki sheets                                        | Theme tokens, optional line numbers                                    |
| Copy affordances              | `view/actions.ts` `actionCluster`, `controls.ts` `iconButton`              | Secondary chip, stroke glyph, 44px target                              |
| Outline rail                  | `view/outline.ts` `railView`                                               | Leading gutter card, expanded at rest, hidden < 72rem                  |
| Outline row                   | `view/outline.ts`                                                          | 44px, tick + label, accent-tinted active row                           |
| Diagram region                | `diagram/region.tsx`, `styles.css`                                         | Pending skeleton, full drawing, forced-colours rules                   |
| Image placeholder             | `placeholder.ts`, `styles.css`                                             | Dashed box with the resolved path                                      |
| Math                          | KaTeX stylesheet                                                           | No custom chrome                                                       |
| Mention chip                  | `packages/core/src/mention/assemble.ts`, `styles.css` `.mdv-mention-chip`  | Tinted text from `--color-accent`, no background, raw token as `title` |
| Custom emoji span             | `packages/core/src/mention/assemble.ts`, `styles.css` `.mdv-mention-emoji` | Generated-origin marker around `:name:`; inherits the prose colour     |
| Links                         | `hast.tsx`                                                                 | External `rel`, editor intent attribute                                |
| Front matter                  | `view/blocks.ts`                                                           | Hidden, never rendered                                                 |

Removed by this system: the slim `header.tsx`, the floating `sidebar.tsx` card, the rail and its
morph, and every daisyUI component class in the chrome (`btn`, `select`, `join`, `card`, `swap`).
daisyUI remains the theme and token source, not the control library.

## Component contracts

### Button

- Anatomy: label, optional leading glyph, one border. Height 36px, 32px small, radius 8px.
- Every button carries a 44×44px hit region, whatever its paint height.
- Variants: primary (one per surface), secondary (default), plain, destructive. Style carries
  hierarchy; size never does.
- States: default, hover (10% foreground mix), focus-visible (2px accent ring), pressed (a 1px
  accent ring, 2px under forced colours, plus the selection tint when `aria-pressed`), active
  (`translateY(1px)`), disabled
  (45% opacity, no pointer), busy (`aria-busy`, progress cursor).
- Rules: verb labels in sentence case; no icon-only button without an `aria-label`; a destructive
  action is never primary; an ellipsis follows a label that opens another surface.

### Icon button

- Anatomy: 32px square, 16px glyph, 1.5 stroke, one state tint. The border is always drawn, so the
  pressed ring (1px accent) costs no geometry, and `::after` still measures the padding box.
- Behaviour: a plain action has no `aria-pressed`; a toggle always does. A disclosure uses
  `aria-expanded` + `aria-controls`, never `aria-pressed`.
- Hit region: `::after` extends to 44×44px. Adjacent icon buttons keep at least 12px between
  32px paints, so the 44px regions meet without overlapping.
- Plain icons sit on the chrome; an icon over content is a secondary chip: surface, hairline, the
  same 8px corner, and the secondary hover. The chip owns its surface, so it stays legible over a
  light or dark code theme. The hairline is drawn by a border, and `::after` measures the padding
  box (`100%`), so the 44px region survives it.
- Glyphs are strokes on one 24 viewBox at 1.5 weight, never fills. A filled glyph is drift.
- Edge cases: a document copy control uses the compact size (32px paint, 44px region) and sits one
  space step (8px) inside the block's top-right corner, so its 44px region ends inside a block that
  scrolls and never adds scroll of its own. A heading's chip is the exception: it follows the text on
  the heading's own row, so the row reads as a label with its control. The region overlaps the
  block's corner on purpose; a code fence reserves no strip. A table header cell reserves the target
  width for it.

### Segmented control

- Anatomy: fieldset + legend, one track, equal-width buttons, one pressed.
- Limits: 2–5 segments. Above 5, use a dropdown. All segments are text or all are glyphs; the glyph
  carries `aria-hidden`, the word is the accessible name.
- States: default, hover, pressed, focus-visible, disabled. The pressed segment is the page
  background with a 1px shadow and the foreground colour.
- Targets: the 30px segment carries a 44px region inside its track.
- Rules: one choice, never navigation; never an action set; the legend names the group.

### Dropdown

- Anatomy: visible label, a 44px trigger (value leading, 16px chevron trailing, 8px radius), and a
  listbox on the trigger's own `--color-bg` fill with one hairline, 12px radius, 44px options. The
  list is a flat card: it lifts off the panel by its edge, never by a glow.
- Semantics: the trigger is a button with `aria-haspopup="listbox"` + `aria-expanded` +
  `aria-controls`; the listbox is `role="listbox"` with `aria-activedescendant`; options are
  `role="option"` with `aria-selected`. The name is the field label; the current value is
  `aria-describedby`.
- Behaviour: ArrowDown/Up open at the selected row; Home/End, Enter/Space, Escape, and Tab work as a
  listbox; an outside press closes. Escape and a chosen option return focus to the trigger; Tab
  closes the list and continues to the next stop. The list is fixed to the trigger's rect, so the
  panel's scroll cannot clip it. Type-ahead stays out: the longest list (the dark code
  themes) holds seven options, short enough to scan.
- Rules: the accessible name is the field's visible label, never an invented second name; the
  current value is the description. Two fields never share a label on one surface. Values are the
  offered list; an unknown stored value falls back to the slot default (the readers
  already do this). The listbox is always mounted and `hidden` while closed, so `aria-controls`
  always resolves.
- States: default, hover (border mix), open (accent border), focus-visible (the list takes the one
  ring), disabled. The selected option is accent + medium; the active option is a foreground tint.

### Switch

- Anatomy: label and optional description leading, a 44×28 track trailing, 24px knob inside a 44px
  region.
- Rules: use for an on/off setting in a list row, not in the toolbar. The state is `aria-checked`,
  plus the knob position and the track fill. Not colour alone. The label is a `<label>` bound to the
  switch, so the whole label toggles it; the description is `aria-describedby`.
- States: on, off, focus-visible, disabled.

### Banner

- Anatomy: one line or two, 16/21, radius 8px, full frame width, above the document.
- Tones: warning (reconnecting), error (failed render or export), success (export done).
- Rules: `role="alert"`; one per surface; the message names the stage and the remedy; it never
  covers the document.

### Document affordances

- Copy code, copy table, copy diagram source, copy heading link. Secondary icon chips: 32px paint,
  8px corner, surface fill, hairline, stroke glyph, 44px region. Revealed on hover or focus-within,
  always visible on no-hover devices. The chip paints its own surface, so a copy control never
  disappears into a dark code theme.
- Hidden state uses `opacity: 0` plus `pointer-events: none`, never `visibility: hidden` or
  `display: none`, so the tab order is stable and focus reveals the control.
- Success swaps the glyph to a check for 1.2s and writes "Copied code" (table, link, or source) to
  the off-screen live region. Failure and an empty payload swap it for an alert glyph; a failure
  also tints the chip with the error role. The live region says "Copy failed" or "Nothing to
  copy". The text clears after 4s, and only the latest message owns the clear. The label carries
  the action ("Copy code"), never the icon alone. Nothing appears at the top of the page: the chip
  is the whole visible result.

### Outline rail

- Anatomy: a nav labelled "On this page", a decorative list glyph and the title at the top, then
  one anchor per listed heading with a tick and a label (`aria-hidden`; the name comes from the
  link's `aria-label`).
- States: expanded at rest (224px, labels, surface, hairline), active (`aria-current="location"`,
  fg, semibold, accent tick, shared selection tint). One shape: hover and focus never resize it.
- Placement: a sibling of `main`, never inside it. The rail is chrome, so the preview's reading
  surface and an exported document carry the same text.
- Rules: real anchors with `href="#id"`; the handler prevents the jump only to honour the session's
  smooth-scroll key and reduced motion. Labels are always visible; the rail is hidden under 72rem
  rather than becoming a sheet. The active row's tint is the only colour it animates.

### Diagram region

- States: pending (surface skeleton, one colour transition), full (sanitised SVG), forced colours
  (system Canvas/CanvasText, geometry preserved).
- The pending node fills the server's reserved box; the drawing replaces it without reflow.
- A failure line is `role="status"`, so it announces when it replaces the skeleton.
- No zoom affordance ships; `--pele-zoom-*` stays unbound.

## Configuration surface

Specified for the roadmap; not built.

- **Where.** Reading and appearance options live in the inspector. Options that affect the current
  document live where the document is. System-wide settings (theme mode, remote images) can live
  here because the viewer has no separate settings window.
- **Panes.** Up to seven controls fill two groups (today: Appearance, Reading). Beyond seven, add a
  segmented pane switcher above the groups with 2–4 panes: View, Document, Rendering. Never a
  nested sheet.
- **Groups and keys.**

| Group      | Control             | Key                     | Kind                            |
| ---------- | ------------------- | ----------------------- | ------------------------------- |
| Appearance | Theme mode          | `theme.mode`            | Dropdown: system, light, dark   |
| Appearance | Page theme (light)  | `theme.page_light`      | Dropdown, generated list        |
| Appearance | Page theme (dark)   | `theme.page_dark`       | Dropdown, generated list        |
| Appearance | Code theme (light)  | `theme.code_light`      | Dropdown, generated list        |
| Appearance | Code theme (dark)   | `theme.code_dark`       | Dropdown, generated list        |
| Appearance | Markdown CSS        | `theme.markdown_css`    | Text field, absolute path       |
| Appearance | Code CSS            | `theme.code_css`        | Text field, absolute path       |
| Reading    | Reading width       | `preview.width`         | Text field with preset segments |
| Reading    | Font size           | `preview.font_size`     | Text field with preset segments |
| Document   | Show file name      | `preview.show_filename` | Switch                          |
| Document   | Page title template | `preview.page_title`    | Text field with `${name}` hint  |
| Rendering  | Remote images       | `assets.allow_remote`   | Switch, re-renders              |
| Rendering  | Image root          | `assets.image_root`     | Text field, absolute path       |
| Rendering  | Image allowlist     | `assets.allowlist`      | Text field, list of roots       |
| Scrolling  | Smooth scroll       | `scroll.smooth`         | Switch                          |
| Scrolling  | Scroll mode         | `scroll.mode`           | Dropdown: middle, top, relative |

The page theme and the inspector's code-theme choice are page view state, stored per session. The
editor keys above are the document defaults; the inspector shows the effective value.

- **Control choice.** Switch for a boolean; segmented for 2–3 presets; dropdown for 4 or more, or when
  the list is generated; text field for a path or free value; stepper for a bounded number. Never a
  slider for an exact value.
- **Defaults.** The requirements pin `preview.width` 1024px and `preview.font_size` 16px, and the
  system fallback is `--text-body`, 1rem, so the sheet and the session agree at zero config. See "Decisions".
- **Apply.** Every page-display change applies immediately. A render key re-renders the document
  once. A process key is validated when the session starts. Nothing is applied silently.
- **Validation.** An invalid value never applies. The message sits under the field, names the
  expected form, and the previous value stays in effect. A revert restores the default and says so
  to the live region.
- **Persistence.** The editor owns document defaults; the page owns view state in session storage.
  The inspector shows the effective value, not a second copy.

## Export surface

The core exporter ships (`packages/core/src/export`, the `export` command, and the editor's export
message). The toolbar sheet below is the page's surface: the pieces ship, the shell wires them, and the
specimen shows both bodies. This system owns the tokens, the type, and the print surface; the flow
follows the requirements (EX-1 to EX-11, TH-7).

The page offers one format pair, one derived destination, and one progress bar. The rest of the
exporter's options stay with the CLI and the editor: the page has no page-setup form, no option
fields, and no duration control.

1. **Entry.** One primary "Export" in the toolbar's trailing edge, shown only when the session
   reports `canExport`. A buffer with no path has no derivable destination, so the control does not
   render. The `:MarkdownExport` command stays the editor's entry, and it is not a second button.
2. **Sheet.** One scoped task, width `min(var(--sheet-width), 92vw)`. Top: title and Close. Body:
   the format pair and a read-only destination line. Footer: Cancel leading, Done trailing. Escape,
   Close, and the scrim all cancel; the floating inspector closes when the sheet opens.
3. **Format.** Segmented `PDF` and `HTML`, opening on the configured `export.format` and falling
   back to PDF when the session names none. The destination line follows the choice: `notes.pdf`,
   then `notes.html`.
4. **Destination.** Read-only, one line, the displayed name with the chosen extension. The file is
   written beside the source. The page never shows a directory and cannot pick one.
5. **Progress.** One determinate bar and the current stage's sentence, starting at `0%` under
   `Starting…` until the first frame. The bar never moves backwards, names its stage through
   `aria-valuetext`, and is not announced: progress is not news. Cancel stays available throughout,
   and pressing it returns the body to its idle form at once with Done disabled until the answering
   frame arrives.
6. **Failure.** The existing error banner, one sentence chosen by the exporter's stage. A missing
   print engine says so and names no path; a refused second request says another export is running
   and names no path. The sheet returns to its idle body. The job's own message is printed verbatim
   only when the frame carries no stage the page knows.
7. **Success.** The existing banner in its success tone, naming the written file, plus one sentence
   in the polite live region. The sheet closes. The banner stays until the next export, error, or
   reconnect. A cancel raises nothing.
8. **Dismissals.** Escape, Close, the scrim, and the idle footer Cancel all end the surface. While a
   cancel is unsettled they do nothing: the answering frame is the only thing that ends the wait.
9. **Inertness.** While the sheet is open the toolbar and the document are inert, the page root is
   scroll-locked, and focus returns to the Export button when the sheet closes.
10. **Without a preview tab.** Export runs in a transient session that closes afterwards; no tab,
    no leaked server (EX-6).

## Print contract

Built in `packages/core/src/export/print-surface.ts`:

- `@media print` hides `header.mdv-toolbar`, `nav.mdv-toc`, `.mdv-inspector`, `.mdv-sheet`,
  `.mdv-scrim`, `.mdv-skip-link`, `.preview-status`, `[data-mdv-actions]`, and
  `[data-mdv-copy-link]`. The selectors name this system's chrome, not the retired header and
  sidebar.
- Page setup comes from the export options: size, orientation, margins. Defaults: A4, portrait,
  20mm.
- `break-inside: avoid` on fences, tables, and figures.
- The screen's scroll boxes are undone on paper: a fence wraps its lines, and a wide table drops
  its scroll box and wraps a long cell token, so every column reaches the page's own edge. A table
  whose minimum width still exceeds the page box is clipped at the paper's edge; nothing wider can
  be printed.
- The body and fences keep the theme's background and foreground roles.
- The exported document's main landmark carries the reading surface's class
  (`.preview-body`), and each block keeps its wrapper (`data-block-id`), so the
  file keeps the same prose rules: heading sizes and their rows, block rhythm and
  measure, fence and table borders, the table's header tint, and the edge rules.
  Both names come from `packages/core/src/export/names.ts`.
- Print theme: light only. `theme.print` is still accepted and validated so an
  adapter's cell cannot break, but the document always embeds the light token
  and code sheets. The dark export ships later as its own option.
- Readiness has one owner: the document's own script. The capture driver polls
  the status attribute and never injects a second copy, so a diagram attempt
  always settles before the status is read.
- Links print in the accent with an underline, from the page's own link rule.
- No shadows, no scrims, no sticky positioning, no hover-only content: the chrome rule removes the
  only surfaces that carry them.
- Engine selection: candidates are tried in discovery order, but a `load` failure (a diagram the
  renderer rejects, a missing image) stops the search at once. Another engine would print the same
  document with different fonts, and the error would never reach the reader.

Still owed, and a violation is a bug:

- `break-inside: avoid` on blockquotes where they fit; `break-after: avoid` on headings;
  `orphans: 2; widows: 2`.
- `print-color-adjust: exact` for the chosen theme.
- Header and footer rendering. The options exist (`export.header`, `export.footer`); nothing
  renders them yet, so "no header or footer unless requested" holds only because none is built.

## Accessibility contract

- Landmarks: `header` is the banner, `main` holds the document, the panel is a non-modal
  `dialog`, the export sheet is a `dialog` with `aria-modal`. Exactly one `h1`; panel groups are
  `h3`.
- Focus: every interactive element has an instant, visible ring (2px accent, 2px offset). The skip
  link is first. The sheet moves focus in and returns it to its toggle; while it is open the toolbar
  is `inert`, `main` is `inert`, and Tab wraps at both edges, so focus cannot leave the sheet.
- Keyboard: native controls wherever one exists. The dropdown is the one authored listbox: it keeps
  the APG key set and never traps focus. Escape closes it and the sheet, and dismisses the
  non-modal panel, which never traps focus either. No Escape fires while a native picker is open.
  The outline rail is a labelled `nav` of real
  anchors with always-visible labels.
- Announcements: one polite live region (the toolbar's clipped node) receives copy success and
  failure and clears after 4s. It never paints, so an announcement cannot shift the layout.
  Banners are alerts; a diagram failure is `role="status"`. Toggle state is `aria-pressed` or
  `aria-checked`, never a visual alone.
- Contrast: 4.5:1 text, 3:1 non-text, measured in both schemes by `palette.test.ts` and in the
  browser by `contrast.spec.ts` for all six themes.
- Targets: every control carries a 44×44px hit region. Icon buttons paint at 32px; a dropdown is 44px
  tall; a field row is 44px tall; a segment paints 30px inside a 44px region; a switch paints a
  44×28 track with a 24px knob inside a 44px region. Adjacent icon buttons keep at least 12px between
  paints, so no two hit regions overlap.
- Text: all chrome in rem, so the browser's text size applies; prose in em, so the font-scale preset
  applies. AR-5 (200% zoom) remains open and must be proved before release.
- Reduced motion: the sheet, the switch, the press, and the skeleton all fall back to instant.
- Forced colours: diagrams re-colour to Canvas/CanvasText and keep their geometry; chrome uses
  system colours. System colours paint the rest-state border too, so a pressed toggle draws its
  ring at 2px rather than 1px: the state stays a shape, not a hue.

## Enforcement

What the gate proves today:

| Rule                                                                  | Proof                                                                   |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Palette pairs meet 4.5:1 text, 3:1 focus                              | `src/client/palette.test.ts`                                            |
| One palette file, two project themes, every token                     | `src/client/daisyui.test.ts`                                            |
| No colour literal outside the palette                                 | `src/client/styles.test.ts`, `palette.test.ts`                          |
| Role aliases only; one `:root`; no second palette                     | `src/client/styles.test.ts`                                             |
| Type, space, radius, and duration values come from the scales         | `src/client/design-system.test.ts`                                      |
| No `transition: all`; every duration uses a token                     | `src/client/design-system.test.ts`                                      |
| Motion is opt-in or explicitly off under reduced motion               | `src/client/design-system.test.ts`                                      |
| One focus ring painted from the focus token                           | `src/client/design-system.test.ts`                                      |
| Every system glyph declares the 24 grid and paints no fill            | `src/client/design-system.test.ts`                                      |
| The hit-target token is at least 44px                                 | `src/client/design-system.test.ts`                                      |
| Controls use the system primitives, never daisyUI components          | `src/client/design-system.test.ts`, `blocks.test.tsx`                   |
| Control names, aria state, group labelling                            | `src/client/controls.test.ts`                                           |
| Toolbar landmark, one live region, sheet semantics                    | `src/client/view/toolbar.test.ts`, `src/client/regions/regions.test.ts` |
| App shell: one h1, two groups, inspector states, inert sheet          | `src/client/app.test.tsx`                                               |
| Inspector state and storage                                           | `src/client/inspector-state.test.ts`                                    |
| One `h1` in a live page; the tab names the document                   | `e2e-a11y/design-system.spec.ts`                                        |
| Skip link lands in the document; controls keep a 44px region          | `e2e-a11y/design-system.spec.ts` (toolbar, segment, dropdown, chip)     |
| Sheet: inert toolbar, scroll lock, mounted closed sheet               | `src/client/app.test.tsx`, `e2e-a11y/export-sheet.spec.ts`              |
| The panel floats; nothing behind it moves                             | `e2e-a11y/design-system.spec.ts`                                        |
| Sheet modal at every width; Escape, Close, and the scrim return focus | `e2e-a11y/export-sheet.spec.ts`                                         |
| A wide block is a labelled tab stop; the arrows scroll it             | `e2e-a11y/a11y.spec.ts`                                                 |
| The stop goes back when the block fits again                          | `e2e-a11y/a11y.spec.ts`                                                 |
| A wide table prints every column, wrapped                             | `e2e-a11y/export-comparison.spec.ts`                                    |
| Specimen scale and column                                             | `e2e-a11y/design-system.spec.ts`                                        |
| Labels are sentence case; icon hit regions stay 44px and apart        | `e2e-a11y/design-system.spec.ts`                                        |
| Fence edge and table alignment                                        | `e2e-a11y/design-system.spec.ts`                                        |
| The code-theme background stays with the theme                        | `src/client/styles.test.ts`                                             |
| A pressed toggle keeps a shape cue, forced colours included           | `e2e-a11y/design-system.spec.ts`                                        |
| Outline rail: jump, active row, 44px rows, leading gutter             | `e2e-a11y/design-system.spec.ts`                                        |
| Axe, focus rings, contrast, typography hierarchy                      | `e2e-a11y/a11y.spec.ts`, `contrast.spec.ts`, `typography.spec.ts`       |

`bun run check:design` runs the static rules alone; `bun run check` runs them with everything else.

Still owed, and a violation is a bug:

- One primary button per surface. This toolbar has none yet. The export surface's primary is the
  toolbar's Export button, and it is the surface's only prominent action; the config surface still
  owes its own audit.
- Segmented controls hold 2–5 segments; toolbars hold at most three groups. The controls test covers
  the semantics, not the counts.
- The print contract's owed rules (`orphans`/`widows`, heading `break-after`, blockquote
  avoidance, `print-color-adjust`, and header/footer rendering) must land before print is called
  done.

## Decisions

1. **Measure over frame.** The session width is the frame; every block is capped at 48rem times the
   reading preset's factor, so a preset moves the text and not only the frame's margins, and the
   frame still caps the column. Above 72rem the rail's gutter caps the frame, so the rail never
   covers a block. Requirement TH-6 still holds for the
   frame; the reading rule is the system's. The type scale is rebased on a 1rem body, so prose and
   the session default agree: 16px text, a 48rem column, and a 64rem frame. The three presets are
   36, 48, and 64rem, which puts the default preset in the middle.
2. **`h1` demotion.** `hast.tsx` renders a document `h1` as `h2`. The toolbar keeps the page's only
   `h1`, the reading scale starts below it, and core goldens stay byte-identical.
3. **Inspector default closed.** The document is the task. The Settings button stays visible at all
   widths, so the panel is discoverable without covering text on first load. Storage key
   `preview-chrome`; the old `preview-inspector` value is read once so a preference survives.
4. **No rail, no morph.** The inspector is one shape at every width: a floating card. One shape
   was the point; a dock that becomes a sheet was a second. The card closes when focus leaves it, so
   the keyboard walk needs no trap.
5. **Error is red.** The banner uses the error role for failures and warning for reconnecting. The
   old single warning colour conflated the two.
6. **Apple-adjacent, not a clone.** System font stack, flat surfaces, one blue accent, no glass, no
   SF download, no Apple colour values. HIG supplies the rules; the palette is measured here.
7. **Four presets are not unit-audited.** `palette.test.ts` proves the two project themes. The
   browser matrix proves all six. A preset that fails contrast must be fixed or removed.
8. **Eleven inline glyphs.** Panel, sun, moon, hash, close, chevron, the outline's list glyph, the
   width glyph, copy, check, and alert. No icon dependency; one 24 viewBox at 1.5 stroke,
   `aria-hidden`, `focusable="false"`, sized by CSS. The Issues action reuses the alert glyph, so
   the toolbar now carries four icon actions and the glyph count stays eleven.
9. **Configuration is a contract; export is built.** The specimen renders the configuration
   shapes so review can see them; nothing there is wired. Export shipped in
   `packages/core/src/export`, and the print surface hides this system's chrome by class.
10. **`check:design` is inside the gate.** The static invariants above run in `bun run check`, so a
    violation blocks the branch. The browser proofs stay in `check:a11y`.
11. **The outline rail is chrome, not a sidebar.** It floats expanded in the leading gutter and
    never takes reading space from the prose. At 72rem and above the frame reserves the rail's
    gutter, so no fence or table passes under it; the gutter is reserved only when the rail
    renders, and the rail steps aside under 72rem and for a document with fewer than two headings —
    never at the cost of the 48rem measure. The floating panel sits above it rather than in it. One
    shape at rest: it never resizes on hover or focus, so nothing shifts under the pointer.
12. **Both surfaces are mounted while closed.** `hidden` keeps each out of the page but leaves
    `#preview-panel` and `#preview-export` in the DOM, so `aria-controls` resolves. The export sheet
    is the modal one: opening it makes the toolbar and `main` `inert`, locks page scroll, and wraps
    Tab at both edges. The floating inspector is non-modal and closes on focus leaving.
13. **One selection tint.** `--tint-selected` (12% accent) marks the current rail row and a pressed
    control; `--tint-selected-hover` (18%) deepens it. Two roles, one value, measured in both
    schemes, instead of a separate blue per component.
14. **A glyph is a stroke, and an overlay control is a chip.** Every icon draws on one 24 viewBox
    at 1.5 weight; the copy and check glyphs were the last filled pair and are now strokes like
    the toolbar's. A control that floats over content takes the secondary chip (surface plus
    hairline) instead of a translucent white wash, so it reads the same over any code theme. The
    icon region measures the padding box, so the hairline costs no target.
15. **The live region never paints.** The polite status node is clipped to 1×1 inside the toolbar.
    Copy feedback is the glyph swap; assistive tech gets the sentence. A visible status line grew
    the bar by 18px on every copy, and it is not worth the shift.
16. **The dropdown is the one authored listbox.** A native `<select>` cannot carry the system's
    typography, chevron, or colours, so the control is a button plus an APG listbox. The listbox is
    always in the DOM and `hidden` when closed (a valid `aria-controls`), fixed to the trigger while
    open (the inspector scrolls), and hands focus back to the trigger on Escape, a choice, or an
    outside press; Tab closes the list and continues to the next stop. Its list is a flat card on
    the field's fill, so the one elevation in the system stays the sheet's.
17. **The appearance toggle keeps both glyphs.** A swap that unmounts one icon and mounts the
    other cannot turn; both live in a 1rem grid, so the exchange is a 90° rotation plus a fade at
    `--dur-short` and the button's box never changes.

## Change log

- 2026-12-09: the surface review. Every block shares one 48rem column, so a fence, a table, a
  figure, and a diagram end on the same edge as the text; a table wider than the column scrolls
  inside it. Headings take the HIG title sizes (h2 28px, h3 24px) at semibold. The inspector is a
  floating non-modal card at every width, so opening Settings never moves the frame, the rail, or a
  line of prose, and the docked column is gone with its two thresholds (the sheet under 64rem and
  the tightened gutter from 64rem to 78.5rem). On paper a fence wraps instead of clipping, a wide
  table wraps instead of printing its scrollport, and the table's header row drops the space the
  copy chip reserves on screen. A block wider than the column is a labelled tab stop, so the
  keyboard can reach what the column hides.
- 2026-12-08: fourth review pass. A pressed toggle draws its ring at 2px under forced colours,
  where system colours paint the rest-state border too, so the state never rests on hue alone. The
  dropdown decision states focus return per close path (Tab continues to the next stop), and the
  code-theme-background row cites the static fence proof instead of two files that measure token
  colours and role pairs.
- 2026-12-07: third review pass. The docked column tightens its gutter from 64rem to 78.5rem, so the
  prose keeps 40rem at every docked width (622px → 640px at 1024). A pressed toggle paints a 1px
  accent ring, so its state no longer rests on hue. The skip link meets the 44px target. The tint
  floor reads 5.84:1, the longest dropdown list (seven code themes) is stated, and the Tab, heading
  chip, and code-theme-background sentences now match the code and the gate.
- 2026-12-06: second review pass. The rail's gutter is reserved only when the rail renders
  (`data-outline`), and the rail steps aside while the docked inspector is open below 78.5rem, so
  the 40rem measure holds at every width. The sheet contains the tab order at both edges. The
  specimen carries `aria-pressed` on its toggles, gives its two fields distinct labels, and drops
  the link-URLs switch that no requirement defines. The glyph gate now demands the 24 grid on
  every svg and no fill anywhere in `system/`, and the stale width-glyph, rail, and copy comments
  are gone.
- 2026-12-05: review fixes. The rail reserves its leading gutter at 72rem, so no wide block
  passes under it; the frame yields the room, the prose measure does not. The width glyph is stroked on the 24
  grid and the source rule now scans `system/`. The specimen uses `CloseIcon` and 12px icon gaps,
  and its rail note matches the expanded rail. A sheet that loads open takes focus. The dropdown's
  accessible name is its visible label, and the dead text-label copy path is gone. The print and
  export sections separate what ships from what is owed, and the breakpoint, radius, motion, and
  toolbar counts now match the code.
- 2026-12-04: rebased onto the export feature. The print surface hides the new chrome
  (`header.mdv-toolbar`, `nav.mdv-toc`, `aside.mdv-inspector`, `.mdv-sheet`, `.mdv-scrim`,
  `.mdv-skip-link`, `.preview-status`) instead of the retired header and sidebar; the export and
  print contracts now record that they are built. Motion and confirmation pass:
  - The appearance toggle turns between sun and moon: both glyphs share a 1rem grid, 90° plus fade
    at `--dur-short`, instant under reduced motion.
  - The toolbar's polite live region becomes a clipped 1×1 node. "Copied link" no longer grows the
    bar, and the copy chip is the visible result. A failed copy shows an alert glyph and the error
    role in the chip, so the loss of the line costs no feedback.
  - Hover, selection, and the copy check gain `--dur-micro` colour and opacity transitions, all
    opt-in under `prefers-reduced-motion`.
  - Document copy controls become secondary chips (surface + hairline, stroke glyphs, 44px target)
    instead of translucent white squares with filled glyphs; `--sm` stops adding text padding to
    icon buttons.
  - The outline rail's active row paints its full 44px target with the shared selection tint, not
    just the tick. `--tint-selected` / `--tint-selected-hover` replace the pressed button's ad-hoc
    18% / 24% mixes, and `palette.test.ts` measures text on both tints.
- 2026-12-03: the rail sits expanded and sticky, hidden under 72rem; the hover expansion and its
  layout shift are gone. The native select becomes the authored Dropdown (button + mounted listbox,
  APG keys, `--layer-dropdown`); the specimen and inspector use it.
- 2026-12-02: audit fixes. The tab names the document; the sheet contains focus and scroll; the skip
  link lands in the article; 44px regions reach every control; copy success and diagram failures
  announce; group titles are h3.
- 2026-12-01: the outline rail lands: a leading gutter rail with ticks, hover/focus labels,
  an active row, and hash navigation under the sticky toolbar.
- 2026-11-26: initial system. Toolbar + inspector replace the slim header and the floating card;
  `mdv-light`/`mdv-dark` become the default pair; the 11-step type scale, the 4pt space scale, the
  control recipes, the reading measure, and the configuration, export, and print contracts land.
