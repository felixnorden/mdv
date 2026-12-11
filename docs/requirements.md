# Markdown Viewer requirements

| Field    | Value                                                                    |
| -------- | ------------------------------------------------------------------------ |
| Status   | Draft 0.1 — single-file preview implemented; see Implementation status   |
| Baseline | `iamcco/markdown-preview.nvim` at `a923f5f` (2023-10-17), release 0.0.10 |
| Target   | v1.0, Neovim and Vim; other editors after v1.0                           |
| Audience | Maintainers, build agents, issue authors                                 |

**Normative words.** `M` means v1 is not done until the check passes. `S` means v1 should ship it; the team may defer it with a recorded decision. `C` means candidate for a later release. Each requirement has an ID. Issues must name the IDs they implement. Do not add behavior without a requirement ID.

## 1. Product

A local Markdown viewer for Neovim and Vim. It mirrors the active buffer in a browser, syncs preview scroll with the editor cursor, and exports the same rendering to PDF or HTML. It replaces `markdown-preview.nvim` with compatible commands and options, lower startup cost, and no Node, Yarn, or build step for users.

One render pipeline serves preview, HTML export, and PDF export. Editor adapters are replaceable: the server and renderer expose one documented protocol, so a future editor adds an adapter, not a second renderer.

**v1 success criteria.**

1. A configuration that uses every documented `g:mkdp_*` option renders the baseline fixture with the same visible output.
2. All `M` requirements pass their checks on macOS, Linux, and Windows.
3. A clean install needs no Node, npm, Yarn, or Python.
4. The performance budgets in section 4.9 pass on the reference machine.

**Out of scope for v1.** Browser write-back to the buffer, a hosted or shared preview service, non-Markdown source formats, and a mobile layout. Other editors are out of scope for v1, but ED-13 keeps the protocol ready for them.

## 1.1 Implementation status

Updated 2026-12-05. This records the multi-buffer slice on top of the diagram slice (Mermaid-family
fences, the two baseline translations, the visible fallbacks, the lazy engine,
the colour aliases, forced colours, and the drift check) on top of the
scroll-sync reconnect slice (link
intents, editor-path latency, reconnect and restore) on top of the view-config
slice (settings panel, icon controls, session display), the editor features plan
in `.qrspi/plans/20261029-editor-features.md`, the renderer completion plan in
`.qrspi/plans/20261025-renderer-completion.md`, the editor adapter plan in
`.qrspi/plans/20261027-editor-adapter.md`, and the earlier live preview
slice in `.qrspi/plans/20261025-feat-preview.md`. The diagram slice is built on
`.qrspi/plans/20261125-diagrams.md`; the scroll-sync slice on
`.qrspi/plans/20261030-scroll-sync-reconnect.md`. It is not the v1 release gate:
export, the session token, packaging, and most accessibility work are
still unbuilt.

| Status      | Meaning                                                                |
| ----------- | ---------------------------------------------------------------------- |
| Done        | The requirement's check passes as written, or with a named assumption. |
| Narrowed    | One clause is implemented; the rest is out of scope for this slice.    |
| Measured    | The budget was measured, outside `bun run check`; no CI gate yet.      |
| Miss        | Measured against the budget and failed; recorded as a finding.         |
| Partial     | Code exists, but the requirement's own check is not met.               |
| Not started | No implementation.                                                     |

Commands: `bun run check`, `bun run check:a11y` (the browser suites in
`packages/app/e2e-a11y` and `packages/app/e2e`, outside the gate),
`bun run check:page`, `bun run render fixtures/kitchen-sink.md`,
`bun run bench`, and `bunx playwright install chromium`.
Editor evidence runs beside the gate: `bun run editor:probe`,
`bun run editor:conformance`, `bun run editor:sessions`, `bun run editor:lifecycle`, `bun run editor:refresh`,
`bun run editor:bench`, `bun run editor:bench:installed`,
and `bun run check:pointers`. The editor server build is
`bun run build:server`; `install.sh` at the repository root builds from a checkout,
installing the workspace dependencies first on a fresh clone.

### Done

| ID    | Implemented behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RD-1  | CommonMark and GFM tables, strikethrough, autolinks, and task lists render.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| RD-6  | All four TOC markers render one nav each, with the `tocListType` list and working anchors.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| RD-7  | Emoji shortcodes, footnotes, definition lists, and `=WxH` image sizes render.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| RD-9  | Front matter is parsed, hidden, and its `title` becomes the page title.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| RD-16 | A document's front matter may declare one `mention` profile. With it the render claims only that provider's five token shapes and renders each as the author's own characters (slice 1), an offline phrase or `:name:` (slice 2), or a resolved chip through one deadline-bounded batch (slice 3). Role names need the profile's `scope`; without it a role stays literal with `scope_missing`. With no profile nothing is claimed and every byte is unchanged.                                                                                                                                                                                                                                                                                                |
| RD-17 | The closed reason set, the level-neutral `mentions` record beside the model, and the `preview.diagnostics` key with three values (`off`, `summary`, `full`). The three surfaces print the same clauses: the printing edges' standard-error lines, the page's issues card and hover tooltip, and one additive editor `diagnostics` frame.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| RD-10 | Raw HTML renders after sanitization; scripts, handlers, `iframe`, and `object` go.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| RD-12 | Every top-level block carries a 1-based inclusive source range. A diagram block carries its own range, and the golden fixture pins it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| RD-13 | Only changed blocks are patched; unchanged blocks keep DOM identity. A diagram's hash covers its body and nothing the page produces.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| TH-1  | Light and dark follow the system; the mode toggle and one page-theme picker persist per slot, and the inlined head snippet paints the stored view before the first frame.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| TH-2  | All colors are CSS variables aliased onto daisyUI tokens; the static scan recurses over every client source including `diagram/`, and every `--pele-*` name the installed renderer emits is bound by the alias layer, proved by rendering the renderer inside `styles.test.ts`; the five zoom names are excluded by name because no zoom ships.                                                                                                                                                                                                                                                                                                                                                                                                                |
| TH-9  | Load the stored theme before first paint. No flash of the wrong theme.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| TH-10 | The rendered document reads as a document: heading scale, list markers, paragraph rhythm, underlined links, table headers, and inline-code surfaces.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| TH-11 | A reader configures a per-scheme default on both appearance axes (`theme.page_light`, `theme.page_dark`, `theme.code_light`, `theme.code_dark`); one total rule resolves each of the four slots (a pick whose stamp equals the configured default, else the configured default, else the shipped default, with no configured default and a cleared stamp both spelled `null`; a stale pick stays stored and inert; an unknown name from a newer editor degrades to the shipped default); an illegal configured value is refused at setup naming the key, the value and the admitted names, while a stored name that later became illegal is treated as absent; and the exported document uses the same resolved code theme the page shows, for the print mode. |
| PT-1  | One WebSocket per page with a versioned handshake; a mismatch reports both versions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| PT-3  | Every document update carries a sequence number; stale updates are dropped. The floor is scoped to one connection: a new connection clears it, and no decoded message can.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| PT-7  | At most one pending read; superseded content is dropped.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| PT-8  | The protocol is documented and pinned by golden frames.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| AS-1  | Relative image paths resolve against the source file and map to `/local/...`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| AS-2  | Served files stay inside allowed roots; traversal and symlink escape fail.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| AS-6  | Links keep only `http`, `https`, `mailto`, and resolved local paths; hostile schemes drop.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| SE-3  | Rendered HTML is sanitized; a hostile fixture cannot execute script.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| AR-1  | One `h1`, a top-level banner, and source headings demoted below it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| AR-3  | Text contrast clears 4.5:1 in both themes, including role tokens and the line-number gutter.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| AR-4  | No diagram markup animation is adopted (the filter drops animation elements), the pending skeleton authors no keyframes, its only transition sits inside `prefers-reduced-motion: no-preference`, and the browser spec emulates `reducedMotion`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| RD-4  | Display and inline math plus mhchem render through KaTeX; malformed formulas stay visible.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| RD-14 | A patch above the viewport keeps visible text and focus.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| VF-7  | `bun run check` passes with one `bun.lock` and no npm, pnpm, or Yarn file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| VF-9  | A breaking schema edit without a protocol version bump fails the pinned baseline; an additive member passes only when the same commit lists it in the additive set. Both wires keep version `1`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| RD-2  | All eight `markdown_it` options are decoded and observable, plus the two image policy fields: `html`, `linkify`, `breaks`, `typographer`, `quotes`, `xhtmlOut`, `langPrefix`. `xhtmlOut` is validated but the serializer never emits XHTML, so its hash is inert by construction.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| RD-3  | Fenced code is painted by role variables from the sheets keyed on the colour mode; the panel offers the active mode's code-theme picker and a line-number switch; top-level fences show a Copy cluster that puts the exact source on the clipboard.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| RD-5  | Eleven Mermaid families render from `mermaid` fences and from `gantt`, `sequenceDiagram`, `erDiagram`, `graph …` first lines; `sequence-diagrams` and `flowchart` translate through a published subset with an `untranslatable` fallback; `plantuml`, `dot`, `graphviz`, `chart`, `@startuml`, and the renderer's twenty-two undrawn families show their source plus one error line under an `undrawn` or `uncovered` sentence.                                                                                                                                                                                                                                                                                                                                |
| RD-8  | Stable heading IDs with duplicate suffixes, plus a heading copy-link icon control whose URL is built from the existing id; the control stays in the tab order and reveals on hover or focus.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| RD-11 | Every image leaves as exactly one of five outcomes: data URL, relative, remote, root reference, or the shared placeholder. `assets.ts` owns the URL shape; the app owns membership and serving.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| AS-3  | Under `allowRemote: false` a remote image becomes a placeholder with no request-bearing attribute, and one placeholder per image.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| AS-5  | Core and the page build the same placeholder from `fixtures/placeholder-cases.json`; the box keeps the declared size and the authored `alt` names it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| TH-3  | One mode-scoped sheet per offerable theme is derived from bundled Shiki data; code markup names only `--mdv-token-*` variables, and selecting a light or dark theme repaints both modes without a navigation or a block replacement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ED-1  | `:MarkdownPreview`, `:MarkdownPreviewStop`, and `:MarkdownPreviewToggle` exist in Neovim and Vim, with normal-mode and insert-mode `<Plug>` maps through `<Cmd>`. `:MarkdownPreview` on an open row sends the buffer again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ED-2  | The plugin reads `preview.filetypes` and `preview.command_for_global`: a configured buffer gets the three commands and six maps, the global flag creates them for every buffer, and a configured FileType with auto-start opens one row. A plugin that loads after a buffer's FileType event sweeps the loaded buffers, so a lazy-loaded plugin still gets its commands in an open buffer.                                                                                                                                                                                                                                                                                                                                                                     |
| ED-3  | A configured FileType opens one page when `preview.auto_start` is on, in both editors.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ED-4  | Each buffer owns one row: stop or buffer deletion closes only that row's process, and auto-close is honored. Hiding a buffer keeps its page and its job, so a buffer switch in one window does not end another buffer's preview. The page's ended state is the reconnecting banner, which names the restart command from the sixth failed attempt; an `error` banner wins over it.                                                                                                                                                                                                                                                                                                                                                                             |
| ED-6  | Each buffer owns one preview session and one browser tab. Two buffers preview independently in one editor, including when one is hidden by a switch in the same window; switching back reuses the same row, job and page address; quitting ends every row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ED-7  | With `preview.combine` on, one row follows the active buffer: a switch rebinds in the same tab and process, sending the new document unless `preview.combine_auto_refresh` is off; the header and local-asset root follow the displayed member and stay when the switch sends no text; the row ends when no member remains and `preview.auto_close` is on.                                                                                                                                                                                                                                                                                                                                                                                                     |
| ED-8  | The page opens through the default browser, a named browser, a user function, or URL echo, each taking the address; a non-loopback host or exposure is refused before a process exists with one message naming PT-5; host, port, exposure and log destination travel as argv, and the configured port belongs to the earliest live row with a sibling requesting 0.                                                                                                                                                                                                                                                                                                                                                                                            |
| ED-9  | First preview starts one server as a job; stop closes standard input and ends the process; quitting the editor closes the stream and leaves no process.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ED-11 | Neovim's `:checkhealth markdown-viewer` (and `:checkhealth markdown_viewer`) and Vim's `:MarkdownViewerHealth` print the same eight fields in the same order: discovery, server path, package version, Bun version, editor wire version, opener, open session ports, and the floor verdict; each failing field is followed by its own `fix:` line. Values come from the `version` argv mode, not the wire.                                                                                                                                                                                                                                                                                                                                                     |
| ED-13 | The editor protocol is documented end to end, and a second adapter written only from `docs/editor-protocol.md` starts a server, sends a configuration and a document, opens the address, and sends one cursor update; a page observer receives `session` and a `cursor` member with a block id, line, fraction and seq.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ED-12 | A failed start, a dead server, or a version mismatch produces one message; a start failure names the log path and the editor stays responsive.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| PT-9  | The editor RPC is one compact JSON line per frame, versioned by `EDITOR_PROTOCOL_VERSION`; logs go to a file, never the frame stream; a mismatch reports both versions and ends the process.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ED-5  | Edit in each mode; assert the update count and final content. Editing refreshes the open page through one 33 ms window per editor: a cursor burst sends at most once per window, a save or `InsertLeave` sends at once, unchanged text sends nothing, and every phase's wire digest matches the final buffer.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| TH-4  | Load custom Markdown CSS and code CSS from absolute paths and apply changes without restarting the server.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| TH-5  | The page title uses the configured template with `${name}`; a front-matter title wins only when the template is default; hiding the header hides the file-name line and keeps the heading.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| TH-6  | Width and font size from the session member and the reading presets change the computed layout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SS-1  | A resolved cursor block is placed by the configured mode: middle keeps its centre at half the viewport, top at the viewport top, relative keeps the editor's fraction.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| SS-3  | Reduced motion or `scroll.smooth = false` places in one step; otherwise the placement animates.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SS-4  | A hand scroll pauses placement; the next cursor resumes it, with no client message.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| SS-9  | The nearest visible block stays stable when content above the viewport changes. The RD-14 fixtures cover this check, so no separate SS-9 measurement exists.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| SS-2  | A cursor-only move sends one page cursor member and renders nothing. The gate proves the zero-render half with an injected counter; the real-wire count runs beside the gate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| SS-6  | An anchor click scrolls the page and never leaves it; an `http`/`https` click opens a tab that reports no opener and sends no referrer, and the preview keeps its socket.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| PT-6  | On any close the page retries the same address with 250 ms doubling to a 5 s cap with jitter and no attempt limit, re-sends `hello`, `ack`, and `requestSnapshot`, and a connection that opens clears the sequence floor. The banner names `:MarkdownPreview` from the sixth failed attempt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| SE-7  | The editor opens a file link through its own command, `:split`, with no shell string and no placement read from the wire.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| PT-4  | Content updates coalesce to one per 33 ms window; an unchanged-text cursor move sends one cursor frame and zero documents, a changed move sends the document then its cursor, and `scroll.enabled = false` sends no cursor.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ED-10 | A reload restores content and the last cursor's scroll position.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| CF-4  | Both interpreters and the server produce the same four-field message from the generated format, naming key, expected value, received value and exact source spelling; a rejected value answers one `config`-stage error and the session stays open.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| CF-2  | The three commands and six `<Plug>` maps exist in both editors, in the configured filetypes or globally, and a baseline `g:mkdp_*` setting warns once per session while the value still resolves.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| CF-3  | A nested `g:mkdp_preview_options` key maps to its dotted key; an unknown nested key warns once and the rest of the configuration still resolves.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| CF-6  | A page-display change sends one session member and calls no render; a render change re-renders once from the retained text; the page displays width, font size, header, theme mode and both sheets; a reverted key restores its default.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| CF-7  | Both plugins scan the runtime path for the baseline plugin before creating a command and stop with one message that names both directories.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| CF-5  | Both editors read a Lua `setup()` table in Neovim and `g:` variables in Vim into one normalized configuration with a per-key source; the same settings from both forms produce the same values, and `packages/editor/tests/config-cases.json` replays one expectation through both interpreters.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| CF-1  | One Effect-free declaration names every §5 key once with its type, class, Vim name and default or sentinel; two generated key tables are a fresh render of it; `bun run check` compares §5 with the declaration and names the offending key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| EX-1  | `:MarkdownExport` exists in both adapters and sends one `export` frame; the CLI `export` command shares the destination rule. The default is PDF beside the source, and an explicit .html path selects HTML.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| EX-2  | The file is built from the same `DocumentModel` the preview renders; a cold headless engine navigates to a transient loopback address and prints it over CDP with no visible window.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| EX-3  | Page size, margins, orientation, print theme, code themes, TOC, header, and footer ride `export.options` and are re-validated by `exportOptionsOf`; the engine prints with `preferCSSPageSize` and no margin of its own.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| EX-4  | Readiness awaits fonts and every image; a missing local asset fails with its resolved path, and a missing diagram family fails with the family name before an engine starts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| EX-5  | The same input and options produce the same page count and extracted text; the footer template carries no date class unless requested.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| EX-6  | One transient loopback origin with its own token serves the built bytes; the job closes it and removes the temporary profile before the result frame, and no preview tab is involved.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| EX-7  | HTML leaves as one self-contained file: CSS inline, images as data URIs, fonts embedded from their first source, and served links rewritten relative to the destination. The directory form is not built.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| EX-9  | Progress frames name each stage and coalesce to one per 33 ms window; cancel interrupts the job, kills the engine, closes the origin, and leaves no file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| EX-11 | The page's toolbar primary opens one sheet whose request rides the page wire's four export frames: the closed format pair, the derived destination, one determinate bar with the stage, and a result that closes the sheet on write or returns it to idle on cancel. A preview page, a page with no session and an unnamed buffer render no control, and the browser spec drives the writer end to end.                                                                                                                                                                                                                                                                                                                                                        |
| TH-7  | A print stylesheet sets the `@page` box from the options, hides the header, actions, and sidebar, and keeps code, tables, and figures unbroken across pages.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| OP-10 | Repository modules on the runtime graph import no Node module; the only specifier left is `node:os` in the entrypoint, registered with its family in `packages/app/src/platform-residuals.ts`. The artifact's own platform layers still import Node internals, so the claim is source-level.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

