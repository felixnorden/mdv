import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  loadRegister,
  parseRegister,
  RegisterInvalid,
  registerPath,
  resolveEveryRow,
  scopeFor,
  SURFACES,
} from "./mapping.ts";

const repo = resolve(import.meta.dirname, "../../../..");
const register = loadRegister(repo);
const committedSource = readFileSync(registerPath(repo), "utf8");

const registerSourceWithoutNoPort = (): string => `# register

| fixture family | metric family | scope |
| -------------- | ------------- | ----- |
| render-1mb | patch-latency | core + block-list |
| (any unlisted pair) | (any) | no-port |

\`\`\`json
{"surfaces":["block-list","chrome","outline-rail","export-sheet"],
 "default":{"scope":"no-port","detail":"unlisted"},
 "rows":[{"fixtureFamily":"render-1mb","metricFamily":"patch-latency","scope":"core + block-list","reason":"r"}]}
\`\`\`
`;

const docWithRow = (fixture: string, metric: string, scope: string): string => `# register

| fixture family | metric family | scope |
| -------------- | ------------- | ----- |
| ${fixture} | ${metric} | ${scope} |
| render-100kb | first-block-paint | no-port |
| (any unlisted pair) | (any) | no-port |

\`\`\`json
{"surfaces":["block-list","chrome","outline-rail","export-sheet"],
 "default":{"scope":"no-port","detail":"unlisted"},
 "rows":[{"fixtureFamily":"${fixture}","metricFamily":"${metric}","scope":"${scope}","reason":"r"},
         {"fixtureFamily":"render-100kb","metricFamily":"first-block-paint","scope":"no-port","detail":"upstream"}]}
\`\`\`
`;

describe("mapping register", () => {
  it("maps a mapped hotspot to the core plus exactly one surface", () => {
    const scope = scopeFor(
      { fixtureFamily: "render-1mb", metricFamily: "patch-latency" },
      register,
    );
    expect(scope).toEqual({ kind: "port", core: true, surfaces: ["block-list"] });
  });

  it("returns the no-port row for an unlisted pair rather than guessing", () => {
    const scope = scopeFor(
      { fixtureFamily: "render-1mb", metricFamily: "gesture-latency" },
      register,
    );
    expect(scope.kind).toBe("no-port");
    if (scope.kind !== "no-port") return;
    expect(scope.reason).toBe("unlisted");
  });

  it("reaches the explicit no-port row and names where the cost lives", () => {
    const scope = scopeFor(
      { fixtureFamily: "render-100kb", metricFamily: "first-block-paint" },
      register,
    );
    expect(scope.kind).toBe("no-port");
    if (scope.kind !== "no-port") return;
    expect(scope.reason).toBe("row-no-port");
    expect(scope.detail).toContain("upstream");
  });

  it("resolves every row and the unlisted default", () => {
    const lines = resolveEveryRow(register);
    expect(lines).toHaveLength(register.rows.length + 1);
    expect(lines.at(-1)).toContain("no-port (unlisted)");
  });

  it("keeps the surface vocabulary closed", () => {
    expect(register.surfaces).toEqual([...SURFACES]);
  });

  it("rejects a register with no no-port row", () => {
    expect(() => parseRegister(registerSourceWithoutNoPort())).toThrow(RegisterInvalid);
  });

  it("rejects a row naming two surfaces", () => {
    expect(() =>
      parseRegister(docWithRow("render-1mb", "patch-latency", "core + block-list + chrome")),
    ).toThrow(/unknown surface|must be/u);
  });

  it("rejects an unknown surface name", () => {
    expect(() =>
      parseRegister(docWithRow("render-1mb", "patch-latency", "core + reading-surface")),
    ).toThrow(/unknown surface/u);
  });

  it("reads the committed document, not a copy", () => {
    expect(registerPath(repo).endsWith("docs/effect-ui/mapping.md")).toBe(true);
    expect(register.rows).toHaveLength(9);
  });

  it("fails when the human table and the machine block disagree", () => {
    const drifted = committedSource.replace(
      '"scope": "core + block-list"',
      '"scope": "core + chrome"',
    );
    expect(drifted).not.toBe(committedSource);
    expect(() => parseRegister(drifted)).toThrow(/disagree/u);
  });
});
