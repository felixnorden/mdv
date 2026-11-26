import { describe, expect, it } from "vitest";

import { classifyFence } from "./classify.ts";

describe("classifyFence", () => {
  it('names the flowchart family when a mermaid fence\'s first line is "flowchart TD"', () => {
    const classification = classifyFence({
      info: "mermaid",
      content: "flowchart TD\n  A[Start] --> B[Done]\n",
      marker: null,
    });

    expect(classification).toEqual({
      family: "flowchart",
      coverage: "covered",
      syntax: "mermaid",
    });
  });

  it('reports no diagram when the info string is "typescript"', () => {
    const classification = classifyFence({
      info: "typescript",
      content: "flowchart TD\n",
      marker: null,
    });

    expect(classification).toBeNull();
  });

  it("classifies an unrecognisable mermaid body as uncovered", () => {
    const classification = classifyFence({
      info: "mermaid",
      content: "%% just a comment\n",
      marker: null,
    });

    expect(classification).toEqual({ family: "mermaid", coverage: "uncovered", syntax: "mermaid" });
  });

  it('names the gantt family when a plain fence\'s first line is "gantt"', () => {
    const classification = classifyFence({
      info: "",
      content: "gantt\n  title A\n  section S\n  T :a, 2024-01-01, 3d\n",
      marker: null,
    });

    expect(classification).toEqual({ family: "gantt", coverage: "covered", syntax: "gantt" });
  });

  it('names the sequence family when a "text" fence\'s first line is "sequenceDiagram"', () => {
    const classification = classifyFence({
      info: "text",
      content: "sequenceDiagram\n  A->>B: hi\n",
      marker: null,
    });

    expect(classification).toEqual({
      family: "sequence",
      coverage: "covered",
      syntax: "sequenceDiagram",
    });
  });

  it('names the er family when an unlabelled fence\'s first line is "erDiagram"', () => {
    const classification = classifyFence({
      info: "",
      content: "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n",
      marker: null,
    });

    expect(classification).toEqual({ family: "er", coverage: "covered", syntax: "erDiagram" });
  });

  it('names the mindmap family when a mermaid fence\'s first line is "mindmap"', () => {
    const classification = classifyFence({
      info: "mermaid",
      content: "mindmap\n  root((A))\n",
      marker: null,
    });

    expect(classification).toEqual({ family: "mindmap", coverage: "covered", syntax: "mermaid" });
  });

  it('names the gitGraph family when a bare fence\'s first line is "gitGraph"', () => {
    const classification = classifyFence({
      info: "",
      content: "gitGraph\n  commit\n",
      marker: null,
    });

    expect(classification).toEqual({ family: "gitGraph", coverage: "covered", syntax: "gitGraph" });
  });

  it("reports no diagram when an unlabelled fence's first line is prose", () => {
    const classification = classifyFence({
      info: "",
      content: "Just a paragraph.\n",
      marker: null,
    });

    expect(classification).toBeNull();
  });

  it("does not reinterpret a declared language when its body starts with a marker", () => {
    const classification = classifyFence({
      info: "python",
      content: "graph = build()\n",
      marker: null,
    });

    expect(classification).toBeNull();
  });

  it("names the plantuml family as uncovered when the language is plantuml", () => {
    const classification = classifyFence({
      info: "plantuml",
      content: "A -> B\n",
      marker: null,
    });

    expect(classification).toEqual({
      family: "plantuml",
      coverage: "uncovered",
      syntax: "plantuml",
    });
  });

  it("names the plantuml family as uncovered when a bare fence opens with @startuml", () => {
    const classification = classifyFence({
      info: "",
      content: "@startuml\nA -> B\n@enduml\n",
      marker: "open",
    });

    expect(classification).toEqual({
      family: "plantuml",
      coverage: "uncovered",
      syntax: "@startuml",
    });
  });

  it("stays null when a bare fence has no marker, no language, and a prose first line", () => {
    const classification = classifyFence({
      info: "",
      content: "Plain text.\n",
      marker: null,
    });

    expect(classification).toBeNull();
  });
});
