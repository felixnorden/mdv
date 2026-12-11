import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { pipe, String as Str } from "effect";
import { afterEach, describe, expect, it } from "vitest";

// The repository root is the plugin root, so that is where the hook lives.
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const installScript = readFileSync(path.join(repoRoot, "install.sh"), "utf8");

const SHELL = "/bin/sh";

const temporary: string[] = [];

afterEach(() => {
  for (const dir of temporary.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const scratch = (prefix: string): string => {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  temporary.push(dir);
  return dir;
};

const which = (tool: string): string | null => {
  const found = Str.trim(
    spawnSync(SHELL, ["-c", `command -v ${tool}`], { encoding: "utf8" }).stdout,
  );
  return found === "" ? null : found;
};

const realPath = (): string => process.env["PATH"] ?? "";

/**
 * A PATH with the shell tools the script calls, but no curl, wget, Bun, or
 * checksum tool, so the download cannot happen and the build cannot either.
 */
const barePath = (): string => {
  const dir = scratch("mdv-path-");
  for (const tool of [
    "awk",
    "chmod",
    "cp",
    "dirname",
    "mkdir",
    "mktemp",
    "rm",
    "sed",
    "tar",
    "uname",
  ]) {
    const found = which(tool);
    if (found !== null) symlinkSync(found, path.join(dir, tool));
  }
  return dir;
};

/** A fake `bun` that records its arguments; prepended to the real PATH. */
const fakeBun = (): { readonly path: string; readonly log: string } => {
  const dir = scratch("mdv-bun-");
  const log = path.join(dir, "calls");
  const bin = path.join(dir, "bin");
  mkdirSync(bin);
  const script = path.join(bin, "bun");
  writeFileSync(script, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\n`);
  chmodSync(script, 0o755);
  return { path: bin, log };
};

/** A checkout shaped like the repository, with or without node_modules. */
const checkout = (options: { readonly dependencies: boolean }): string => {
  const root = scratch("mdv-root-");
  mkdirSync(path.join(root, "packages/app/src"), { recursive: true });
  writeFileSync(path.join(root, "packages/app/src/main.ts"), "");
  writeFileSync(path.join(root, "install.sh"), installScript);
  if (options.dependencies) mkdirSync(path.join(root, "node_modules"));
  return root;
};

/** The artifact name the script resolves on this host. */
const hostName = (): string => {
  const uname = (flag: string): string =>
    Str.trim(spawnSync("uname", [flag], { encoding: "utf8" }).stdout);
  const os = uname("-s") === "Darwin" ? "darwin" : "linux";
  const arch = uname("-m") === "arm64" || uname("-m") === "aarch64" ? "arm64" : "x64";
  return `mdv-${os}-${arch}`;
};

/** A release directory holding this host's tarball and checksum, like a tag. */
const release = (options: {
  readonly checksum: "correct" | "wrong";
  readonly binary?: string;
}): string => {
  const dir = scratch("mdv-release-");
  const payload = scratch("mdv-payload-");
  const name = hostName();
  mkdirSync(path.join(payload, "client"));
  writeFileSync(path.join(payload, "client/index.html"), "<!doctype html>");
  writeFileSync(path.join(payload, name), options.binary ?? "binary");

  const asset = path.join(dir, `${name}.tar.gz`);
  const tar = spawnSync("tar", ["-czf", asset, "-C", payload, "."], { encoding: "utf8" });
  if (tar.status !== 0) throw new Error(`tar failed: ${tar.stderr}`);

  const shasum = which("sha256sum") === null ? "shasum -a 256" : "sha256sum";
  const sum = Str.trim(
    spawnSync(SHELL, ["-c", `${shasum} '${asset}' | awk '{print $1}'`], {
      encoding: "utf8",
    }).stdout,
  );
  const digest = options.checksum === "correct" ? sum : Str.repeat("0", 64);
  writeFileSync(`${asset}.sha256`, `${digest}  ${name}.tar.gz\n`);
  return dir;
};

const run = (script: string, pathValue: string, env: Record<string, string> = {}) =>
  spawnSync(SHELL, [script], {
    encoding: "utf8",
    env: {
      HOME: process.env["HOME"] ?? "",
      PATH: pathValue,
      MDV_CACHE_DIR: scratch("mdv-cache-"),
      ...env,
    },
  });

describe("install.sh", () => {
  it("installs the release tarball when the download succeeds", () => {
    const dir = release({ checksum: "correct" });
    const target = scratch("mdv-install-");
    const root = checkout({ dependencies: false });
    const name = hostName();

    const result = run(path.join(root, "install.sh"), realPath(), {
      MDV_RELEASE_BASE_URL: `file://${dir}`,
      MDV_INSTALL_DIR: target,
    });

    expect(result.stdout).toContain(`downloading ${name}.tar.gz`);
    expect(result.stdout).toContain(`server: ${path.join(target, name)}`);
    expect(readFileSync(path.join(target, name), "utf8")).toBe("binary");
    expect(readFileSync(path.join(target, "client/index.html"), "utf8")).toBe("<!doctype html>");
  });

  it("does not download again when the installed digest matches", () => {
    const dir = release({ checksum: "correct" });
    const target = scratch("mdv-install-");
    const root = checkout({ dependencies: false });
    const name = hostName();
    const env = {
      MDV_RELEASE_BASE_URL: `file://${dir}`,
      MDV_INSTALL_DIR: target,
    };

    expect(run(path.join(root, "install.sh"), realPath(), env).status).toBe(0);
    const second = run(path.join(root, "install.sh"), realPath(), env);

    expect(second.status).toBe(0);
    expect(second.stdout).not.toContain("downloading");
    expect(second.stderr).toContain("already current");
    expect(readFileSync(path.join(target, name), "utf8")).toBe("binary");
  });

  it("reuses a cached tarball for a fresh install directory", () => {
    const dir = release({ checksum: "correct" });
    const cache = scratch("mdv-cache-");
    const root = checkout({ dependencies: false });
    const name = hostName();
    const sum =
      pipe(
        readFileSync(path.join(dir, `${name}.tar.gz.sha256`), "utf8"),
        Str.trim,
        Str.split(/\s+/),
      )[0] ?? "";

    const first = run(path.join(root, "install.sh"), realPath(), {
      MDV_RELEASE_BASE_URL: `file://${dir}`,
      MDV_INSTALL_DIR: scratch("mdv-install-"),
      MDV_CACHE_DIR: cache,
    });
    expect(first.status).toBe(0);
    expect(existsSync(path.join(cache, sum, `${name}.tar.gz`))).toBe(true);

    const target = scratch("mdv-install-");
    const second = run(path.join(root, "install.sh"), realPath(), {
      MDV_RELEASE_BASE_URL: `file://${dir}`,
      MDV_INSTALL_DIR: target,
      MDV_CACHE_DIR: cache,
    });

    expect(second.status).toBe(0);
    expect(second.stdout).not.toContain("downloading");
    expect(second.stderr).toContain("used the cached");
    expect(readFileSync(path.join(target, name), "utf8")).toBe("binary");
  });

  it("downloads when the release digest changes", () => {
    const first = release({ checksum: "correct" });
    const second = release({ checksum: "correct", binary: "newer" });
    const target = scratch("mdv-install-");
    const cache = scratch("mdv-cache-");
    const root = checkout({ dependencies: false });
    const name = hostName();
    const env = { MDV_INSTALL_DIR: target, MDV_CACHE_DIR: cache };

    expect(
      run(path.join(root, "install.sh"), realPath(), {
        ...env,
        MDV_RELEASE_BASE_URL: `file://${first}`,
      }).status,
    ).toBe(0);
    const result = run(path.join(root, "install.sh"), realPath(), {
      ...env,
      MDV_RELEASE_BASE_URL: `file://${second}`,
    });

    expect(result.stdout).toContain(`downloading ${name}.tar.gz`);
    expect(readFileSync(path.join(target, name), "utf8")).toBe("newer");
  });

  it("replaces the server with a new inode", () => {
    if (process.platform === "win32") return;
    const first = release({ checksum: "correct" });
    const second = release({ checksum: "correct", binary: "newer" });
    const target = scratch("mdv-install-");
    const root = checkout({ dependencies: false });
    const name = hostName();
    const env = { MDV_INSTALL_DIR: target };

    expect(
      run(path.join(root, "install.sh"), realPath(), {
        ...env,
        MDV_RELEASE_BASE_URL: `file://${first}`,
      }).status,
    ).toBe(0);
    const before = statSync(path.join(target, name)).ino;

    expect(
      run(path.join(root, "install.sh"), realPath(), {
        ...env,
        MDV_RELEASE_BASE_URL: `file://${second}`,
      }).status,
    ).toBe(0);

    expect(statSync(path.join(target, name)).ino).not.toBe(before);
  });

  it("replaces a corrupt cache entry", () => {
    const dir = release({ checksum: "correct" });
    const cache = scratch("mdv-cache-");
    const root = checkout({ dependencies: false });
    const name = hostName();
    const sum =
      pipe(
        readFileSync(path.join(dir, `${name}.tar.gz.sha256`), "utf8"),
        Str.trim,
        Str.split(/\s+/),
      )[0] ?? "";
    const entry = path.join(cache, sum, `${name}.tar.gz`);
    mkdirSync(path.dirname(entry), { recursive: true });
    writeFileSync(entry, "corrupt");

    const target = scratch("mdv-install-");
    const result = run(path.join(root, "install.sh"), realPath(), {
      MDV_RELEASE_BASE_URL: `file://${dir}`,
      MDV_INSTALL_DIR: target,
      MDV_CACHE_DIR: cache,
    });

    expect(result.stdout).toContain("downloading");
    expect(readFileSync(path.join(target, name), "utf8")).toBe("binary");
    expect(readFileSync(entry).subarray(0, 2)).toEqual(Buffer.from([0x1f, 0x8b]));
  });

  it("keeps the installed server when the release cannot be checked", () => {
    const dir = release({ checksum: "correct" });
    const target = scratch("mdv-install-");
    const root = checkout({ dependencies: true });
    const bun = fakeBun();
    const name = hostName();

    const first = run(path.join(root, "install.sh"), realPath(), {
      MDV_RELEASE_BASE_URL: `file://${dir}`,
      MDV_INSTALL_DIR: target,
    });
    expect(first.status).toBe(0);

    const second = run(path.join(root, "install.sh"), `${bun.path}:${realPath()}`, {
      MDV_RELEASE_BASE_URL: `file://${scratch("mdv-empty-")}`,
      MDV_INSTALL_DIR: target,
    });

    expect(second.status).toBe(0);
    expect(second.stderr).toContain("keeping the installed server");
    expect(existsSync(bun.log)).toBe(false);
    expect(readFileSync(path.join(target, name), "utf8")).toBe("binary");
  });

  it("refuses a download whose checksum does not match", () => {
    const dir = release({ checksum: "wrong" });
    const target = scratch("mdv-install-");
    const root = checkout({ dependencies: true });
    const bun = fakeBun();

    const result = run(path.join(root, "install.sh"), `${bun.path}:${realPath()}`, {
      MDV_RELEASE_BASE_URL: `file://${dir}`,
      MDV_INSTALL_DIR: target,
    });

    expect(result.stderr).toContain("checksum mismatch");
    // The bad bytes never land; the build runs instead.
    expect(result.stderr).toContain("building from source instead");
    expect(readFileSync(bun.log, "utf8")).toContain("scripts/build-editor-server.ts");
    expect(() => readFileSync(path.join(target, hostName()))).toThrow();
  });

  it("builds from the checkout when no download is possible", () => {
    const root = checkout({ dependencies: true });
    const bun = fakeBun();

    const result = run(path.join(root, "install.sh"), `${bun.path}:${realPath()}`, {
      MDV_RELEASE_BASE_URL: `file://${scratch("mdv-empty-")}`,
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toContain("building from source instead");
    expect(Str.trim(readFileSync(bun.log, "utf8"))).toBe(
      path.join(root, "scripts/build-editor-server.ts"),
    );
  });

  it("builds straight away when a developer asks for it", () => {
    const root = checkout({ dependencies: true });
    const bun = fakeBun();
    const dir = release({ checksum: "correct" });

    const result = run(path.join(root, "install.sh"), `${bun.path}:${realPath()}`, {
      MDV_RELEASE_BASE_URL: `file://${dir}`,
      MDV_BUILD_FROM_SOURCE: "1",
    });

    expect(result.stdout).not.toContain("downloading");
    expect(Str.trim(readFileSync(bun.log, "utf8"))).toBe(
      path.join(root, "scripts/build-editor-server.ts"),
    );
  });

  it("installs the dependencies first on a fresh clone", () => {
    const root = checkout({ dependencies: false });
    const bun = fakeBun();

    const result = run(path.join(root, "install.sh"), `${bun.path}:${realPath()}`, {
      MDV_RELEASE_BASE_URL: `file://${scratch("mdv-empty-")}`,
    });

    expect(result.stdout).toContain("installing dependencies");
    expect(pipe(readFileSync(bun.log, "utf8"), Str.trim, Str.split("\n"))).toEqual([
      "install --frozen-lockfile",
      path.join(root, "scripts/build-editor-server.ts"),
    ]);
  });

  it("names both ways out when there is no download, no Bun, and no checkout", () => {
    const dir = scratch("mdv-bare-");
    const script = path.join(dir, "install.sh");
    writeFileSync(script, installScript);

    const result = run(script, barePath());

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("no checkout");
    expect(result.stderr).toContain("MDV_RELEASE_BASE_URL");
  });

  it("falls back to the build when neither curl nor wget exists", () => {
    const root = checkout({ dependencies: true });
    const bun = fakeBun();
    const dir = release({ checksum: "correct" });

    const result = run(path.join(root, "install.sh"), `${bun.path}:${barePath()}`, {
      MDV_RELEASE_BASE_URL: `file://${dir}`,
    });

    expect(result.stderr).toContain("building from source instead");
    expect(readFileSync(bun.log, "utf8")).toContain("scripts/build-editor-server.ts");
  });
});
