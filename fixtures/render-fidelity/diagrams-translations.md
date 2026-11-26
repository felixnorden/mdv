# Translations

A deprecated `sequence-diagrams` fence and its Mermaid twin draw the same
picture. Copy returns what the author typed, not the translation.

```sequence-diagrams
title T
A->B: hello
B-->A: ok
```

```mermaid
sequenceDiagram
  title T
  A->>B: hello
  B-->>A: ok
```

A statement outside the published subset shows its source and one error line.

```sequence-diagrams
A->B: hi
nonsense ::= (((
```

The deprecated flowchart syntax translates to a Mermaid flowchart.

```flowchart
st=>start: Start
op=>operation: Do
st->op->e
```

A flowchart statement outside the subset shows its source and one error line.

```flowchart
op=>operation: Do
op->missing
```
