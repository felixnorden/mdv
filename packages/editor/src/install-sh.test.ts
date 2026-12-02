import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const installScript = readFileSync(path.join(packageRoot, "install.sh"), "utf8");

/** The interpreter, named absolutely: the tests replace PATH on purpose. */
const SHELL = "/bin/sh";

const temporary: string[] = [];

afterEach(() => {
  for (const dir of temporary.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A PATH with only the tools the script needs, so `bun` stays absent. */
const emptyPath = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "mdv-path-"));
  temporary.push(dir);
  const dirname = spawnSync(SHELL, ["-c", "command -v dirname"], {
    encoding: "utf8",
  }).stdout.trim();
  for (const tool of [dirname]) {
    if (tool !== "") {
      symlinkSync(tool, path.join(dir, path.basename(tool)));
    }
  }
  return dir;
};

/** A fake `bun` that records its arguments instead of building anything. */
const fakeBun = (): { readonly path: string; readonly log: string } => {
  const dir = mkdtempSync(path.join(tmpdir(), "mdv-bun-"));
  temporary.push(dir);
  const log = path.join(dir, "calls");
  const bin = path.join(dir, "bin");
  mkdirSync(bin);
  const dirname = spawnSync(SHELL, ["-c", "command -v dirname"], {
    encoding: "utf8",
  }).stdout.trim();
  if (dirname !== "") {
    symlinkSync(dirname, path.join(bin, "dirname"));
  }
  const script = path.join(bin, "bun");
  writeFileSync(script, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\n`);
  chmodSync(script, 0o755);
  return { path: bin, log };
};

/** A checkout shaped like the repository, with or without node_modules. */
const checkout = (options: { readonly dependencies: boolean }): string => {
  const root = mkdtempSync(path.join(tmpdir(), "mdv-root-"));
  temporary.push(root);
  mkdirSync(path.join(root, "packages/app/src"), { recursive: true });
  mkdirSync(path.join(root, "packages/editor"), { recursive: true });
  writeFileSync(path.join(root, "packages/app/src/main.ts"), "");
  writeFileSync(path.join(root, "packages/editor/install.sh"), installScript);
  if (options.dependencies) {
    mkdirSync(path.join(root, "node_modules"));
  }
  return root;
};

const run = (script: string, pathValue: string) =>
  spawnSync(SHELL, [script], {
    encoding: "utf8",
    env: { HOME: process.env["HOME"] ?? "", PATH: pathValue },
  });

describe("install.sh", () => {
  it("names Bun as the requirement when Bun is absent", () => {
    const root = checkout({ dependencies: true });
    const result = run(path.join(root, "packages/editor/install.sh"), emptyPath());

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Bun is required to build the server");
    expect(result.stderr).toContain("vim.g.markdown_viewer_server");
  });

  it("builds without touching the dependencies when node_modules is present", () => {
    const root = checkout({ dependencies: true });
    const bun = fakeBun();
    const result = run(path.join(root, "packages/editor/install.sh"), bun.path);

    expect(result.status).toBe(0);
    const calls = readFileSync(bun.log, "utf8").trim().split("\n");
    expect(calls).toEqual([path.join(root, "scripts/build-editor-server.ts")]);
    expect(result.stdout).not.toContain("installing dependencies");
  });

  it("installs the dependencies first on a fresh clone", () => {
    const root = checkout({ dependencies: false });
    const bun = fakeBun();
    const result = run(path.join(root, "packages/editor/install.sh"), bun.path);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("installing dependencies");
    expect(readFileSync(bun.log, "utf8").trim().split("\n")).toEqual([
      "install --frozen-lockfile",
      path.join(root, "scripts/build-editor-server.ts"),
    ]);
  });

  it("refuses to build outside a checkout", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mdv-bare-"));
    temporary.push(dir);
    const script = path.join(dir, "install.sh");
    writeFileSync(script, installScript);
    mkdirSync(path.join(dir, "..", "placeholder"), { recursive: true });

    const bun = fakeBun();
    const result = run(script, bun.path);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("no checkout");
  });
});
