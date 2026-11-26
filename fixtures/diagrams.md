# Diagrams

One Mermaid fence becomes one drawing inside a region the server reserved.

```mermaid
flowchart TD
  A[Start] --> B[Done]
```

A paragraph after it.

A bare fence whose first line names a family is a diagram.

```
gantt
  title A plan
  dateFormat YYYY-MM-DD
  section S
  Task :a, 2024-01-01, 3d
```

A bare fence whose first line is prose stays a code block.

```
Just a paragraph.
```

A deprecated `sequence-diagrams` fence and its Mermaid twin draw the same
picture, and copy returns the author's text.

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

The deprecated flowchart syntax draws the flowchart it names.

```flowchart
st=>start: Start
op=>operation: Do
st->op->e
```

A `plantuml` fence and a family this plan does not draw show their source and one
line.

```plantuml
A -> B
```

```mermaid
quadrantChart
  A: 1, 2
```

A diagram the renderer rejects reveals its source and one line.

```mermaid
flowchart TD
  subgraph one
  A --> B
```

A paragraph after the rejected diagram stays where it was.
