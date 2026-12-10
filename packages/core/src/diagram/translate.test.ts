import { Result } from "effect";
import { describe, expect, it } from "vitest";

import { translateFence } from "./translate.ts";

describe("translateFence", () => {
  it('rewrites a sequence-diagrams statement list when the syntax is "sequence-diagrams"', () => {
    const source = "title T\nA->B: hello\nB-->A: ok";

    const translation = translateFence({ syntax: "sequence-diagrams", source });

    expect(translation).toEqual(
      Result.succeed({
        text: "sequenceDiagram\n  title T\n  A->>B: hello\n  B-->>A: ok",
        lines: [1, 1, 2, 3],
      }),
    );
  });

  it("reports an untranslatable construct when a statement is outside the subset", () => {
    const source = "A->B: hi\nnonsense ::= (((\n";

    const translation = translateFence({ syntax: "sequence-diagrams", source });

    expect(translation).toEqual(Result.fail({ failure: "untranslatable", line: 2 }));
  });

  it("keeps a colon inside a message when the statement has one", () => {
    const translation = translateFence({ syntax: "sequence-diagrams", source: "A->B: ratio 3:1" });

    expect(translation).toEqual(
      Result.succeed({
        text: "sequenceDiagram\n  A->>B: ratio 3:1",
        lines: [1, 1],
      }),
    );
  });

  it("reports the source line when a blank line precedes the rejection", () => {
    const translation = translateFence({
      syntax: "sequence-diagrams",
      source: "title T\n\nnonsense ::= (((\n",
    });

    expect(translation).toEqual(Result.fail({ failure: "untranslatable", line: 3 }));
  });

  it("maps a translated sequence line past a blank line back to the fence", () => {
    const translation = translateFence({
      syntax: "sequence-diagrams",
      source: "title T\n\nA->: hi",
    });

    expect(translation).toEqual(
      Result.succeed({
        text: "sequenceDiagram\n  title T\n  A->>: hi",
        lines: [1, 1, 3],
      }),
    );
  });

  it("maps a translated flowchart line past a blank line back to the fence", () => {
    const translation = translateFence({
      syntax: "flowchart",
      source: "op=>operation: Do\n\nop->e",
    });

    expect(translation).toEqual(
      Result.succeed({
        text: "flowchart TD\n  op[Do]\n  op --> e",
        lines: [1, 1, 3],
      }),
    );
  });

  it('rewrites a flowchart node-and-edge list when the syntax is "flowchart"', () => {
    const source = "st=>start: Start\nop=>operation: Do\nst->op->e";

    const translation = translateFence({ syntax: "flowchart", source });

    expect(translation).toEqual(
      Result.succeed({
        text: "flowchart TD\n  st([Start])\n  op[Do]\n  st --> op\n  op --> e",
        lines: [1, 1, 2, 3, 3],
      }),
    );
  });

  it("reports an untranslatable construct when a flowchart statement names no known node", () => {
    const source = "op=>operation: Do\nop->missing";

    const translation = translateFence({ syntax: "flowchart", source });

    expect(translation).toEqual(Result.fail({ failure: "untranslatable", line: 2 }));
  });

  it("reports the source line when a flowchart blank line precedes the rejection", () => {
    const source = "op=>operation: Do\n\nop->missing\n";

    const translation = translateFence({ syntax: "flowchart", source });

    expect(translation).toEqual(Result.fail({ failure: "untranslatable", line: 3 }));
  });

  it("leaves an already-Mermaid flowchart untouched when the syntax is mermaid", () => {
    const source = "flowchart LR\n  A --> B\n";

    const translation = translateFence({ syntax: "mermaid", source });

    expect(translation).toEqual(Result.succeed({ text: source }));
  });
});