### Evidence

Each bullet names the files that prove the requirement with the same ID above.
A bullet may also carry a `Boundary:` clause: what the evidence does not cover.

- **RD-1** `render/blocks.ts`, `render/__snapshots__/kitchen-sink.html`
- **RD-6** `render/toc.test.ts`, `render/blocks.test.ts`, `render-fidelity-toc.html`
- **RD-7** `render/footnotes.test.ts`, `render/image-size.test.ts`,
  one `render-fidelity-extras.html` golden
- **RD-9** `render/front-matter.ts` and its tests
- **RD-16** `mention/profile.ts`, `mention/rule.ts`, `mention/adapters.ts`, `mention/resolver.ts`,
  `mention/instant.ts`, `mention-transport.ts`, `mention-transport.test.ts`,
  `render/mentions.test.ts`, `fixtures/render-fidelity/mentions-unprofiled.md`,
  `fixtures/render-fidelity/mentions-claimed.md`,
  `fixtures/render-fidelity/mentions-malformed.md`,
  `fixtures/render-fidelity/mentions-lookup.md`,
  `fixtures/render-fidelity/mentions-unresolved-credentials.md`,
  `fixtures/render-fidelity/mentions-unresolved-failed.md`,
  `fixtures/render-fidelity/mentions-unresolved-rate.md`,
  `fixtures/render-fidelity/mentions-unresolved-rejected.md`,
  `fixtures/render-fidelity/mentions-invalid-profile.md`,
  `fixtures/render-fidelity/mentions-offline.md`,
  `fixtures/render-fidelity/mentions-scope-optional.md`,
  `render-fidelity-mentions-unprofiled.html`, `render-fidelity-mentions-claimed.html`,
  `render-fidelity-mentions-malformed.html`, `render-fidelity-mentions-lookup.html`,
  `render-fidelity-mentions-unresolved-credentials.html`,
  `render-fidelity-mentions-unresolved-failed.html`,
  `render-fidelity-mentions-unresolved-rate.html`,
  `render-fidelity-mentions-unresolved-rejected.html`,
  `render-fidelity-mentions-invalid-profile.html`, `render-fidelity-mentions-offline.html`,
  `render-fidelity-mentions-scope-optional.html`
- **RD-17** `mention/reasons.ts`, `mention/diagnostics.ts`, `render/document.ts`, `config/declaration.ts`,
  `editor-protocol.ts`, `mention/diagnostics.test.ts`, `config/key-docs.test.ts`,
  `render-command.ts`, `export/build.ts`, `editor-session.ts`, `client/diagnostics.ts`,
  `client/diagnostics.test.ts`, `client/regions/issues-card.ts`, `client/view/blocks.ts`,
  `e2e-a11y/issues.spec.ts`, `fixtures/mentions-issues.md`
- **RD-10** `render/raw-html.ts` and its tests; both-origin table in `sanitize-policy.test.ts`
- **RD-12** `render/blocks.test.ts`; `math`, `toc`,
  and `footnote` range tests; `render/diagram-block.test.ts`,
  `__snapshots__/render-fidelity-diagrams-declared-language.html`
- **RD-13** `session/block-diff.ts`, `session/document-session.ts`,
  `session/document-session.test.ts` (one upsert, unchanged block id),
  store tests; `render/diagram-block.test.ts` (the diagram hash ignores an unrelated paragraph),
  `e2e-a11y/diagrams.spec.ts` (the same `<svg>` node survives an edit)
- **TH-1** `client/page-theme.ts`, `client/boot.ts`, and their tests; manual Chromium check
- **TH-2** `client/styles.css`, `client/styles.test.ts`, `e2e-a11y/diagram-theming.spec.ts`
- **TH-9** `client/boot-snippet.test.ts`, `appearance-seed.ts` (`server.test.ts`,
  `e2e-a11y/session-display.spec.ts`: a configured pair is served in the page and painted on the first frame),
  `client/prepaint-plugin.test.ts`,
  `client/theme-sheets.test.ts` (the stored code-theme links join the head before `createRoot`)
- **TH-10** `e2e-a11y/typography.spec.ts`
- **TH-11** `packages/core/src/theme/registry.ts`, `packages/core/src/config/declaration.ts`,
  `packages/editor/tests/config-cases.json`, `client/appearance.ts`, `client/appearance.test.ts`,
  `editor-session.test.ts`, `client/theme-sheets.test.ts`, `protocol.test.ts`,
  `export/page-request.test.ts`, `export/options.test.ts`, `e2e-a11y/session-display.spec.ts`,
  `e2e-a11y/export-comparison.spec.ts`. Boundary: the server writes the configured mode and the four names into the page it serves,
  so the configured pair paints the first frame; a page served before any session frame carries no seed,
  and then the stored pick paints, as it does for a pick that is inert for the reader's config
- **PT-1** `protocol.test.ts`, `server.test.ts`
- **PT-3** `client/store.test.ts`
- **PT-7** `coalesce.ts` and its tests
- **PT-8** `docs/protocol.md`, `docs/editor-protocol.md`, `protocol.test.ts`, `editor-protocol.test.ts`,
  `editor-frames.golden.test.ts`, `fixtures/generated/editor-frames/`, `bun run editor:protocol`
- **AS-1** `client/mapper.test.ts`, `assets.test.ts`
- **AS-2** `assets.test.ts`, `server.test.ts`
- **AS-6** `render/raw-html.test.ts`, `fixtures/hostile-links.md`
- **SE-3** `render/raw-html.test.ts`, `render/sanitize-policy.test.ts`
- **AR-1** `e2e-a11y/a11y.spec.ts`; accepted `heading-order` finding on the skipped-level fixture
- **AR-3** `src/contrast.test.ts`,
  `e2e-a11y/contrast.spec.ts` (smallest 4.59 on the non-default light pair)
- **AR-4** `client/diagram/sanitize.test.ts`, `client/styles.test.ts`, `e2e-a11y/diagram-theming.spec.ts`
- **RD-4** `render/math.test.ts`, `render-fidelity-math.html`,
  `e2e-a11y/math.spec.ts` (no console errors)
- **RD-14** `client/scroll-anchor.ts`, `e2e-a11y/scroll.spec.ts`
- **VF-7** `bun run check`, `bun install --frozen-lockfile`
- **VF-9** `protocol-baseline.ts`, `protocol.test.ts`, `editor-protocol.test.ts`, `protocol-rule.test.ts`,
  `editor-frames.golden.test.ts`, `docs/protocol.md`, `docs/editor-protocol.md`
- **RD-2** `render/options.test.ts`, `render/options-render.test.ts`,
  `fixtures/render-fidelity/options-*.md`; W1 re-pin of `golden.test.ts.snap` and `renderer.test.ts.snap`
- **RD-3** `render/highlight.test.ts`, `client/display.test.ts`, `client/controls.test.ts`,
  `e2e-a11y/themes.spec.ts`; W3 re-pin. Boundary: nested fences get no copy control or numbers
- **RD-5** `packages/core/src/diagram/families.ts`, `packages/core/src/diagram/classify.ts`,
  `packages/core/src/diagram/translate.ts`, `packages/core/src/render/diagram-body.ts`,
  `render-fidelity-diagrams-declared-language.html`, `render-fidelity-diagrams-first-line.html`,
  `render-fidelity-diagrams-translations.html`, `render-fidelity-diagrams-uncovered.html`,
  `e2e-a11y/diagrams.spec.ts`, `bun run check:diagram-families`
- **RD-8** `client/content-actions.test.ts`, `client/controls.test.ts`,
  `fixtures/render-fidelity/duplicate-headings.md`. Boundary: controls attach to nested headings too; core markup and hashes are untouched
- **RD-11** `render/assets.test.ts`, `app/src/assets.test.ts`, `app/src/server.test.ts`,
  eight `images-*.md` fixtures. Boundary: no runtime image-root surface ships,
  so `/image-root/*` answers 404; the OS matrix clause stays the recorded assumption
- **AS-3** `render/assets.test.ts`,
  `client/placeholder.test.ts`. Boundary: the browser's zero-non-local-request count is unverified since the React e2e suite was removed; the placeholder attributes are proven,
  the request count is not.
- **AS-5** `render/assets.test.ts`, `client/placeholder.test.ts`,
  `e2e-a11y/placeholder.spec.ts` (120x80 box)
- **TH-3** `render/theme-sheets.test.ts`, `theme-options.test.ts`,
  `e2e-a11y/themes.spec.ts`; `bun run themes:generate` drift check. Boundary: each selector offers only its own mode,
  and each key admits only its own scheme
