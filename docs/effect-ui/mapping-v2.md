---
date: 2026-12-06T17:45:00.000Z
slug: effect-ui
kind: mapping-register
revision: 2
supersedes: docs/effect-ui/mapping.md
status: committed
reason: >-
  Calibration showed the replay harness removes the server from the measured path.
  First-block paint and heap were registered as upstream (no-port); with replay they are
  client-side mount, render and retention, so both are re-mapped to the block list. The
  original register stays committed as the pre-run version.
---

# Effect UI scope register, revision 2

Committed **before the port decision** and after the first calibration run. Revision 1 stays at
`docs/effect-ui/mapping.md`; this revision records why its no-port premises changed.

Every row is `core + exactly one surface`. Any unlisted pair is no-port.

| fixture family      | metric family     | scope               |
| ------------------- | ----------------- | ------------------- |
| render-1mb          | first-block-paint | core + block-list   |
| render-100kb        | first-block-paint | core + block-list   |
| render-1mb          | patch-latency     | core + block-list   |
| render-1mb          | scroll-p95        | core + block-list   |
| render-100kb        | patch-latency     | core + block-list   |
| render-1mb          | gesture-latency   | core + chrome       |
| kitchen-sink        | gesture-latency   | core + chrome       |
| kitchen-sink        | scroll-p95        | core + outline-rail |
| pinned-document     | gesture-latency   | core + export-sheet |
| pinned-document     | heap              | core + block-list   |
| (any unlisted pair) | (any)             | no-port             |

Revision reasons:

- **`first-block-paint` on both render fixtures was no-port** on the premise that markup production
  and highlighting happen upstream. The replay harness removes the server, so the measured 354 ms
  (1 MB) and 82 ms (100 KB) are client-side mount, parse and first render. The block list owns that.
- **`heap` on the pinned document was no-port** on the premise that the retained AST belongs to the
  core. The measured delta is client retention across the rendered blocks, so the block list owns it
  too.
- No family is explicitly no-port now. The unlisted default remains the fail-closed path, and the
  loader requires it.

## Machine form

The table above and this block are asserted equal by `mapping.test.ts`.

```json
{
  "surfaces": ["block-list", "chrome", "outline-rail", "export-sheet"],
  "default": {
    "scope": "no-port",
    "detail": "unlisted pairs are no-port; the register never guesses"
  },
  "rows": [
    {
      "fixtureFamily": "render-1mb",
      "metricFamily": "first-block-paint",
      "scope": "core + block-list",
      "reason": "replay removes the server; the 354 ms is client mount and first render"
    },
    {
      "fixtureFamily": "render-100kb",
      "metricFamily": "first-block-paint",
      "scope": "core + block-list",
      "reason": "replay removes the server; the 82 ms is client mount and first render"
    },
    {
      "fixtureFamily": "render-1mb",
      "metricFamily": "patch-latency",
      "scope": "core + block-list",
      "reason": "the block list owns per-block patching"
    },
    {
      "fixtureFamily": "render-1mb",
      "metricFamily": "scroll-p95",
      "scope": "core + block-list",
      "reason": "scroll cost is block rendering"
    },
    {
      "fixtureFamily": "render-100kb",
      "metricFamily": "patch-latency",
      "scope": "core + block-list",
      "reason": "the block list owns per-block patching"
    },
    {
      "fixtureFamily": "render-1mb",
      "metricFamily": "gesture-latency",
      "scope": "core + chrome",
      "reason": "a chrome toggle re-derives the whole document today; the chrome region owns it"
    },
    {
      "fixtureFamily": "kitchen-sink",
      "metricFamily": "gesture-latency",
      "scope": "core + chrome",
      "reason": "the gestures are chrome controls"
    },
    {
      "fixtureFamily": "kitchen-sink",
      "metricFamily": "scroll-p95",
      "scope": "core + outline-rail",
      "reason": "the rail drives scroll navigation"
    },
    {
      "fixtureFamily": "pinned-document",
      "metricFamily": "gesture-latency",
      "scope": "core + export-sheet",
      "reason": "the document's gesture is the export trigger"
    },
    {
      "fixtureFamily": "pinned-document",
      "metricFamily": "heap",
      "scope": "core + block-list",
      "reason": "the measured delta is client retention across rendered blocks"
    }
  ]
}
```
