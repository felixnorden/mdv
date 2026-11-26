# Hostile diagram text

The renderer turns diagram text into shapes, text, and links only. Nothing here
executes, and nothing fetches.

```mermaid
flowchart TD
  A[Start] --> B[Done]
  A@{ img: "https://example.com/a.png", label: "A" }
  click A "javascript:onerror=alert(1)"
  click B "https://example.com/a.png"
```