- **ED-1** `tests/conformance.lua`, `packages/editor/vim/tests/conformance.vim`,
  `lua/markdown_viewer/session.lua`,
  `packages/editor/vim/autoload/markdown_viewer/session.vim`; `bun run editor:conformance`. `:MarkdownPreview` re-sends the bound buffer even when unchanged; on another buffer it is inert and silent,
  so an unnamed or switched buffer now produces no message,
  and the row moves only by stopping it and previewing again.
- **ED-2** `packages/editor/tests/load-cases.json` (the late-load case),
  `packages/editor/tests/session-cases.json`, both conformance replays,
  `bun run editor:sessions`; `packages/editor/{nvim,vim}/plugin/markdown_viewer.*`. Boundary: a Vim buffer that refuses entry (modified,
  no `hidden`) keeps no commands until its next FileType event.
- **ED-3** `packages/editor/tests/session-cases.json`, both conformance replays,
  `bun run editor:sessions`.
- **ED-4** `packages/editor/tests/session-cases.json` (hide keeps both rows, delete closes one,
  delete with auto-close off keeps one), both conformance replays, `client/store.test.ts`,
  `client/reconnect-copy.test.ts`,
  `bun run editor:sessions` (REAL switch and delete in Neovim and Vim). Boundary: the adapter's dead-server message is unchanged,
  so AR-6 stays the terminal surface on the editor side; `preview.auto_close` no longer ends a row on `BufHidden`,
  and the Vim adapter now honors the key on buffer deletion.
- **ED-6** `packages/editor/tests/session-cases.json` (hide keeps,
  switch away and back with `BufWritePost` sending the new text, delete closes,
  two rows after stop), both conformance replays,
  `bun run editor:sessions` (REAL single-window switch and post-switch send in Neovim and Vim).
- **ED-7** `packages/editor/tests/session-cases.json` (combine cases,
  including deleting an old member after a switch and every member unloading with auto-close on and off),
  both conformance replays, `packages/app/src/sources/frame-source.test.ts`,
  `packages/app/src/editor-session.test.ts` (rebind member),
  `bun run editor:sessions` (real combine switch). Boundary: the real combine run checks one row and one address; the title and content change stay on the conformance replay.
- **ED-8** `packages/app/src/cli.test.ts`, `packages/editor/tests/opener-cases.json` (default, named,
  user function, echo, refusal, sibling port, foreign holder), both conformance replays,
  `bun run editor:sessions` (port rule). Boundary: loopback only; the Windows clause and per-OS opener argv are unverified (dated note).
- **ED-9** `scripts/editor-lifecycle.ts`, both adapter conformance runs, `bun run editor:sessions`,
  the three `editors` CI jobs
