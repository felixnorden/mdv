# First-line detection

A bare fence whose first line names a family is a diagram, and the eleven
covered families each draw from that clause.

```
gantt
  title A plan
  dateFormat YYYY-MM-DD
  section S
  Task :a, 2024-01-01, 3d
```

```
sequenceDiagram
  A->>B: hi
  B-->>A: ok
```

```
classDiagram
  class Animal {
    +String name
    +move()
  }
```

```
stateDiagram-v2
  [*] --> Idle
  Idle --> Busy: go
```

```
erDiagram
  CUSTOMER ||--o{ ORDER : places
```

```
journey
  title My day
  section Go
    Wake: 5: Me
```

```
pie title Pets
  "Dogs" : 386
  "Cats" : 85
```

```
mindmap
  root((A))
    B
    C
```

```
timeline
  title History
  2020 : One
```

```
gitGraph
  commit
  branch dev
  commit
```

```
graph LR
  A --> B
```

A bare fence whose first line is prose stays a code block.

```
Just a paragraph.
```
