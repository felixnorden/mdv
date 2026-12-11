# The page contract

One committed spelling of the roles, names, states, focus order, region identities and
relationships this page owes its reader. Every row is transcribed from an assertion that already
exists in `packages/app/e2e-a11y/`: the `assertion` column quotes it, and the `source` column names
the file it lives in.

The table is kept honest by hand: every row quotes an assertion from
`packages/app/e2e-a11y/`, and the `source` column names the file it lives in. No
automated reader checks the quotes, so a row is only as good as the assertion it
cites; `docs/effect-ui/divergences.md` records where the page and this table
disagree. A row cannot be invented here: an entry has to be behind an existing
assertion first. Whitespace carries no meaning in a quote.

A row is a target for both arms. A row that needs a session — the heading, the file line, the tab's
name — is met on the ported page when the session arrives; the frame owns the regions and states
below, and the selected region inside it paints the block list from the replayed document (slice
13).

| region              | selector                      | expectation                                                                  | assertion                                                                                         | source                    |
| ------------------- | ----------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------- |
| the page frame      | `.preview-shell`              | the shell carries the inspector state, and it is closed at rest              | `toHaveAttribute("data-inspector", "closed")`                                                     | `export-sheet.spec.ts`    |
| the toolbar         | `header.mdv-toolbar`          | the toolbar is a `header` landmark and is never inert at rest                | `not.toHaveAttribute("inert", "")`                                                                | `export-sheet.spec.ts`    |
| the page's identity | `.mdv-toolbar h1`             | the page's only h1 lives in the toolbar                                      | `await expect(page.locator(".mdv-toolbar h1")).toHaveCount(1);`                                   | `design-system.spec.ts`   |
| the page's identity | `h1`                          | the page has exactly one h1, chrome included                                 | `await expect(page.locator("h1")).toHaveCount(1);`                                                | `design-system.spec.ts`   |
| the page's identity | `.preview-title`              | the h1 carries the session's title template                                  | `await expect(page.locator(".preview-title")).toHaveText("「notes.md」");`                        | `session-display.spec.ts` |
| the page's identity | `.preview-file-name`          | the file line is absent while the session hides the header                   | `await expect(page.locator(".preview-file-name")).toHaveCount(0);`                                | `session-display.spec.ts` |
| the tab             | `toHaveTitle("Kitchen Sink")` | the tab names the document, not the app                                      | `await expect(page).toHaveTitle("Kitchen Sink");`                                                 | `design-system.spec.ts`   |
| the main landmark   | `main`                        | the document region is `main`, and it is never inert while the panel is open | `await expect(page.locator("main")).not.toHaveAttribute("inert", /.*/u);`                         | `design-system.spec.ts`   |
| the main landmark   | `main#preview-main`           | the document region keeps the identity `main#preview-main`                   | `await expect(page.locator("main#preview-main")).toHaveAttribute("inert", "");`                   | `export-sheet.spec.ts`    |
| the document frame  | `.preview-document`           | the frame is the box the panel overlaps and the column is measured against   | `expect(overlap.width).toBeGreaterThan(0)`                                                        | `design-system.spec.ts`   |
| the reading surface | `#preview-document`           | the reading surface is the skip link's focus target                          | `await expect(page.locator("#preview-document")).toBeFocused();`                                  | `design-system.spec.ts`   |
| the reading surface | `.preview-body h1`            | the reading surface holds no h1 of its own                                   | `await expect(page.locator(".preview-body h1")).toHaveCount(0);`                                  | `design-system.spec.ts`   |
| chrome separation   | `.mdv-toc`                    | a document with fewer than two headings renders no rail, so no gutter        | `await expect(page.locator(".mdv-toc")).toHaveCount(0);`                                          | `design-system.spec.ts`   |
| chrome separation   | `main .mdv-toc`               | chrome is never inside `main`, so an export of it compares equal             | `expect(await page.evaluate(() => document.querySelector("main .mdv-toc") === null)).toBe(true);` | `design-system.spec.ts`   |