- **ED-11** `lua/markdown_viewer/health.lua`,
  `lua/markdown-viewer/health.lua` (the hyphen shim Neovim's health resolver needs),
  `packages/editor/vim/autoload/markdown_viewer/health.vim`,
  `scripts/editor-health.ts` (runs `:checkhealth markdown-viewer` and compares its order),
  `packages/editor/tests/config-cases.json`, `packages/app/src/cli.test.ts`,
  `packages/app/src/version-report.ts`,
  `bun run editor:health`. Boundary: Vim has no health runtime at 8.2 or 9.2,
  so the Vim route is the command; the Neovim health name resolves on the current-version CI job only; a report reads the configured binary's `version` output,
  and a stale binary shows `unknown` with its fix.
- **ED-13** `docs/editor-protocol.md`, `packages/editor/tests/protocol-adapter/adapter.ts`,
  `scripts/editor-protocol.ts`, `packages/editor/src/editor-assets.test.ts`,
  `bun run editor:protocol`.
- **ED-12** `packages/app/src/editor-session.test.ts`, `scripts/editor-lifecycle.ts`,
  `bun run editor:conformance`
- **PT-9** `editor-frame.test.ts`, `editor-session.test.ts`, `log-sink.test.ts`,
  `scripts/editor-lifecycle.ts`
- **ED-5** `lua/markdown_viewer/refresh.lua`, `packages/editor/vim/autoload/markdown_viewer/refresh.vim`,
  `packages/editor/tests/refresh-cases.json`,
  `scripts/editor-refresh.ts`. Boundary: `CursorHold` rides `updatetime` (4 s default) as a backstop; one row only; no `TextChanged` or `TextChangedI` trigger,
  so an edit that leaves the cursor in place shows at the next `InsertLeave`, save,
  or `CursorHold`; insert-mode typing costs up to one full-document send per 33 ms window,
  with the recorded rate printed and no budget claimed; `:bdelete` and `:bwipeout` end the row through the one teardown; Vim's delivery is proven by the case file,
  not by a recorded run.
- **TH-4** `client/session.ts`, `client/theme-sheets.test.ts`,
  `server.ts`'s `/stylesheet/<slot>/<hash>` route, `server.test.ts`,
  `e2e-a11y/session-display.spec.ts`; `bun run check:a11y`.
- **TH-5** `config/declaration.ts`, `render/preview-title.ts`, `client/session.ts`,
  `client/session.test.ts`, `e2e-a11y/session-display.spec.ts`.
- **TH-6** `client/session.ts`, `client/session.test.ts`, `client/view-presets.test.ts`,
  `client/styles.css`, `e2e-a11y/session-display.spec.ts`.
- **SS-1** `client/sync-scroll.ts`, `e2e-a11y/scroll-sync.spec.ts` (20 positions × 3 modes).
- **SS-3** `client/sync-scroll.ts`, `e2e-a11y/scroll-sync.spec.ts` (one recorded `scrollTo` call).
- **SS-4** `client/sync-scroll.ts`, `e2e-a11y/scroll-sync.spec.ts`.
- **SS-9** `client/scroll-anchor.ts`, `e2e-a11y/scroll.spec.ts` (reused from RD-14)
- **SS-2** `packages/app/src/editor-session.test.ts` (zero-render cursor case),
  `bun run editor:refresh` (one cursor, zero documents). Boundary: the counter is a test double,
  not a metric.
- **SS-6** `packages/app/src/client/hast-props.ts`,
  `packages/app/e2e-a11y/links.spec.ts`. Boundary: "opens the default browser" is a new tab in the browser already showing the preview,
  with no opener and no referrer.
- **PT-6** `packages/app/src/client/transport.test.ts`, `packages/app/src/client/store.test.ts`,
  `packages/app/e2e-a11y/reconnect.spec.ts`,
  `packages/app/src/server.test.ts`. Boundary: same-address restart only, close-only liveness,
  retries forever while the page is open; the attempt counter resets on the first decoded message,
  so a socket that accepts and closes still backs off. The `hello`,
  `ack` and `requestSnapshot` re-send has no unit test since the React suite's socket test was removed; `packages/app/e2e-a11y/reconnect.spec.ts` proves the recovery end to end.
- **SE-7** `packages/editor/tests/session-cases.json` (the effect),
  both conformance replays (the `:split` command itself),
  `packages/app/e2e-a11y/links.spec.ts`. Boundary: non-Markdown targets stay with the asset route and AS-4 stays open.
- **PT-4** `packages/editor/tests/cursor-cases.json`, both conformance replays,
  `scripts/editor-refresh.ts` (one cursor, zero documents),
  `editor-session.test.ts`. Boundary: the 16 ms cursor-only verdict is unmeasured (PF-4).
- **ED-10** `server.ts`'s cursor replay, `client/sync-scroll.ts`, `e2e-a11y/scroll-sync.spec.ts`.
- **CF-4** `packages/editor/tests/config-cases.json`, `config/validate.test.ts`,
  `editor-session.test.ts`.
- **CF-2** `packages/editor/tests/config-cases.json`, `packages/editor/tests/load-cases.json`,
  both conformance replays. Boundary: the baseline `<Plug>` spelling stays unverified offline.
- **CF-3** `packages/editor/tests/config-cases.json`, `lua/markdown_viewer/config.lua`,
  `packages/editor/vim/autoload/markdown_viewer/config.vim`, both conformance replays.
- **CF-6** `packages/app/src/editor-session.test.ts`,
  `packages/editor/tests/session-cases.json` (revert case),
  `packages/editor/tests/config-cases.json`, `packages/app/src/client/session.test.ts`,
  `e2e-a11y/session-display.spec.ts`.
- **CF-7** `packages/editor/tests/load-cases.json`, `plugin/markdown_viewer.lua`,
  `packages/editor/vim/plugin/markdown_viewer.vim`, `bun run editor:conformance`.
- **CF-5** `lua/markdown_viewer/config.lua`, `packages/editor/vim/autoload/markdown_viewer/config.vim`,
  `packages/editor/tests/config-cases.json`, `bun run editor:conformance`.
- **CF-1** `config/declaration.test.ts`, `config/key-docs.test.ts`,
  `packages/editor/src/render-config.test.ts`,
  `lua/markdown_viewer/generated/config.lua`. Boundary: the §5 tables stay hand-written prose.
- **EX-1** `packages/editor/tests/export-cases.json`, both conformance replays,
  `packages/app/src/export/target.ts`, `packages/app/src/cli.ts`
- **EX-2** `packages/app/src/export/build.ts`, `packages/app/src/export/capture.ts`,
  `packages/app/src/export/cdp.ts`, `packages/app/e2e-a11y/export-comparison.spec.ts`
- **EX-3** `packages/core/src/export/options.test.ts`, `packages/core/src/export/page-box.test.ts`,
  `packages/app/src/export/capture.test.ts`
- **EX-4** `packages/core/src/export/readiness.ts`, `packages/core/src/export/shell-scripts.ts`,
  `packages/app/src/export/resolver.ts`, `packages/app/src/export/families.ts`
- **EX-5** `scripts/pdf-regression.ts`, `packages/app/bench/pdf-regression.json`
- **EX-6** `packages/app/src/export/origin.ts`, `packages/app/src/export/job.ts`,
  `packages/app/src/export/job.test.ts`
- **EX-7** `packages/core/src/export/self-contained.ts`, `packages/core/src/export/export-golden.test.ts`,
  `packages/app/src/export/resolver.ts`
- **EX-9** `packages/app/src/export/stages.ts`, `packages/app/src/export/job.ts`,
  `packages/editor/tests/export-cases.json`
- **EX-11** `packages/core/src/protocol.test.ts`, `packages/app/src/client/store.test.ts`,
  `packages/app/src/client/regions/export-sheet.test.ts`,
  `packages/app/e2e-a11y/export-sheet.spec.ts`,
  `packages/app/src/export/page-request.test.ts` (the request's option envelope),
  `packages/app/src/editor-session.test.ts` (the cancel stops only its own carrier's export)
- **TH-7** `packages/core/src/export/print-surface.ts`, `packages/core/src/export/print-surface.test.ts`,
  `packages/app/e2e-a11y/export-comparison.spec.ts`
- **OP-10** `packages/app/src/graph-specifiers.test.ts` walks both entries inside `bun run check` and fails naming the module and the specifier; the register names the prose families (spawn,
  stdio, executable path, environment reads) that no walk can check.

### Configuration keys

Every §5 key appears once. A behaviour key compares a render or a live page; an
accept-and-validate key compares its normalized value. The class is the one the
declaration carries.

| Key                            | Class        | Disposition                     |
| ------------------------------ | ------------ | ------------------------------- |
| `assets.allow_remote`          | render       | behaviour: AS-3                 |
| `assets.allowlist`             | render       | accept-and-validate: AS-2       |
| `assets.image_root`            | endpoint     | behaviour: AS-1                 |
| `browser.name`                 | editor       | behaviour: ED-8                 |
| `browser.open_function`        | editor       | behaviour: ED-8                 |
| `export.footer`                | process      | accept-and-validate: EX-3       |
| `export.format`                | process      | accept-and-validate: EX-1       |
| `export.header`                | process      | accept-and-validate: EX-3       |
| `export.margins`               | process      | accept-and-validate: EX-3       |
| `export.page_size`             | process      | accept-and-validate: EX-3       |
| `export.toc`                   | process      | accept-and-validate: EX-3       |
| `logging.level`                | process      | accept-and-validate: SE-8       |
| `preview.auto_close`           | editor       | behaviour: ED-4                 |
| `preview.auto_start`           | editor       | behaviour: ED-3                 |
| `preview.combine`              | editor       | behaviour: ED-7                 |
| `preview.combine_auto_refresh` | editor       | behaviour: ED-7                 |
| `preview.command_for_global`   | editor       | behaviour: ED-2                 |
| `preview.content_editable`     | process      | accept-and-validate: SE-10      |
| `preview.diagnostics`          | page-display | behaviour: RD-17                |
| `preview.filetypes`            | editor       | behaviour: ED-2                 |
| `preview.font_size`            | page-display | behaviour: TH-6                 |
| `preview.options`              | container    | container: CF-3, children below |
| `preview.page_title`           | page-display | behaviour: TH-5                 |
| `preview.refresh_slow`         | editor       | behaviour: ED-5                 |
| `preview.show_filename`        | page-display | behaviour: TH-5                 |
| `preview.width`                | page-display | behaviour: TH-6                 |
| `render.flowchart`             | render       | accept-and-validate: RD-5       |
| `render.hide_front_matter`     | render       | accept-and-validate: RD-9       |
| `render.katex`                 | render       | accept-and-validate: RD-4       |
| `render.markdown_it`           | render       | behaviour: RD-2                 |
| `render.mermaid`               | render       | accept-and-validate: RD-5       |
| `render.plantuml`              | render       | accept-and-validate: RD-5       |
| `render.sequence_diagrams`     | render       | accept-and-validate: RD-5       |
| `render.toc`                   | render       | accept-and-validate: RD-6       |
| `scroll.enabled`               | editor       | behaviour: SS-1                 |
| `scroll.mode`                  | page-display | behaviour: SS-1                 |
| `scroll.smooth`                | page-display | behaviour: SS-3                 |
| `security.allow_html`          | render       | behaviour: RD-10                |
| `server.echo_url`              | endpoint     | behaviour: ED-8                 |
| `server.open_ip`               | endpoint     | behaviour: ED-8                 |
| `server.open_to_the_world`     | endpoint     | behaviour: ED-8                 |
| `server.port`                  | endpoint     | behaviour: ED-8                 |
| `theme.code_css`               | page-display | behaviour: TH-4                 |
| `theme.code_dark`              | page-display | behaviour: TH-11                |
| `theme.code_light`             | page-display | behaviour: TH-11                |
| `theme.markdown_css`           | page-display | behaviour: TH-4                 |
| `theme.mode`                   | page-display | behaviour: TH-1                 |
| `theme.page_dark`              | page-display | behaviour: TH-11                |
| `theme.page_light`             | page-display | behaviour: TH-11                |
| `theme.print`                  | process      | accept-and-validate: TH-7       |

No member of `render.mermaid`, `render.sequence_diagrams`, `render.flowchart`, or
`render.plantuml` is projected into any renderer option, by design. The four
keys stay declared, validated, and inert.

`preview.diagnostics` is page-display, and it governs the page and the editor's
diagnostics only: the `render` and `export` commands have no configuration
source and always reduce at `summary`.

### Narrowed

| ID   | Implemented clause                                                                                                                                                                                                                                   | Left out                                                                                                                                                                       |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PT-2 | `ready`, `snapshot`, `patch`, `error`, `hello`, `ack`, `requestSnapshot`, `link`; the page `session` and `cursor` members and the editor `configuration` and `cursor` members; new block kinds are additive, so no golden frame moved.               | The client→server scroll, export and theme messages.                                                                                                                           |
| PF-4 | One-paragraph edit to the next paint. The editor-path file edit now has a browser figure (see Measured).                                                                                                                                             | The 16 ms cursor-only verdict is unmeasured; the cursor path exists.                                                                                                           |
| SS-7 | A local Markdown link opens the target buffer in a split beside the source. The page suppresses the navigation and sends one `link`; the server resolves it through the shipped containment rule and refuses a missing file or a directory silently. | "Optionally in a new preview", with no §5 key added. Inert: a preview-mode click on a Markdown route, because no sink is attached.                                             |
| SS-8 | Reload, a reported restore (live socket or a fresh connection), and a fragment step back onto the same document.                                                                                                                                     | Any cross-document back, because the page creates no history entry.                                                                                                            |
| TH-8 | Forced colours are implemented at the renderer boundary: `client/styles.css` hands closed shapes, strokes, and text to `Canvas`/`CanvasText`, and the browser spec proves it by Chromium emulation.                                                  | A Windows high-contrast run on text and borders remains manual.                                                                                                                |
| VF-4 | Page count, extracted text, and the A4 portrait and landscape viewports are asserted from the PDF itself, and two exports must agree.                                                                                                                | The **image diff is a documented miss — no rasteriser, threshold, or reference corpus exists in this repository and this session invents none.**                               |
| OP-9 | The engine is off the preview install path and discovery prefers an installed browser (`packages/app/src/export/discovery.ts`).                                                                                                                      | **The download branch is a documented miss**: this session ships no downloader, no checksum, and no size prompt; the refusal message names that fix rather than performing it. |

### Measured

| ID             | Measured                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Budget                 | Verdict                                                                                                            |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| PF-3           | First paint 85 ms p95 with a warm browser; the baseline was re-recorded at 85 ms after the daisyUI stylesheet and the affordance markup landed (was 69 ms).                                                                                                                                                                                                                                                                                                                                                                               | 700 ms; 2 s launch     | Pass for the warm clause; launch clause unmeasured                                                                 |
| PF-5           | 1 MB paint 457 ms p95; 1 MB update 49 ms p95; the baseline was re-recorded at 457 ms with the same change (was 414 ms).                                                                                                                                                                                                                                                                                                                                                                                                                   | 2500 ms; 250 ms        | Pass                                                                                                               |
| PF-7           | JS 103.0 KB gzip initial closure (printed by `check:bundle`; per-family chunks are excluded by definition, and a first `flowchart` drawing costs about 56 kB of post-paint transfer); CSS 18.2 KB gzip (91.4 KB raw). `bun scripts/measure-css.ts` splits it: framework 3.49 KB gzip, app stylesheet 2.18 KB, KaTeX 3.54 KB, 11 theme sheets 0.90 KB; parts are standalone, so they do not sum to the bundle.                                                                                                                             | 200 KB; 500 KB         | Pass; KaTeX fonts are separate files                                                                               |
| PF-10          | p95 per window from `measure:arms` on the recording machine, compared by hand with the previous record. That baseline was recorded with the retired `bench:browser`; PF-3 moved 69 → 85 ms and PF-5 paint 414 → 457 ms when it was re-recorded.                                                                                                                                                                                                                                                                                           | previous record        | Measured; no CI gate                                                                                               |
| PF-1           | `nvim --startuptime` median 6.653 ms without the plugin and 7.410 ms with it, delta 0.757 ms over 10 runs; no server process exists before the first command. Machine: Apple M1 Max, macOS 25.6.0 arm64; commit `4f003d5`.                                                                                                                                                                                                                                                                                                                | 10 ms                  | Pass                                                                                                               |
| PF-2           | Installed binary spawn to the server's bind line p50 84 ms, p95 88 ms over 20 runs; source fallback p50 182 ms, p95 191 ms. Machine: Apple M1 Max, macOS 25.6.0 arm64; working tree after the Oniguruma switch.                                                                                                                                                                                                                                                                                                                           | 300 ms p95             | Pass; the bind line carries epoch ms and no address                                                                |
| PF-2 (finding) | Installed binary spawn to `ready` over the same 20 runs p50 174 ms, p95 178 ms; source fallback p50 278 ms, p95 291 ms. The first render is about 100 ms after the Oniguruma switch; it was about 1.15 s with the JavaScript regex engine. Not a budget.                                                                                                                                                                                                                                                                                  | finding, no budget     | Recorded; PF-2 measures spawn to bind                                                                              |
| PF-6           | Compiled server idle at 189 MiB for a 100 KB page and 330 MiB after a 1 MB render; source runs 220 MiB and 362 MiB. Compared against the OD-16 bounds of 250 MB and 400 MB; the import floor alone is about 50 MiB. Machine: Apple M1 Max, macOS 25.6.0 arm64.                                                                                                                                                                                                                                                                            | 250 MB; 400 MB (OD-16) | Pass for both RSS bounds; idle CPU and the 150 MB page heap are unmeasured                                         |
| PF-4           | Editor-path document frame to the next paint: 47.0 ms p95 over 20 samples, printed by the spec and asserted at or under the budget. Machine: Apple M1 Max, macOS 25.6.0 arm64.                                                                                                                                                                                                                                                                                                                                                            | 100 ms p95             | Pass; the figure excludes the adapter's 33 ms coalescing window, and the 16 ms cursor-only clause stays unmeasured |
| PF-8           | 100 KB diagram-bearing p95 1059 ms, 100 KB plain 921 ms, 1 MB plain 3088 ms over 20 cold-engine runs; the baseline recorded 1399 / 1205 / 3444 ms. Measured on the export request frame to the result frame, so the adapter's own send latency and the editor's process start are excluded, as PF-4 excludes the 33 ms coalescing window. The worst case is `fixtures/generated/100kb-diagrams.md`; it fetches no remote image, so the 750 ms remote allowance is not spent. Machine: Apple M1 Max, macOS 27.2.0 arm64; commit `a1a5fd9`. | 2700 ms; 13500 ms      | Pass                                                                                                               |

Reference fixture render medians: kitchen-sink 3.3 ms, 100 KB 19.0 ms, 1 MB
143.7 ms. A 1 MB patch is 0.5 KB; its snapshot is 3.6 MB.

Re-measured 2026-10-26 after the renderer-fidelity work (math, footnotes,
definition lists, emoji, and the image rule now run on every parse):
kitchen-sink 3.9–5.5 ms, 100 KB 20.6–26.2 ms, 1 MB 149.8–157.1 ms. The 1 MB row
stays inside the 20 % tolerance; the kitchen-sink row's spread crosses it at the
top of the range, which is recorded as a finding. Budgets are unchanged.

Re-measured 2026-10-27 after role markup and theme sheets: kitchen-sink
3.8–4.2 ms, 100 KB 16.5–18.4 ms, 1 MB 135.4–142.1 ms. The drift check adds
about 1.4 s to a 6.7 s `bun run check`. The two image stamps raise the
kitchen-sink snapshot from 22.4 KB to 22.7 KB; the role markup removes the
inline `--shiki-*` pairs from every code block.

### Miss

| ID                  | Measured                                                                                                                                                                                                                                          | Budget             | Result                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------- |
| PF-6 (import probe) | Root named imports and dedicated subpaths produce the same 71 KB bundle (47 vs 46 modules) and byte-identical 62.4 MB compiled probes. Raw import RSS: 10.2 MB none, 28–37 MB for the Effect-only subpath, 48–51 MB used subpaths, 51–57 MB root. | finding, no budget | Dedicated imports save at most 2–6 MiB and cannot close the RSS gap; OD-16 raised the bound instead. |
| PF-6 (per session)  | Each live row runs its own server process, so two rows multiply the per-process cost. The OD-16 multiplier clause bounds two live rows at twice the 100 KB figure.                                                                                | finding, no budget | The per-page process rule replaces the per-editor process; the gate does not measure the multiplier. |

### Partial

| ID   | Exists                                                                                                                                                                                                                                                                                                                                                                              | Missing                                                                                                                                                            |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SE-6 | File roots enforced on the HTTP asset route, the link sink reuses the same containment before it opens a buffer, and every export read passes `resolveAsset` through the same root check (`packages/app/src/export/resolver.ts`).                                                                                                                                                   | A symlink-specific export probe is not written; the shared rule is unit-tested on the HTTP and link paths.                                                         |
| VF-1 | Renderer, protocol codecs, path resolution, and export options have unit tests (`packages/core/src/export/options.test.ts`, `packages/core/src/export/page-box.test.ts`).                                                                                                                                                                                                           | The full page-size and theme matrix has no exhaustive unit test; the regression script covers one A4 portrait and one landscape export.                            |
| VF-3 | Playwright covers preview, edit, theme switch, scroll preservation, cursor placement in the three modes, link intents, reconnect, restore, the editor-path latency figure, the diagram matrix, and the export readiness and preview-versus-file specs (`packages/app/e2e-a11y/export-readiness.spec.ts`, `packages/app/e2e-a11y/export-comparison.spec.ts`).                        | The PDF path itself is not driven by Playwright; capture is unit-tested and the PDF is checked by `scripts/pdf-regression.ts`.                                     |
| VF-2 | `editor-session.test.ts` runs the frame loop, the start order, and every lifecycle path with injected streams and no editor; `scripts/editor-lifecycle.ts` runs a real process.                                                                                                                                                                                                     | The adapter conformance runs in the three `editors` CI jobs and locally, not in `bun run check`.                                                                   |
| SE-8 | The log sink caps the file and the lifecycle grep finds no document text or page address.                                                                                                                                                                                                                                                                                           | Rotation and cleanup wait for OP-7; the directory keeps one file per process.                                                                                      |
| AR-2 | Every panel control and copy affordance is a native `button` or `select` with a `:focus-visible` outline of 2 px at `--color-accent` (`client/styles.css`, the `:focus-visible` rule); the panel and the icon controls have browser specs.                                                                                                                                          | No tab-through test asserts that every control is reachable, and no test measures the ring at 3:1.                                                                 |
| OP-2 | A compiled Bun binary embeds the runtime; `bin/mdv-<os>-<arch>` in the plugin runs with no Node.                                                                                                                                                                                                                                                                                    | A clean VM with none of Node, npm, Yarn, or Python and a published platform artifact are untested.                                                                 |
| OP-3 | `install.sh` at the repository root downloads `mdv-<os>-<arch>.tar.gz` plus `.sha256` and verifies the checksum; when the download cannot happen it builds from the checkout, running `bun install --frozen-lockfile` when `node_modules` is missing. `packages/editor/src/install-sh.test.ts` pins all seven paths. Protocol mismatch is covered by `scripts/editor-lifecycle.ts`. | No tag has been cut, so the release assets do not exist yet; one-command install is untested on three platforms; Windows `.exe` discovery is unit-tested, not run. |

### Not started

- **Rendering:** RD-15 (plugins).
- **Scroll sync:** SS-5.
- **Theming and export:** EX-8, EX-10.
- **Assets and protocol:** AS-4, AS-7, PT-5, PT-10.
- **Performance:** PF-9.
- **Security:** SE-1, SE-2, SE-4, SE-5, SE-9, SE-10, SE-11.
- **Packaging and accessibility:** OP-1, OP-4 to OP-8, AR-5, AR-6.
- **Verification:** VF-5, VF-6, VF-8.

Recorded assumptions from this slice:

- RD-1's "CommonMark 0.31" claim is unverified; the golden fixtures are the evidence.
- Local SVG files download rather than render inline; `data:image/svg+xml` still renders.
- No CSP header. Loopback binding and the served-file content policy are the only controls.
- The 2 s browser-launch clause in PF-3 is unmeasured; the bench uses a warm browser.
- 2026-10-30: opener forms. The echo, named-browser, user-function and default forms are replayed from `opener-cases.json`; only the default form was exercised on this machine (macOS). Per-OS argv and the Windows clause stay unverified. The endpoint stays on loopback and exposure is refused naming PT-5.
- PF-6 cannot be fixed by import style: root and subpath Effect imports are byte-identical in the compiled probe, and the import floor is about 50 MiB. OD-16 raised the RSS bound to the measured values instead of changing the process model. The idle CPU clause and the 150 MB page heap stay unmeasured.
- `fs.watch` is verified on macOS only; directory watch, debounce, re-read, and hash filtering make event differences a latency cost, not a correctness one.
- 2026-10-30: SS-2. The gate's proof is an injected render counter, not a production metric; the real-wire count of one cursor and zero documents runs in `bun run editor:refresh` beside the gate.
- 2026-10-30: SS-8 history. The page creates no history entry and no history state, so its back and forward are the browser's own fragment entries and bfcache restores; a cross-document back does not exist. The browser owns scroll restoration after a fragment step back, and the recording engine keeps the fragment's offset; the spec asserts the same document and no reload.
- 2026-10-30: PF-4 editor path. The figure is measured from document frames the harness writes, so it excludes the adapter's 33 ms coalescing window and is not typing latency.
- 2026-10-30: preview-mode links. A click on a Markdown route in preview mode is inert, because no link sink is attached and the page cannot learn whether one is.
- 2026-10-30: page golden. The intent attribute re-pins `packages/app/src/client/__snapshots__/blocks.html` with `data-mdv-link="markdown"` on its link fixture; no core render golden moved.
- 2026-10-30: SS-2 evidence timing. `bun run editor:refresh` closes the live row through the session before `qall!`, so the stub's close record is written before Neovim can kill the job; the unchanged-phase counts stay one cursor and zero documents.
- 2026-11-29: page export shutdown. `HttpServer.serve` returns an Effect with `R = Scope`, so its result must be awaited for the serve scope to close; `packages/app/src/server.ts` discards it. Bind through `scope.fork` or await the serve effect before closing, which changes shutdown behaviour and is out of this branch's scope.
- 2026-12-05: multi-buffer tabs. `preview.auto_close` now ends a row on `BufDelete` or `BufWipeout`, not on `BufHidden`. A buffer switch in one window hides the old buffer but keeps its job and page, so each buffer keeps its own browser tab; switching back reuses the same address. A combine row still ends when its last loaded member unloads and `preview.auto_close` is on. The `hiding a buffer keeps both rows`, `switching away and back keeps the row and sends the new text`, `deleting a buffer with auto-close ends only its row`, `deleting the old member after a combine switch keeps the row`, `a combine row ends when every member unloads`, and `a combine row stays when auto-close is off` cases pin the behavior, and both real runs print `REAL <editor> switch keeps row`.

Editor adapter boundaries:

- The page protocol gains the export conversation at version `1`: four additive
  tags, two optional `session` members, and one optional `error` member. No
  existing page frame is renamed or retyped, and `PROTOCOL_VERSION` stays `1`. The
  editor message set carries its own `EDITOR_PROTOCOL_VERSION` beside it, so no
  page client breaks.
- The floor is Vim 8.2.1978 and Neovim 0.10.4, measured in the three `editors`
  CI jobs. Locally the probe reports `has('patch-8.2.1978')` = `1` on Vim 9.2 and
  Neovim 0.12.6; both codecs round-trip a golden frame and a 1 MB document.
- Not tested by this slice: no editor runs inside `bun run check`; no formatter
  or linter reads `.lua` or `.vim`; Windows pipe and job semantics are unverified;
  the log directory accumulates one file per process until OP-7; the baseline
  `<Plug>` spelling is unverified offline (CF-2); Vim's decoder drops `\u0000`, so
  no frame carries a NUL; the install hook needs a release asset or Bun to
  build, and no tag has published one yet (OP-3); and the local-asset
  root follows the displayed
  member's document path, so a rebind with `preview.combine_auto_refresh = false`
  keeps the previous root and header until the text changes.
- No dependency was added: the wire uses the repository's JSON codec and root
  scripts import core by relative source path.

## 2. Baseline analysis

### 2.1 How markdown-preview.nvim works

- `plugin/mkdp.vim` and `autoload/mkdp/*.vim` start a Node process from the editor over RPC (`autoload/mkdp/rpc.vim`).
- Node attaches to the editor with `@chemzqm/neovim`, serves HTTP and Socket.IO, and relays buffer content (`src/attach/index.ts`, `app/server.js`).
- The browser loads a static Next.js export and renders Markdown with `markdown-it` on the client (`app/pages/index.jsx`).
- A refresh sends all buffer lines, the cursor, window height, theme, and options. The client parses and renders the whole document again (`app/pages/index.jsx`).
- Scroll sync maps the cursor line to elements with `data-source-line` and animates the scroll position (`app/pages/linenumbers.js`, `app/pages/scroll.js`).
- The repository contains about 6.9 MB of static assets in `app/_static` and 2.0 MB of Next.js output in `app/out` (`du -sh` at `a923f5f`).
- Install downloads a prebuilt `pkg` binary from GitHub Releases (`app/install.sh`). Without that binary, install needs Node, Yarn, and a local build.

### 2.2 Capability baseline

| Area            | Baseline behavior                                                                                              | v1 target                                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Editor commands | `:MarkdownPreview`, `:MarkdownPreviewStop`, `:MarkdownPreviewToggle`; `<Plug>` maps for normal and insert mode | Keep names and maps as compatibility aliases                                                                                |
| Filetypes       | `g:mkdp_filetypes`, default `markdown`; optional global command                                                | Same, with typed validation                                                                                                 |
| Lifecycle       | Auto-start, auto-close on `BufHidden`, start on first use, stop on `VimLeave`                                  | Auto-start, auto-close on buffer delete, start on first use, stop on `VimLeave`; a hidden buffer keeps its page and process |
| Refresh         | Fast mode on `CursorHold`/`CursorMoved`; slow mode on write and insert leave                                   | Same triggers, coalesced and incremental                                                                                    |
| Multi-buffer    | One or more pages per buffer; optional combined preview tab                                                    | One page per buffer, each in its own browser tab; sessions survive buffer switches; optional combined preview tab           |
| Rendering       | `markdown-it` in the browser; HTML, linkify, typographer, breaks options                                       | Server-side render, React client                                                                                            |
| Highlighting    | `highlight.js`; one fixed CSS theme                                                                            | Selectable light and dark code themes                                                                                       |
| Math            | KaTeX 0.15.3 plus mhchem                                                                                       | KaTeX-compatible, bundled                                                                                                   |
| Diagrams        | PlantUML, Mermaid, Graphviz, Chart.js, js-sequence-diagrams, flowchart.js                                      | Same syntaxes; implementations may change                                                                                   |
| Markdown extras | GFM tables, task lists, footnotes, definition lists, emoji, anchors, TOC, image size syntax, YAML hiding       | Same                                                                                                                        |
| Assets          | Local images relative to buffer or `g:mkdp_images_path`; remote images                                         | Same, plus scoped file access                                                                                               |
| Scroll sync     | Modes `middle`, `top`, `relative`; disable option                                                              | Same modes, lower latency, scroll-only updates                                                                              |
| Theme           | System light/dark, manual header toggle, custom Markdown and highlight CSS                                     | Same, plus separate code themes and print theme                                                                             |
| Export          | None; no print stylesheet                                                                                      | PDF and HTML export from the same render                                                                                    |
| Server access   | Loopback by default; `0.0.0.0` opt-in with no authentication                                                   | Loopback default; token required when exposed                                                                               |
| Distribution    | Prebuilt Node binary or Node + Yarn build                                                                      | Compiled Bun binary per platform; checkout fallback with Bun                                                                |

### 2.3 Baseline limits

| Limit                                           | Evidence                                                                     | v1 response                        |
| ----------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------- |
| Full document rerender on each cursor move      | `app/pages/index.jsx` calls `md.render` for every changed buffer             | RD-13, PF-4                        |
| Scroll lag                                      | `README.md` FAQ recommends `updatetime=100`                                  | PF-4, SS-2                         |
| Install failures dominate issue volume          | Open issues #188, #637, #690; closed #50, #558                               | OP-2, OP-3                         |
| Export not supported                            | Open issues #87, #22; no print CSS in `app/_static`                          | EX-1 to EX-7                       |
| Relative file links do not open                 | Open issues #58, #491, #492                                                  | AS-1, SS-7                         |
| Browser history and reload are broken           | Open issue #614                                                              | SS-8                               |
| PlantUML sends document text to a public server | `app/pages/plantuml.js` defaults to `plantuml.com`                           | SE-5                               |
| Raw HTML is trusted                             | `app/pages/index.jsx` sets `html: true` and injects the result               | SE-3                               |
| No authentication when exposed to the network   | `app/server.js` binds `0.0.0.0` and accepts any client when the option is on | SE-1, SE-2                         |
| Styling lives in client code                    | CSS variables plus fixed vendor CSS in `app/_static`                         | TH-2, TH-3                         |
| Plugin is unmaintained                          | Last commit 2023-10-17; issue #688                                           | Rebuild on maintained dependencies |

## 3. Target architecture constraints

```
Editor adapter (Lua / Vimscript)
        │  framed RPC over stdio or socket
        ▼
Bun session server  ──  Markdown parse + render model  ──  PDF exporter (headless browser)
        │  WebSocket, JSON, versioned protocol
        ▼
React + Vite client (preview page)
```

- Use Bun for the server and build. Do not require Node at runtime.
- Use React and Vite for the preview page. Keep the initial bundle small and lazy-load diagram engines.
- Parse with `markdown-it` and the baseline plugin set, then convert tokens to a HAST tree with source ranges. Hide the parser behind a renderer interface.
- Render math with KaTeX and code with Shiki on the server. Render diagrams in the client and lazy-load each engine. PDF export waits for the client ready signal.
- Export PDF with an installed Chromium through CDP. Download `chrome-headless-shell` only when no browser exists.
- Render once in TypeScript. Preview, HTML export, and PDF export consume the same render model.
- Use one WebSocket per page for content, cursor, theme, and export messages.
- Follow the repository rules in `AGENTS.md`: Effect services and typed errors in core packages, `Effect.provide` only at the app entrypoint, one Bun lockfile.

The architecture is a constraint, not a requirement. If a requirement conflicts with it, the requirement wins and the architecture changes.

## 4. Requirements

### 4.1 Editor integration and lifecycle

| ID    | Priority | Requirement                                                                                                                                               | Check                                                                                    |
| ----- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ED-1  | M        | Provide `:MarkdownPreview`, `:MarkdownPreviewStop`, and `:MarkdownPreviewToggle` in configured filetypes, plus normal-mode and insert-mode `<Plug>` maps. | Open, stop, and toggle a preview from each mode.                                         |
| ED-2  | M        | Read `filetypes` and a global-command option. Enable commands for every buffer when the global option is on.                                              | Start on `markdown` and on a non-Markdown buffer with the option on.                     |
| ED-3  | S        | Start the preview when a configured filetype opens, when auto-start is on.                                                                                | Open a fixture with auto-start on; one page opens.                                       |
| ED-4  | S        | Close the page when its buffer is deleted or wiped, when auto-close is on. A hidden buffer keeps its page. Keep other sessions alive.                     | Delete one buffer; only its page closes. Hide another; its page stays.                   |
| ED-5  | M        | Support fast refresh (cursor hold and cursor move, coalesced) and slow refresh (`BufWrite` and `InsertLeave`).                                            | Edit in each mode; assert the update count and final content.                            |
| ED-6  | M        | Keep one preview session and browser tab per buffer. Two buffers render independent content and scroll state, and a buffer switch ends neither row.       | Open two files in one window; switch away and back; the pages stay live and independent. |
| ED-7  | S        | Support combined preview: one tab follows the active Markdown buffer, with optional refresh on buffer switch.                                             | Switch buffers; the tab changes content and title.                                       |
| ED-8  | M        | Open the page with the default browser, a named browser, or a user function. Support URL echo, custom host/IP, custom port, and network exposure.         | Exercise each opener on macOS, Linux, and Windows.                                       |
| ED-9  | M        | Start the server on first preview. Stop it on `VimLeave` or explicit stop. Leave no orphan process.                                                       | Quit the editor; assert the process is gone.                                             |
| ED-10 | M        | Restore a page after reload or reconnect with current content, cursor position, theme, and options.                                                       | Reload the tab; content and scroll match the editor.                                     |
| ED-11 | S        | Provide `:checkhealth` output for server path and version, Bun version, protocol version, browser opener, port, and the fix for each failure.             | Run `:checkhealth markdown-viewer` with and without a server.                            |
| ED-12 | M        | Keep the editor responsive. A failed start shows an actionable message and does not block editing.                                                        | Kill the server binary; start preview; editor still responds and shows the cause.        |
| ED-13 | S        | Document the session protocol so a new editor adapter needs no server or renderer change.                                                                 | Build a test adapter that opens a page and sends a cursor update.                        |

### 4.2 Rendering

| ID    | Priority | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Check                                                                                                 |
| ----- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| RD-1  | M        | Parse CommonMark 0.31 and GFM tables, strikethrough, autolinks, and task lists.                                                                                                                                                                                                                                                                                                                                                                                       | Golden fixtures for CommonMark and GFM examples.                                                      |
| RD-2  | M        | Honor the `render.markdown_it` option object, including `html`, `breaks`, `linkify`, `typographer`, `quotes`, `xhtmlOut`, and `langPrefix`.                                                                                                                                                                                                                                                                                                                           | Snapshot each option on and off.                                                                      |
| RD-3  | M        | Highlight fenced code by language, with selectable light and dark code themes, optional line numbers, and a copy button.                                                                                                                                                                                                                                                                                                                                              | Render one fixture in each theme; copy puts exact code on the clipboard.                              |
| RD-4  | M        | Render inline `$...$` and block `$$...$$` math and mhchem notation.                                                                                                                                                                                                                                                                                                                                                                                                   | Math fixture matches KaTeX output; no console errors.                                                 |
| RD-5  | M        | Render `mermaid`, `plantuml`, `dot`/`graphviz`, `chart`, `sequence-diagrams`, and `flowchart` fences, `@startuml`/`@enduml` blocks, and Mermaid blocks detected by their first line (`gantt`, `sequenceDiagram`, `erDiagram`, `graph ...`). Use Pele, a Mermaid 12.1.0-compatible renderer with no runtime dependencies. Translate `sequence-diagrams` and `flowchart` to Mermaid; if a construct cannot be translated, render the source block with a visible error. | One fixture per syntax renders or falls back with a visible error.                                    |
| RD-6  | M        | Render a table of contents from `${toc}`, `[[toc]]`, `[toc]`, or `[[_toc_]]`, with list type option.                                                                                                                                                                                                                                                                                                                                                                  | Each marker produces one TOC with working anchors.                                                    |
| RD-7  | M        | Render emoji shortcodes, footnotes, definition lists, and `=WxH` image sizes.                                                                                                                                                                                                                                                                                                                                                                                         | Golden fixture per feature.                                                                           |
| RD-8  | S        | Add stable heading IDs and a copy-link affordance. Duplicate headings get unique IDs.                                                                                                                                                                                                                                                                                                                                                                                 | Two headings with the same text get different IDs; links resolve.                                     |
| RD-9  | M        | Parse and hide YAML front matter by default. Use its `title` for the page title when no explicit page title is set. Front matter may also declare one `mention` profile; see RD-16.                                                                                                                                                                                                                                                                                   | Fixture with front matter shows no metadata block and uses the title.                                 |
| RD-10 | M        | Render raw HTML when enabled, after sanitization. Never execute document scripts.                                                                                                                                                                                                                                                                                                                                                                                     | Script and event-handler fixture is neutralized; HTML still renders.                                  |
| RD-11 | M        | Render local images relative to the buffer, custom image root images, remote images, data URLs, and `img` tags inside raw HTML.                                                                                                                                                                                                                                                                                                                                       | Image fixture renders on all three OSes.                                                              |
| RD-12 | M        | Attach a source line range to every rendered block.                                                                                                                                                                                                                                                                                                                                                                                                                   | Every top-level block has a range that maps to the source.                                            |
| RD-13 | M        | Update changed blocks only. Keep DOM identity for unchanged blocks and rerun math or diagram rendering only for changed sources.                                                                                                                                                                                                                                                                                                                                      | Edit one paragraph in a 2,000-line fixture; assert one block updates and diagram nodes keep identity. |
| RD-14 | S        | Preserve scroll position and focused element across content updates.                                                                                                                                                                                                                                                                                                                                                                                                  | Edit above the viewport; visible text does not jump.                                                  |
| RD-15 | C        | Support additional syntaxes through plugins with a documented plugin interface.                                                                                                                                                                                                                                                                                                                                                                                       | Load a test plugin that adds one fence renderer.                                                      |
| RD-16 | S        | A document's front matter may declare one `mention` profile. The render claims that provider's `<@user>`, `<@!user>`, `<#channel>`, `<@&role>`, `<:emoji:id>`, and `<t:unix:style>` tokens and expands each one; role names need `scope`, and without it a role stays literal. With no profile it claims nothing and renders today's bytes.                                                                                                                           | Fixtures render with and without a profile; existing render-fidelity hashes do not move.              |

### 4.3 Scroll sync and navigation

| ID   | Priority | Requirement                                                                                                                           | Check                                                                                     |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| SS-1 | M        | Move the preview to the block that contains the editor cursor. Support `middle`, `top`, and `relative` modes.                         | Cursor fixture at 20 positions; each mode places the mapped block at the expected offset. |
| SS-2 | M        | A cursor move that does not change content must send cursor state only and must not parse or patch the document.                      | Instrument the server; a cursor move produces zero render calls.                          |
| SS-3 | M        | Disable animation when the user requests reduced motion or turns smooth scrolling off.                                                | Emulate `prefers-reduced-motion`; scroll position changes in one step.                    |
| SS-4 | S        | Pause sync while the user scrolls the preview, then resume on the next editor cursor move.                                            | Scroll the page by hand; it stays put until the cursor moves.                             |
| SS-5 | C        | Click a preview block to move the editor cursor to its first source line.                                                             | Click a paragraph; editor cursor moves to that line.                                      |
| SS-6 | M        | Anchor links scroll within the page. External links open the default browser.                                                         | Click one internal and one external link.                                                 |
| SS-7 | S        | Local Markdown links open the target file in the editor, optionally in a new preview. Relative paths resolve against the source file. | Click `doc.md`; the editor opens that file.                                               |
| SS-8 | S        | Reload and browser back/forward restore the same session page.                                                                        | Reload and navigate back; the same buffer renders.                                        |
| SS-9 | M        | Keep the nearest visible block stable when content above the viewport changes.                                                        | Insert 20 lines above the viewport; visible text stays in place.                          |

### 4.4 Theming and appearance

| ID   | Priority | Requirement                                                                                                                                                     | Check                                                                                          |
| ---- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| TH-1 | M        | Support light and dark themes. Follow the system preference by default. A manual toggle persists for the page session.                                          | Toggle on a system-dark machine; reload restores the chosen theme.                             |
| TH-2 | M        | Define all theme colors as CSS variables. Components consume variables and define no color literals.                                                            | Static check finds no hex or named colors outside theme files.                                 |
| TH-3 | M        | Select the code block theme for light and dark independently.                                                                                                   | Set different themes; a fenced block uses the selected theme in each mode.                     |
| TH-4 | M        | Load custom Markdown CSS and code CSS from absolute paths and apply changes without restarting the server.                                                      | Point at a custom file, edit it, reload; the new rule applies.                                 |
| TH-5 | M        | Render the file name header and the page title template with `${name}` substitution. Support hiding the header.                                                 | Fixture with a custom template and header off.                                                 |
| TH-6 | S        | Allow a configurable content width and font size through presets.                                                                                               | Set both; computed layout matches the values.                                                  |
| TH-7 | M        | Provide a print stylesheet for PDF export: page size, margins, no header or toggle controls, page breaks that avoid splitting code blocks, tables, and figures. | Export a fixture with long code and tables; no block splits across pages unless it cannot fit. |
| TH-8 | C        | Support `forced-colors` and high-contrast mode.                                                                                                                 | Windows high-contrast check on text and borders.                                               |
| TH-9 | S        | Load the stored theme before first paint. No flash of the wrong theme.                                                                                          | Hard reload 20 times; no theme flash in a screen recording.                                    |

### 4.5 Export

| ID    | Priority | Requirement                                                                                                                                                   | Check                                                                                            |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| EX-1  | M        | Provide `:MarkdownExport` with a path and format. Default to PDF next to the source file. Provide an explicit HTML format.                                    | Export with no arguments and with an explicit `.pdf` and `.html` path.                           |
| EX-2  | M        | Render PDF from the same render model and theme as the preview, with a headless browser and no visible window.                                                | Compare PDF page text and styles with the preview fixture.                                       |
| EX-3  | M        | Support page size, margins, orientation, theme, code theme, TOC, header, and footer options.                                                                  | Export the matrix of page sizes and themes; page boxes match.                                    |
| EX-4  | M        | Wait for math, diagrams, images, and fonts before capture. Fail with the asset path when a required asset fails.                                              | Use a missing image and a slow diagram; assert the error names the asset.                        |
| EX-5  | S        | Produce a reproducible layout for the same input and options. Add no timestamp unless the footer requests one.                                                | Export twice; extracted text and page count match.                                               |
| EX-6  | M        | Export without an open preview tab. Use a transient session that closes after export.                                                                         | Export in a fresh editor; no tab remains and no server leaks.                                    |
| EX-7  | S        | Export HTML as one self-contained file with inline CSS and data-URI images, or as a directory with assets. Preserve relative links.                           | Open the file from `file://`; styles, images, and links work.                                    |
| EX-8  | C        | Batch export multiple files with a glob.                                                                                                                      | Export a directory of three Markdown files.                                                      |
| EX-9  | S        | Report progress and allow cancellation. Never freeze the editor during export.                                                                                | Cancel a large export; editor stays responsive and no partial file remains.                      |
| EX-10 | C        | Add link target URLs to print output when the option is on.                                                                                                   | PDF shows the URL after each external link.                                                      |
| EX-11 | M        | Export from the preview page: one sheet with the format pair and the derived destination, progress with cancel, and a success banner naming the written file. | Export HTML from an editor-bound page; the file appears beside the source and the page names it. |

### 4.6 Assets, links, and file access

| ID   | Priority | Requirement                                                                                                                                                | Check                                                                                         |
| ---- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| AS-1 | M        | Resolve relative image and link paths against the buffer directory. Use the custom image root when set.                                                    | Fixture in a nested directory resolves `../img/a.png`.                                        |
| AS-2 | M        | Serve local files only from allowed roots: buffer directory, workspace root, image root, and explicit allowlist. Reject `..` traversal and symlink escape. | Requests for `/etc/passwd`, `../../secret`, and a symlink outside the root return 403 or 404. |
| AS-3 | M        | Allow remote images by default. Provide an option to block all remote requests.                                                                            | Block mode renders placeholders and makes no network requests.                                |
| AS-4 | S        | Open non-image file links in the OS default application or the editor. Display PDFs in the browser.                                                        | Open a `.pdf` and a `.txt` link from the preview.                                             |
| AS-5 | S        | Show a placeholder with the resolved path for a missing asset. Keep the layout intact.                                                                     | Remove an image; placeholder shows the path.                                                  |
| AS-6 | M        | Allow only `http`, `https`, `mailto`, and resolved local paths. Block `javascript:` and unsafe `data:` links.                                              | Link fixture with hostile schemes renders inert links.                                        |
| AS-7 | C        | Cache remote images for offline preview and export.                                                                                                        | Disconnect the network; a previously loaded image still renders.                              |

### 4.7 Protocol and transport

| ID    | Priority | Requirement                                                                                                                                       | Check                                                                  |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| PT-1  | M        | Use one WebSocket per page with JSON messages and a versioned handshake. A version mismatch shows a clear error.                                  | Connect a client with the wrong version; the page names both versions. |
| PT-2  | M        | Define server messages for snapshot, patch, cursor, options, theme, and error. Define client messages for ready, scroll, link, export, and theme. | Protocol schema test covers every message type.                        |
| PT-3  | M        | Attach a sequence number to each document update. Drop stale updates.                                                                             | Reorder two updates in a test; the page keeps the newer one.           |
| PT-4  | M        | Coalesce content updates to at most one per 33 ms. Send cursor-only updates when content is unchanged.                                            | Burst of 100 edits produces at most 3 content messages.                |
| PT-5  | M        | Require an unguessable session token on HTTP and WebSocket routes. Validate the `Origin` header. Bind to loopback by default.                     | Request without a token gets 401; foreign origin gets 403.             |
| PT-6  | M        | Reconnect with backoff and request a full snapshot after reconnect.                                                                               | Kill and restart the server; the page recovers without reload.         |
| PT-7  | S        | Bound the update queue. Drop superseded content updates instead of growing memory.                                                                | Send 1,000 updates while the client is paused; queue stays bounded.    |
| PT-8  | M        | Document the protocol and keep conformance tests for every message.                                                                               | A second client implementation passes the conformance suite.           |
| PT-9  | M        | Frame the editor-to-server RPC and version it. Write logs to a file, never to the protocol stream.                                                | Server logs do not corrupt RPC; version mismatch reports cleanly.      |
| PT-10 | S        | If the configured port is busy, try the next free port and report the chosen port.                                                                | Occupy the default port; preview still starts.                         |

### 4.8 Configuration and compatibility

| ID   | Priority | Requirement                                                                                                                               | Check                                                                                                                                                                                               |
| ---- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CF-1 | M        | Accept every `g:mkdp_*` option in section 5 with the same meaning and default.                                                            | Migration test sets every option: a behaviour key compares the render, an accept-and-validate key compares its normalized value. (Was: "Migration test sets every option and compares the render.") |
| CF-2 | M        | Keep the baseline command names and `<Plug>` maps as aliases for at least one major version. Warn once per session when an alias is used. | Use only baseline commands; one deprecation notice appears.                                                                                                                                         |
| CF-3 | M        | Accept the nested `g:mkdp_preview_options` keys. Unknown keys produce a warning, not a failure.                                           | Set an unknown key; preview starts and warns.                                                                                                                                                       |
| CF-4 | M        | Validate configuration against a typed schema. An error names the key, the expected value, the received value, and the source.            | Invalid `sync_scroll_type` reports all four fields.                                                                                                                                                 |
| CF-5 | M        | Read a Lua `setup()` table in Neovim and `g:` variables in Vim into one normalized configuration.                                         | Same settings from both forms produce the same normalized object.                                                                                                                                   |
| CF-6 | S        | Apply live-safe changes (theme, CSS paths, scroll mode) without reopening the preview.                                                    | Change theme and CSS while a page is open; both apply.                                                                                                                                              |
| CF-7 | C        | Detect the baseline plugin in the same runtime path and stop with a clear conflict message.                                               | Load both plugins; error names both directories.                                                                                                                                                    |

### 4.9 Performance

Reference machine: Apple M1, 8 GB RAM, Chrome 120 or newer, warm cache. Reference document: 100 KB, 2,000 lines, 20 code blocks, 5 diagrams, 10 images. Measure p95 over 20 runs. Record the machine in the benchmark output.

| ID    | Priority                                                                                                                                                                     | Budget                                                                                                                                                    | Check                                                                                           |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| PF-1  | M                                                                                                                                                                            | The plugin adds at most 10 ms to editor startup and starts no process until the first preview command.                                                    | Measure `nvim --startuptime` with and without the plugin; no server process before the command. |
| PF-2  | M                                                                                                                                                                            | Server start to listening takes at most 300 ms p95.                                                                                                       | Timestamp the spawn and the listening event.                                                    |
| PF-3  | M                                                                                                                                                                            | First preview paint takes at most 700 ms p95 with a warm browser, and at most 2 s including browser launch.                                               | Playwright marks the first contentful paint from the command timestamp.                         |
| PF-4  | M                                                                                                                                                                            | An edit shows in the preview within 100 ms p95 end to end. A cursor-only update takes at most 16 ms.                                                      | Type in a fixture; measure the last WebSocket message to the next paint.                        |
| PF-5  | M                                                                                                                                                                            | A 1 MB document paints within 2.5 s and updates within 250 ms p95.                                                                                        | Run the large fixture through PF-3 and PF-4.                                                    |
| PF-6  | Idle CPU is at most 1% on average. Server RSS is at most 250 MB for a 100 KB page and at most 400 MB after a 1 MB render (OD-16). A 100 KB page uses at most 150 MB JS heap. | Sample after 10 s idle with one page.                                                                                                                     |
| PF-7  | M                                                                                                                                                                            | Initial route JavaScript is at most 200 KB gzip. Total initial transfer is at most 500 KB gzip, excluding fonts. Math and diagram engines load on demand. | Build report and network waterfall.                                                             |
| PF-8  | M                                                                                                                                                                            | PDF export takes at most 3 s p95 for 100 KB and at most 15 s for 1 MB.                                                                                    | Export fixture with diagrams and fonts.                                                         |
| PF-9  | M                                                                                                                                                                            | After 1,000 edits, server and page memory stay within 10% of the post-load value.                                                                         | Heap snapshots before and after the edit loop.                                                  |
| PF-10 | M                                                                                                                                                                            | The benchmark job fails on a 20% regression in PF-2 through PF-8.                                                                                         | Benchmark CI run with the stored baseline.                                                      |

### 4.10 Security and privacy

| ID    | Priority | Requirement                                                                                                                                      | Check                                                                    |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| SE-1  | M        | Bind to `127.0.0.1` by default. Network exposure is opt-in and requires the session token.                                                       | Scan listening sockets with exposure off and on.                         |
| SE-2  | M        | Put an unguessable token in the page URL. Reject HTTP and WebSocket requests without the token. Validate `Origin`.                               | Unauthenticated and cross-origin requests fail.                          |
| SE-3  | M        | Sanitize rendered HTML. Remove scripts, event handlers, `iframe`, and `object` by default.                                                       | Hostile fixture cannot execute script or load an iframe.                 |
| SE-4  | M        | Bundle all JavaScript, CSS, and fonts. Load no remote code, use no CDN, and send no telemetry.                                                   | Network log during preview shows only local requests and allowed images. |
| SE-5  | M        | Do not send document content to a remote service by default. PlantUML uses a local renderer or an explicit opt-in remote server, with a warning. | Default PlantUML fixture makes no external request.                      |
| SE-6  | M        | Enforce the file access roots in AS-2 for HTTP, export, and link resolution.                                                                     | Path traversal suite returns no file outside the roots.                  |
| SE-7  | M        | Open browsers and files with an argument vector, not a shell string. Document content never reaches a shell.                                     | Inject shell metacharacters into a path; no command runs.                |
| SE-8  | M        | Keep document content out of logs by default. Cap and rotate log files.                                                                          | Grep logs after a fixture session; no fixture text appears.              |
| SE-9  | M        | Send a Content Security Policy that allows only the page origin, bundled assets, and allowed image sources.                                      | CSP header test; an injected inline script is blocked.                   |
| SE-10 | S        | Keep `content_editable` opt-in and display-only. It never writes to the buffer.                                                                  | Edit in the page; the buffer does not change.                            |
| SE-11 | M        | Run a dependency audit and license check in CI. Fail on a known critical vulnerability.                                                          | Audit job with a seeded vulnerability fails.                             |

### 4.11 Portability, packaging, and operations

| ID    | Priority | Requirement                                                                                                                                                                                                                                                                                                                             | Check                                                                                                                                           |
| ----- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| OP-1  | M        | Support macOS arm64 and x64, Linux x64 and arm64, and Windows x64. Support WSL and remote SSH sessions.                                                                                                                                                                                                                                 | Install and preview on each target.                                                                                                             |
| OP-2  | M        | Require no Node, npm, Yarn, or Python at runtime. Ship or run the server with Bun.                                                                                                                                                                                                                                                      | Clean VM install with none of those tools present.                                                                                              |
| OP-3  | M        | Install with one command. Verify the download checksum. Require matching plugin and server protocol versions.                                                                                                                                                                                                                           | Tampered download fails; mismatched versions report the fix.                                                                                    |
| OP-4  | M        | Preview and PDF export work offline after install. Remote images are the only network dependency.                                                                                                                                                                                                                                       | Disconnect the network; run preview and export.                                                                                                 |
| OP-5  | M        | State the minimum Neovim and Vim versions in the README and `:checkhealth`.                                                                                                                                                                                                                                                             | Version check on the oldest supported release.                                                                                                  |
| OP-6  | M        | Run one server process per page. Two editors and two pages preview at the same time without port or state conflicts.                                                                                                                                                                                                                    | Start two editors; both previews work.                                                                                                          |
| OP-7  | S        | Store logs and cache under the platform cache directory. Rotate logs and remove them on uninstall.                                                                                                                                                                                                                                      | Uninstall leaves no files outside the plugin directory.                                                                                         |
| OP-8  | S        | Stop child processes and close pages on uninstall, upgrade, and crash.                                                                                                                                                                                                                                                                  | Kill the editor with SIGKILL; helper processes exit.                                                                                            |
| OP-9  | M        | Keep the PDF engine off the preview install path. Use an installed browser when possible; otherwise download the engine on first export with a checksum, progress, and a size prompt.                                                                                                                                                   | Install preview without a PDF engine; first export on a machine without a browser asks before download.                                         |
| OP-10 | M        | Bundled runtime code imports no Node module. The graph from both entries carries only the registered residuals — today `node:os` for home and temporary directory names — and spawn, stdio, the executable path, and environment reads stay as named residuals. A bench entry and the bundle report are dev tools outside the artifact. | `packages/app/src/graph-specifiers.test.ts` walks both entries in `bun run check`; a planted specifier fails with its module and its specifier. |

### 4.12 Accessibility and UX

| ID   | Priority | Requirement                                                                             | Check                                                              |
| ---- | -------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| AR-1 | M        | Emit semantic HTML with one `h1`, landmarks, and heading order that follows the source. | axe-core reports no structural violation.                          |
| AR-2 | M        | Make every panel control and copy affordance keyboard reachable with a ring.            | Tab through; every control is reachable and its ring clears 3:1.   |
| AR-3 | M        | Keep text contrast at 4.5:1 or better in both themes.                                   | Contrast check on body, muted text, and code.                      |
| AR-4 | M        | Respect `prefers-reduced-motion` for scroll and diagram animation.                      | Reduced-motion emulation disables animation.                       |
| AR-5 | S        | Allow 200% zoom without horizontal scrolling at the default width.                      | Browser zoom test at 200%.                                         |
| AR-6 | M        | Show a readable error page with cause and fix when the server cannot load a page.       | Stop the server; the page shows the cause and the restart command. |

### 4.13 Verification

| ID   | Priority | Requirement                                                                                            | Check                                                                                                                                                                                                              |
| ---- | -------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| VF-1 | M        | Unit-test the renderer, config mapping, protocol codecs, path resolution, and PDF options.             | Coverage report lists each module.                                                                                                                                                                                 |
| VF-2 | M        | Integration-test the editor adapter against a fake editor RPC and each server lifecycle path.          | Test suite runs without a real editor.                                                                                                                                                                             |
| VF-3 | M        | End-to-end test preview, edit, scroll sync, theme switch, reconnect, and export with Playwright.       | CI job passes on the reference fixtures.                                                                                                                                                                           |
| VF-4 | M        | PDF regression test checks page count, extracted text, and an image diff with a set threshold.         | Fixture mismatch fails the job.                                                                                                                                                                                    |
| VF-5 | M        | Run the performance benchmark in CI and store results for PF-10.                                       | Benchmark job publishes a report.                                                                                                                                                                                  |
| VF-6 | S        | Run the end-to-end suite on macOS, Linux, and Windows.                                                 | Matrix job passes on all three.                                                                                                                                                                                    |
| VF-7 | M        | `bun run check` passes with no new lockfile and no npm, pnpm, or Yarn artifact.                        | Root gate passes in CI.                                                                                                                                                                                            |
| VF-8 | M        | Migration corpus renders the baseline README, baseline `test/test.md`, and a fixture for every option. | Visual and text comparison passes.                                                                                                                                                                                 |
| VF-9 | M        | Protocol conformance suite covers the documented messages and the version handshake.                   | Suite fails on a breaking schema change without a version bump; an additive change passes only when listed in the same commit at the same version. (Was: "Suite fails on a schema change without a version bump.") |

## 5. Configuration mapping

Working names: new settings live in a Lua `setup()` table for Neovim and `g:markdown_viewer_*` variables for Vim. The final namespace is OD-1. The `mkdp` names remain accepted under CF-1 and CF-3.

### 5.1 Top-level options

| Baseline                              | New key                        | Default        | Notes                         |
| ------------------------------------- | ------------------------------ | -------------- | ----------------------------- |
| `g:mkdp_auto_start`                   | `preview.auto_start`           | `false`        |                               |
| `g:mkdp_auto_close`                   | `preview.auto_close`           | `true`         |                               |
| `g:mkdp_refresh_slow`                 | `preview.refresh_slow`         | `false`        |                               |
| `g:mkdp_command_for_global`           | `preview.command_for_global`   | `false`        |                               |
| `g:mkdp_open_to_the_world`            | `server.open_to_the_world`     | `false`        | Requires the token from SE-1. |
| `g:mkdp_open_ip`                      | `server.open_ip`               | `""`           |                               |
| `g:mkdp_echo_preview_url`             | `server.echo_url`              | `false`        |                               |
| `g:mkdp_browserfunc`                  | `browser.open_function`        | `nil`          | Receives the URL.             |
| `g:mkdp_browser`                      | `browser.name`                 | `nil`          |                               |
| `g:mkdp_preview_options`              | `preview.options`              | `{}`           | Nested keys in section 5.2.   |
| `g:mkdp_port`                         | `server.port`                  | `nil`          | Random free port when unset.  |
| `g:mkdp_page_title`                   | `preview.page_title`           | `「${name}」`  |                               |
| `g:mkdp_images_path`                  | `assets.image_root`            | `nil`          |                               |
| `g:mkdp_filetypes`                    | `preview.filetypes`            | `{"markdown"}` |                               |
| `g:mkdp_theme`                        | `theme.mode`                   | `"system"`     | Baseline empty means system.  |
| `g:mkdp_markdown_css`                 | `theme.markdown_css`           | `nil`          | Absolute path.                |
| `g:mkdp_highlight_css`                | `theme.code_css`               | `nil`          | Absolute path.                |
| `g:mkdp_combine_preview`              | `preview.combine`              | `false`        |                               |
| `g:mkdp_combine_preview_auto_refresh` | `preview.combine_auto_refresh` | `true`         |                               |

### 5.2 `g:mkdp_preview_options` keys

| Baseline key          | New key                    | Default    | Notes                                       |
| --------------------- | -------------------------- | ---------- | ------------------------------------------- |
| `mkit`                | `render.markdown_it`       | `{}`       | Option names stay `markdown-it` compatible. |
| `katex`               | `render.katex`             | `{}`       |                                             |
| `uml`                 | `render.plantuml`          | `{}`       | `server` remains a supported key.           |
| `maid`                | `render.mermaid`           | `{}`       |                                             |
| `toc`                 | `render.toc`               | `{}`       |                                             |
| `hide_yaml_meta`      | `render.hide_front_matter` | `true`     |                                             |
| `disable_sync_scroll` | `scroll.enabled`           | `true`     | Inverted.                                   |
| `sync_scroll_type`    | `scroll.mode`              | `"middle"` | `middle`, `top`, `relative`.                |
| `sequence_diagrams`   | `render.sequence_diagrams` | `{}`       |                                             |
| `flowchart_diagrams`  | `render.flowchart`         | `{}`       |                                             |
| `content_editable`    | `preview.content_editable` | `false`    | See SE-10.                                  |
| `disable_filename`    | `preview.show_filename`    | `true`     | Inverted.                                   |

### 5.3 New settings

Every default cell below is a literal the gate can read; `nil` is an explicit
sentinel, never prose. `theme.code_light` and `theme.code_dark` keep `nil`,
which means the generated sheet for the mode; `theme.page_light` and
`theme.page_dark` keep `nil`, which means the shipped page theme for the slot.
The four appearance keys admit only the names their own axis and scheme offer,
so a name from the other slot is refused at setup.

`theme.print` admits only `light` and `dark`; any other value warns once at
setup and falls back to its `"light"` default. A code theme that is not a
committed sheet id is refused at setup rather than at export.

| Key                   | Default     | Requirement |
| --------------------- | ----------- | ----------- |
| `theme.code_light`    | `nil`       | TH-3        |
| `theme.code_dark`     | `nil`       | TH-3        |
| `theme.page_light`    | `nil`       | TH-11       |
| `theme.page_dark`     | `nil`       | TH-11       |
| `theme.print`         | `"light"`   | TH-7        |
| `preview.font_size`   | `"16px"`    | TH-6        |
| `preview.diagnostics` | `"summary"` | RD-17       |
| `preview.width`       | `"1024px"`  | TH-6        |
| `export.format`       | `"pdf"`     | EX-1        |
| `export.page_size`    | `"A4"`      | EX-3        |
| `export.margins`      | `"20mm"`    | EX-3        |
| `export.header`       | `true`      | EX-3        |
| `export.footer`       | `false`     | EX-3        |
| `export.toc`          | `false`     | EX-3        |
| `assets.allow_remote` | `true`      | AS-3        |
| `assets.allowlist`    | `[]`        | AS-2        |
| `security.allow_html` | `true`      | RD-10       |
| `scroll.smooth`       | `true`      | SS-3        |
| `logging.level`       | `"warn"`    | SE-8        |

`preview.width` and `preview.font_size` are applied as written; an invalid CSS
length is a recorded boundary, and an empty string is a four-field rejection.

### 5.4 Vim variable names

The Vim adapter reads the same keys from the variables below. A key that §5
names a baseline for keeps the baseline short name; every other key uses its
flattened dotted name.

| Key                            | Vim variable                                     | Notes               |
| ------------------------------ | ------------------------------------------------ | ------------------- |
| `assets.allow_remote`          | `g:markdown_viewer_assets_allow_remote`          | New; no baseline    |
| `assets.allowlist`             | `g:markdown_viewer_assets_allowlist`             | New; no baseline    |
| `assets.image_root`            | `g:markdown_viewer_images_path`                  | Baseline short name |
| `browser.name`                 | `g:markdown_viewer_browser`                      | Baseline short name |
| `browser.open_function`        | `g:markdown_viewer_browserfunc`                  | Baseline short name |
| `export.footer`                | `g:markdown_viewer_export_footer`                | New; no baseline    |
| `export.format`                | `g:markdown_viewer_export_format`                | New; no baseline    |
| `export.header`                | `g:markdown_viewer_export_header`                | New; no baseline    |
| `export.margins`               | `g:markdown_viewer_export_margins`               | New; no baseline    |
| `export.page_size`             | `g:markdown_viewer_export_page_size`             | New; no baseline    |
| `export.toc`                   | `g:markdown_viewer_export_toc`                   | New; no baseline    |
| `logging.level`                | `g:markdown_viewer_logging_level`                | New; no baseline    |
| `preview.auto_close`           | `g:markdown_viewer_auto_close`                   | Baseline short name |
| `preview.auto_start`           | `g:markdown_viewer_auto_start`                   | Baseline short name |
| `preview.combine`              | `g:markdown_viewer_combine_preview`              | Baseline short name |
| `preview.combine_auto_refresh` | `g:markdown_viewer_combine_preview_auto_refresh` | Baseline short name |
| `preview.command_for_global`   | `g:markdown_viewer_command_for_global`           | Baseline short name |
| `preview.content_editable`     | `g:markdown_viewer_content_editable`             | Baseline short name |
| `preview.diagnostics`          | `g:markdown_viewer_preview_diagnostics`          | New; no baseline    |
| `preview.filetypes`            | `g:markdown_viewer_filetypes`                    | Baseline short name |
| `preview.font_size`            | `g:markdown_viewer_preview_font_size`            | New; no baseline    |
| `preview.options`              | `g:markdown_viewer_preview_options`              | Container row       |
| `preview.page_title`           | `g:markdown_viewer_page_title`                   | Baseline short name |
| `preview.refresh_slow`         | `g:markdown_viewer_refresh_slow`                 | Baseline short name |
| `preview.show_filename`        | `g:markdown_viewer_disable_filename`             | Baseline; inverted  |
| `preview.width`                | `g:markdown_viewer_preview_width`                | New; no baseline    |
| `render.flowchart`             | `g:markdown_viewer_flowchart_diagrams`           | Baseline short name |
| `render.hide_front_matter`     | `g:markdown_viewer_hide_yaml_meta`               | Baseline short name |
| `render.katex`                 | `g:markdown_viewer_katex`                        | Baseline short name |
| `render.markdown_it`           | `g:markdown_viewer_mkit`                         | Baseline short name |
| `render.mermaid`               | `g:markdown_viewer_maid`                         | Baseline short name |
| `render.plantuml`              | `g:markdown_viewer_uml`                          | Baseline short name |
| `render.sequence_diagrams`     | `g:markdown_viewer_sequence_diagrams`            | Baseline short name |
| `render.toc`                   | `g:markdown_viewer_toc`                          | Baseline short name |
| `scroll.enabled`               | `g:markdown_viewer_disable_sync_scroll`          | Baseline; inverted  |
| `scroll.mode`                  | `g:markdown_viewer_sync_scroll_type`             | Baseline short name |
| `scroll.smooth`                | `g:markdown_viewer_scroll_smooth`                | New; no baseline    |
| `security.allow_html`          | `g:markdown_viewer_security_allow_html`          | New; no baseline    |
| `server.echo_url`              | `g:markdown_viewer_echo_preview_url`             | Baseline short name |
| `server.open_ip`               | `g:markdown_viewer_open_ip`                      | Baseline short name |
| `server.open_to_the_world`     | `g:markdown_viewer_open_to_the_world`            | Baseline short name |
| `server.port`                  | `g:markdown_viewer_port`                         | Baseline short name |
| `theme.code_css`               | `g:markdown_viewer_highlight_css`                | Baseline short name |
| `theme.code_dark`              | `g:markdown_viewer_theme_code_dark`              | New; no baseline    |
| `theme.code_light`             | `g:markdown_viewer_theme_code_light`             | New; no baseline    |
| `theme.markdown_css`           | `g:markdown_viewer_markdown_css`                 | Baseline short name |
| `theme.mode`                   | `g:markdown_viewer_theme`                        | Baseline short name |
| `theme.page_dark`              | `g:markdown_viewer_theme_page_dark`              | New; no baseline    |
| `theme.page_light`             | `g:markdown_viewer_theme_page_light`             | New; no baseline    |
| `theme.print`                  | `g:markdown_viewer_theme_print`                  | New; no baseline    |

## 6. Release gate for v1

- Every `M` requirement has a passing automated check, or a recorded manual check with evidence.
- The migration corpus from VF-8 renders at feature parity on a baseline configuration.
- A clean install succeeds on macOS, Linux, and Windows with no Node, Yarn, or Python.
- Preview installs without the PDF engine, and the first export downloads it only after a prompt.
- Preview and PDF export work offline.
- All performance budgets in section 4.9 pass on the reference machine.
- The security tests for SE-1, SE-2, SE-3, and SE-6 pass.
- `bun run check` passes.
- The README documents install, commands, migration, and the open decisions that affect users.

## 7. Decisions

Resolved decisions are binding for v1. To change one, add a new decision ID and update this table. Deferred decisions do not block the renderer.

| ID    | Status   | Decision                           | Options                                                                                                                | Current choice or default                                                                                                                                                                                                                                                                   |
| ----- | -------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OD-1  | Open     | Project, command, and config names | Keep the `mkdp` namespace for a drop-in replacement, or use new names with aliases                                     | Keep baseline commands; use a `markdown_viewer` config namespace with `mkdp` aliases                                                                                                                                                                                                        |
| OD-2  | Deferred | Neovim adapter language            | Lua only, or Lua for Neovim plus Vimscript for Vim                                                                     | Lua for Neovim, a thin Vimscript adapter for Vim                                                                                                                                                                                                                                            |
| OD-3  | Resolved | Distribution                       | Compiled Bun binary per platform, require Bun, or bundle a JS server                                                   | Compile per platform and fall back to a local Bun                                                                                                                                                                                                                                           |
| OD-4  | Resolved | PDF engine                         | Headless Chromium, Typst, or WeasyPrint                                                                                | Installed Chromium through CDP; download `chrome-headless-shell` only when none exists                                                                                                                                                                                                      |
| OD-5  | Resolved | Render location                    | Bun-side render to HAST/HTML, or client-side render                                                                    | Bun parses and renders HAST; React hydrates and patches                                                                                                                                                                                                                                     |
| OD-6  | Deferred | Bidirectional navigation           | Ship click-to-editor in v1 or later                                                                                    | Later; reserve protocol messages                                                                                                                                                                                                                                                            |
| OD-7  | Resolved | Deprecated diagram libraries       | Replace Chart.js 2, js-sequence-diagrams, and flowchart.js, or drop their syntaxes                                     | All six; translate `sequence-diagrams` and `flowchart` to Mermaid; source fallback on unsupported constructs. The renderer dependency is OD-17.                                                                                                                                             |
| OD-8  | Deferred | Minimum editor versions            | Vim 8.1 versus 8.2; Neovim 0.9 versus 0.10                                                                             | Vim 8.2; Neovim 0.10                                                                                                                                                                                                                                                                        |
| OD-9  | Resolved | `content_editable`                 | Keep display-only or add buffer write-back                                                                             | Display-only                                                                                                                                                                                                                                                                                |
| OD-10 | Resolved | PlantUML rendering                 | Local server, WASM renderer, or opt-in remote                                                                          | Opt-in remote with a first-use warning                                                                                                                                                                                                                                                      |
| OD-11 | Resolved | Canonical parser and render tree   | markdown-it tokens to HAST, micromark/mdast to HAST, or a Bun.markdown hybrid                                          | markdown-it tokens to HAST                                                                                                                                                                                                                                                                  |
| OD-12 | Resolved | Client payload                     | HAST tree, block HTML, or raw parser tokens                                                                            | HAST tree rendered by React                                                                                                                                                                                                                                                                 |
| OD-13 | Resolved | Incremental update model           | Full parse with block hashes, incremental parse, or no block diff                                                      | Full parse; send changed top-level blocks; no content on cursor-only moves                                                                                                                                                                                                                  |
| OD-14 | Resolved | Feature render location            | Server for math and code, client for diagrams; all client; or all server                                               | KaTeX and Shiki on the server; diagrams in the client; PDF waits for client-ready                                                                                                                                                                                                           |
| OD-15 | Deferred | Vim 9.2 floor raise                | Keep Vim 8.2, or raise the floor to 9.2                                                                                | Keep 8.2 until a recorded decision; `editors-vim-floor` keeps `debian:bullseye`, Vim 8.2 and `has('patch-8.2.1978')`, and gains only the health step (Slice 14).                                                                                                                            |
| OD-16 | Resolved | Server memory budget (PF-6)        | Keep 60 MB and share one process across rows; raise the bound to the measured value; or ship v1 with a documented miss | Raise the bound: RSS at most 250 MB for a 100 KB page, at most 400 MB after a 1 MB render, and two live rows at most twice the 100 KB figure. Idle CPU stays at 1% and the page heap at 150 MB. The import floor is about 50 MiB, so no import change closes a 60 MB bound. Set 2026-10-30. |
| OD-17 | Resolved | Mermaid renderer dependency        | Mermaid 12 with its dependency tree, Pele, or another Mermaid-compatible renderer                                      | Pele. It parses Mermaid 12.1.0 syntax, renders synchronously to SVG, themes through CSS variables, and has no runtime dependencies. Set 2026-11-25.                                                                                                                                         |

## 8. Issue seeds

Create one epic per row. Issues inside an epic name the requirement IDs they close.

| Epic                 | Scope                                                                   | Requirements                |
| -------------------- | ----------------------------------------------------------------------- | --------------------------- |
| EP-01 Foundation     | Workspace packages, Bun server skeleton, React and Vite page, root gate | OP-2, VF-7                  |
| EP-02 Protocol       | WebSocket messages, versioning, token auth, reconnect                   | PT-1 to PT-10, SE-1, SE-2   |
| EP-03 Renderer       | CommonMark, GFM, highlight, math, diagrams, TOC, assets                 | RD-1 to RD-15               |
| EP-04 Editor adapter | Commands, maps, lifecycle, config, health                               | ED-1 to ED-13, CF-1 to CF-7 |
| EP-05 Preview client | Page shell, themes, header, errors, accessibility                       | TH-1 to TH-9, AR-1 to AR-6  |
| EP-06 Scroll sync    | Line mapping, modes, coalescing, reduced motion                         | SS-1 to SS-9, PF-4          |
| EP-07 Export         | PDF and HTML export, print CSS, progress                                | EX-1 to EX-10, TH-7         |
| EP-08 Assets         | Local roots, path safety, links, remote policy                          | AS-1 to AS-7, SE-6          |
| EP-09 Packaging      | Per-platform builds, install, checksums, offline, PDF engine delivery   | OP-1 to OP-9, SE-11         |
| EP-10 Performance    | Benchmarks, budgets, CI gate                                            | PF-1 to PF-10, VF-5         |
| EP-11 Verification   | Unit, integration, E2E, PDF, migration corpus                           | VF-1 to VF-9                |
| EP-12 Migration      | Baseline option mapping, aliases, deprecation                           | CF-1 to CF-7, VF-8          |
