import { it } from "@effect/vitest";
import { Array as Arr, Number as Num, Option, Schema } from "effect";
import { describe, expect } from "vitest";

import type { BlockId } from "../model.ts";

import { resolveLine, type CursorBlock } from "./cursor.ts";

const block = (id: string, startLine: number, endLine: number): CursorBlock => ({
  id: id as BlockId,
  range: { startLine, endLine },
});

const blocks: readonly CursorBlock[] = [block("b1", 1, 4), block("b2", 5, 9), block("b3", 10, 12)];

describe("line-to-block resolution", () => {
  it("resolves the block whose range contains the line", () => {
    expect(resolveLine({ blocks, line: 7, fraction: 0.5, seq: 3 })).toEqual({
      blockId: "b2",
      line: 7,
      fraction: 0.5,
      seq: 3,
    });
  });

  it("resolves nothing outside every range", () => {
    expect(resolveLine({ blocks, line: 40, fraction: 0.5, seq: 3 })).toBeNull();
  });

  it("resolves a line on a boundary to the earlier block", () => {
    expect(resolveLine({ blocks, line: 5, fraction: 0, seq: 1 })?.blockId).toBe("b2");
    expect(resolveLine({ blocks, line: 4, fraction: 0, seq: 1 })?.blockId).toBe("b1");
  });

  it("carries the sequence it resolved against", () => {
    expect(resolveLine({ blocks, line: 7, fraction: 0.25, seq: 9 })?.seq).toBe(9);
  });

  it.prop(
    "resolves the first containing block or nothing, for any span and line",
    [Schema.Array(Schema.Struct({ startLine: Schema.Int, endLine: Schema.Int })), Schema.Int],
    ([spans, line]) => {
      const generated = Arr.map(spans, (span, index) =>
        block(`b${index}`, span.startLine, span.endLine),
      );
      const resolved = resolveLine({ blocks: generated, line, fraction: 0.5, seq: 7 });
      const first = Option.getOrUndefined(
        Arr.findFirst(generated, (candidate) =>
          Num.between(line, {
            minimum: candidate.range.startLine,
            maximum: candidate.range.endLine,
          }),
        ),
      );

      expect(resolved?.blockId ?? null).toBe(first?.id ?? null);
      if (resolved !== null) {
        expect(resolved.line).toBe(line);
        expect(resolved.fraction).toBe(0.5);
        expect(resolved.seq).toBe(7);
      }
    },
  );
});
