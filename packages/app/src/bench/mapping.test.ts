import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  loadRegister,
  parseRegister,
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
    const scope = scopeFor({ fixtureFamily: "render-100kb", metricFamily: "heap" }, register);
    expect(scope.kind).toBe("no-port");
    if (scope.kind !== "no-port") return;
    expect(scope.reason).toBe("unlisted");
  });

  it("lists the chrome toggle on render-1mb as core + chrome", () => {
    const scope = scopeFor(
      { fixtureFamily: "render-1mb", metricFamily: "gesture-latency" },
      register,
    );
    expect(scope).toEqual({ kind: "port", core: true, surfaces: ["chrome"] });
    expect(register.rows).toHaveLength(10);
  });

  it("maps the re-registered first-block row to the block list", () => {
    const scope = scopeFor(
      { fixtureFamily: "render-100kb", metricFamily: "first-block-paint" },
      register,
    );
    expect(scope).toEqual({ kind: "port", core: true, surfaces: ["block-list"] });
  });

  it("maps the re-registered heap row to the block list", () => {
    const scope = scopeFor({ fixtureFamily: "pinned-document", metricFamily: "heap" }, register);
    expect(scope).toEqual({ kind: "port", core: true, surfaces: ["block-list"] });
  });

  it("resolves every row and moves the unlisted example to a pair with no row", () => {
    const lines = resolveEveryRow(register);
    expect(lines).toHaveLength(register.rows.length + 1);
    expect(lines.at(-1)).toBe("render-100kb/heap -> no-port (unlisted)");
  });

  it("keeps the surface vocabulary closed", () => {
    expect(SURFACES).toEqual(["block-list", "chrome", "outline-rail", "export-sheet"]);
    expect(register.surfaces).toEqual([...SURFACES]);
  });

  it("accepts a register whose only no-port path is the default", () => {
    const parsed = parseRegister(registerSourceWithoutNoPort());
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.default.scope).toBe("no-port");
  });

  it("rejects a register with no default no-port row", () => {
    const source = registerSourceWithoutNoPort().replace(
      '"default":{"scope":"no-port","detail":"unlisted"}',
      '"default":{"scope":"core + chrome","detail":"unlisted"}',
    );
    expect(() => parseRegister(source)).toThrow(/default must be a no-port/u);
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
    expect(registerPath(repo).endsWith("docs/effect-ui/mapping-v2.md")).toBe(true);
    expect(parseRegister(committedSource).rows).toHaveLength(register.rows.length);
    expect(register.rows).toHaveLength(10);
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
