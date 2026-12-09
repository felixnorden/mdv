/**
 * `check:effect` is the ported arm's own gate, and this file is what keeps it
 * *outside* the root gate until a verdict is recorded: `bun run check` must not
 * reach it, and CI must not run it. Both are read from the files that decide
 * them, so a script edit that quietly folds the ported suite into the root check
 * fails here.
 *
 * The script itself mirrors `check:a11y` — a build of both pages, then the
 * dedicated runner — because the ported build writes into the same output
 * directory and needs the React pass to have run first.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const appDir = fileURLToPath(new URL("../../..", import.meta.url));
const repoRoot = path.resolve(appDir, "../..");

type Scripts = Record<string, string>;

const scriptsOf = (file: string): Scripts => {
  const parsed = JSON.parse(readFileSync(file, "utf8")) as { scripts?: Scripts };
  return parsed.scripts ?? {};
};

const rootScripts = scriptsOf(path.join(repoRoot, "package.json"));
const appScripts = scriptsOf(path.join(appDir, "package.json"));
const workflow = readFileSync(path.join(repoRoot, ".github/workflows/ci.yml"), "utf8");

describe("the ported arm's a11y gate", () => {
  it("is one committed script, and the root gate never reaches it", () => {
    expect(rootScripts["check:a11y:port"]).toBe("bun scripts/check-a11y-port.ts");
    expect(rootScripts.check).not.toContain("check:a11y:port");
    for (const [name, script] of Object.entries(rootScripts)) {
      if (name === "check:a11y:port") continue;
      expect(script, name).not.toContain("check:a11y:port");
    }
  });

  it("adds no CI job: it measures a decision, it does not gate a merge", () => {
    expect(workflow).not.toContain("check:a11y:port");
  });

  it("serves the ported page at / behind the gate's own flag", () => {
    // The rows compare the page's address and its stored state, so the swap must
    // keep the address clean and still satisfy the gate exactly.
    const script = readFileSync(path.join(repoRoot, "scripts/check-a11y-port.ts"), "utf8");
    expect(script).toContain("location.pathname + ");
    // The flag joins the query a row asked for instead of replacing it: the
    // specimen row navigates with `?specimen`, and a flag that overwrote the
    // search would erase the page it named.
    expect(script).toContain("location.pathname + location.search");
    expect(script).toContain('location.search === "" ? "?" : "&"');
    expect(script).toContain("DOMContentLoaded");
    expect(script).toContain("playwright.a11y.config.ts");
    // A run that throws must put the React page back.
    expect(script).toContain("finally {");
  });
});

describe("the ported arm's gate", () => {
  it("is its own script on both sides, so it can be run alone", () => {
    expect(appScripts["check:effect"]).toBe(
      "bun run build:client && playwright test -c playwright.effect.config.ts",
    );
    expect(rootScripts["check:effect"]).toBe("bun run --filter '@mdv/preview' check:effect");
  });

  it("is outside the root check", () => {
    // The root gate is one chain of `bun run` calls; none of them may be this.
    expect(rootScripts.check).not.toContain("check:effect");
    // The precedent is outside too: both browser suites are run by name, never
    // by the default gate.
    expect(rootScripts.check).not.toContain("check:a11y");
    // No other root script may chain it either: a `check:all` that called it
    // would put the ported suite in the default path for anyone who runs the group.
    for (const [name, script] of Object.entries(rootScripts)) {
      if (name === "check:effect") continue;
      expect(script, name).not.toContain("check:effect");
    }
  });

  it("adds no CI job", () => {
    expect(workflow).not.toContain("check:effect");
  });

  it("runs the ported specs, the smoke run and the examples among them", () => {
    // The runner's directory is the ported one, and both report-only specs live
    // there: the axe smoke and the two-arm comparison over every example file.
    const config = readFileSync(path.join(appDir, "playwright.effect.config.ts"), "utf8");
    expect(config).toContain('testDir: "e2e-effect"');
    expect(readFileSync(path.join(appDir, "e2e-effect/smoke.spec.ts"), "utf8")).toContain(
      "AXE_TAGS",
    );
    const examples = readFileSync(path.join(appDir, "e2e-effect/fixtures.spec.ts"), "utf8");
    expect(examples).toContain("fixtures/${folder}");
    // The bench's generated documents are their own inputs, not examples.
    expect(examples).toContain('entry.name !== "generated"');
    expect(examples).toContain("docs/effect-ui/fixtures-report.json");
  });
});
