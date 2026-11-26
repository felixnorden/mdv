// @effect-diagnostics asyncFunction:off
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FAMILY_TABLE } from "@mdv/core/protocol";
import { describe, expect, it, vi } from "vitest";

import type { DiagramModule } from "./loader.ts";
import { createLoader, MODULES } from "./loader.ts";

describe("load", () => {
  it("imports a family once when two blocks request it", async () => {
    let release: (module: DiagramModule) => void = () => {};
    const module: DiagramModule = { default: { type: "flowchart" } };
    const importFamily = vi.fn(
      () =>
        new Promise<DiagramModule>((resolve) => {
          release = resolve;
        }),
    );
    const load = createLoader({ importFamily, schedule: (run) => run() });

    const first = load("flowchart");
    const second = load("flowchart");
    release(module);

    await expect(Promise.all([first, second])).resolves.toEqual([module, module]);
    expect(importFamily).toHaveBeenCalledTimes(1);
    expect(importFamily).toHaveBeenCalledWith("flowchart");
  });

  it("resolves the same module twice without importing when two callers finish", async () => {
    const module: DiagramModule = { default: {} };
    const importFamily = vi.fn(async (): Promise<DiagramModule> => module);
    const load = createLoader({ importFamily, schedule: (run) => run() });

    const first = await load("flowchart");
    const second = await load("flowchart");

    expect(first).toBe(module);
    expect(second).toBe(module);
    expect(importFamily).toHaveBeenCalledTimes(1);
  });

  it("imports each family once when a document names nine blocks of one family", async () => {
    let release: (module: DiagramModule) => void = () => {};
    const importFamily = vi.fn(
      () =>
        new Promise<DiagramModule>((resolve) => {
          release = resolve;
        }),
    );
    const load = createLoader({ importFamily, schedule: (run) => run() });

    const promises = Array.from({ length: 9 }, () => load("flowchart"));
    release({ default: {} });
    await Promise.all(promises);

    expect(importFamily).toHaveBeenCalledTimes(1);
  });

  it("requests nothing when the family has no module", async () => {
    const load = createLoader({ schedule: (run) => run() });

    await expect(load("quadrantChart")).rejects.toThrow("no diagram module for quadrantChart");
  });

  it("does not import before the scheduler releases it", async () => {
    const importFamily = vi.fn(async (): Promise<DiagramModule> => ({ default: {} }));
    const scheduler: { run: (() => void) | null } = { run: null };
    const load = createLoader({
      importFamily,
      schedule: (run) => {
        scheduler.run = run;
      },
    });

    const promise = load("flowchart");
    expect(importFamily).not.toHaveBeenCalled();

    scheduler.run?.();
    await expect(promise).resolves.toEqual({ default: {} });
    expect(importFamily).toHaveBeenCalledTimes(1);
  });
});

const clientDir = fileURLToPath(new URL("..", import.meta.url));

const walk = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const sources = (): { path: string; source: string }[] =>
  walk(clientDir)
    .filter(
      (file) =>
        (file.endsWith(".ts") || file.endsWith(".tsx")) &&
        !file.endsWith(".test.ts") &&
        !file.endsWith(".test.tsx"),
    )
    .map((file) => ({ path: path.relative(clientDir, file), source: readFileSync(file, "utf8") }));

describe("the lazy boundary", () => {
  it("registers exactly the table's covered families when both sets are read", () => {
    const covered = FAMILY_TABLE.filter((row) => row.coverage === "covered").map((row) => row.name);

    expect(Object.keys(MODULES).toSorted()).toEqual(covered.toSorted());
  });

  it("names the renderer's diagram entries only in the loader when the client directory is scanned", () => {
    const offenders = sources()
      .filter((file) => file.path !== path.join("diagram", "loader.ts"))
      .filter((file) => file.source.includes("pele/diagrams/"))
      .map((file) => file.path);

    expect(offenders).toEqual([]);
  });

  it("imports the renderer or the sanitiser only from the diagram directory", () => {
    const offenders = sources()
      .filter((file) => !file.path.startsWith(`diagram${path.sep}`) && file.path !== "diagram")
      .filter((file) =>
        ["pele/", "hast-util-from-html", "hast-util-sanitize"].some((needle) =>
          file.source.includes(needle),
        ),
      )
      .map((file) => file.path);

    expect(offenders).toEqual([]);
  });

  it("core declares no renderer dependency when its manifest is read", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../../../../core/package.json", import.meta.url), "utf8"),
    ) as {
      readonly dependencies?: Readonly<Record<string, string>>;
      readonly devDependencies?: Readonly<Record<string, string>>;
    };

    expect(manifest.dependencies?.["pele"]).toBeUndefined();
    expect(manifest.devDependencies?.["pele"]).toBeUndefined();
  });
});
