import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import { EXPORT_FAMILIES } from "../../vite.export.config.ts";
import { MODULES } from "../client/diagram/loader.ts";

describe("export family build", () => {
  it("covers every key of the loader's module map", () => {
    expect([...EXPORT_FAMILIES].toSorted()).toEqual(Object.keys(MODULES).toSorted());
  });
});
