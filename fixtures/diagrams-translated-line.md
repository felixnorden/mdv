# A translated diagram the renderer rejects

The server translates a `flowchart` fence before the page paints. The renderer
can still reject the translated text, and the sentence names the line the
author wrote, not the translated line.

```flowchart
op=>operation: a{b}
op->e
```

A paragraph after the rejected diagram stays where it was.
