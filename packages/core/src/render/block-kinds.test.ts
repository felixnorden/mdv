import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { BlockKindSchema } from "../model.ts";

const decode = Schema.decodeUnknownSync(BlockKindSchema);

describe("BlockKindSchema", () => {
  it("accepts the three additive kinds", () => {
    expect(decode("math")).toBe("math");
    expect(decode("toc")).toBe("toc");
    expect(decode("footnote")).toBe("footnote");
  });

  it("accepts the diagram kind and still rejects an unknown one", () => {
    expect(decode("diagram")).toBe("diagram");
    expect(() => decode("diagram-ish")).toThrow();
  });
});
