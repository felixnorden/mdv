import { it } from "@effect/vitest";
import { Array as Arr, Order, Record as Rec } from "effect";
import { describe, expect } from "vitest";

import { EXPORT_FAMILIES } from "../../vite.export.config.ts";
import { MODULES } from "../client/diagram/loader.ts";

describe("export family build", () => {
  it("covers every key of the loader's module map", () => {
    expect(Arr.sort(EXPORT_FAMILIES, Order.String)).toEqual(
      Arr.sort(Rec.keys(MODULES), Order.String),
    );
  });
});
