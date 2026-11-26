# Uncovered and undrawn

Every fence below shows its own source plus exactly one error line. None draws.

## Out of scope

```plantuml
A -> B
```

```dot
digraph { A -> B }
```

```graphviz
digraph { A -> B }
```

```chart
{"type":"bar","data":{"labels":["A"],"datasets":[{"data":[1]}]}}
```

```
@startuml
A -> B
@enduml
```

## Registered but not drawn

```agentflow
A
```

```eventmodeling
A
```

```railroad
A
```

```treeView
A
```

```usecase
A
```

```wardley
A
```

```cynefin
A
```

```ishikawa
A
```

```
architecture-beta
  service api
```

```
block-beta
  A
```

```
C4Context
  Person(user, "User")
```

```
kanban
  Todo
```

```
packet
  0-7: "A"
```

```
quadrantChart
  A: 1, 2
```

```
radar-beta
  A: 1
```

```
requirementDiagram
  requirement A {
  }
```

```
sankey-beta
  A,B,1
```

```
swimlane-beta
  A
```

```
treemap
  A
```

```
venn-beta
  A
```

```
xychart-beta
  A
```

```
info
  A
```
