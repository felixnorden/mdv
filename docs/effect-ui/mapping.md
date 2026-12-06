# Effect UI scope register

Committed **before the first calibration number existed**. The hotspot comes from the
verdict engine; this register turns it into a port scope. An unlisted pair is no-port:
the table never becomes a guess after the numbers are visible.

Surface vocabulary: `block-list`, `chrome`, `outline-rail`, `export-sheet`.
Every row is `core + exactly one surface`, or `no-port`.

| fixture family      | metric family     | scope               |
| ------------------- | ----------------- | ------------------- |
| render-1mb          | patch-latency     | core + block-list   |
| render-1mb          | scroll-p95        | core + block-list   |
| render-100kb        | patch-latency     | core + block-list   |
| kitchen-sink        | gesture-latency   | core + chrome       |
| kitchen-sink        | scroll-p95        | core + outline-rail |
| pinned-document     | gesture-latency   | core + export-sheet |
| render-1mb          | first-block-paint | no-port             |
| render-100kb        | first-block-paint | no-port             |
| pinned-document     | heap              | no-port             |
| (any unlisted pair) | (any)             | no-port             |

Reason column, as prose:

- `first-block-paint` on a large synthetic document is paid in markup production and highlighting
  **upstream of the client**, so no client port moves it.
- `heap` on the pinned document is the core's retained AST, also upstream.
- everything unlisted is no-port, because an unmapped combination must never become a guess.

## Machine form

The table above and this block are asserted equal by `mapping.test.ts`, so they cannot drift.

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
      "fixtureFamily": "render-1mb",
      "metricFamily": "first-block-paint",
      "scope": "no-port",
      "detail": "markup production and highlighting are upstream of the client"
    },
    {
      "fixtureFamily": "render-100kb",
      "metricFamily": "first-block-paint",
      "scope": "no-port",
      "detail": "markup production and highlighting are upstream of the client"
    },
    {
      "fixtureFamily": "pinned-document",
      "metricFamily": "heap",
      "scope": "no-port",
      "detail": "the retained AST belongs to the core, upstream of the client"
    }
  ]
}
```
