// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { Array as Arr, Config, Effect, Option, pipe, Stream, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "./test-platform.ts";

// The repository root is the plugin root, so that is where the hook lives.
const repoRoot = `${import.meta.dirname}/../../..`;
const installScript = `${repoRoot}/install.sh`;

const SHELL = "/bin/sh";

/** An ambient value of this process, as the child process inherits it. */
const ambient = (name: string): Effect.Effect<string> =>
  Config.String(name).pipe(Config.withDefault(""), Effect.orDie);

/** The PATH this process was started with, which a checkout inherits. */
const realPath: Effect.Effect<string> = ambient("PATH");

/** A directory for one test, removed when that test's scope closes. */
const scratch = Effect.fnUntraced(function* (
  prefix: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem | Scope.Scope> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.makeTempDirectoryScoped({ prefix }).pipe(Effect.orDie);
});

/** Everything one run said: the assertions read the script's own words. */
type Transcript = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};

/** The bytes a child process wrote, read as the text they spell. */
const textOf = (chunks: ReadonlyArray<Uint8Array>): string => {
  const decoder = new TextDecoder();
  return (
    Arr.join(
      Arr.map(chunks, (chunk) => decoder.decode(chunk, { stream: true })),
      "",
    ) + decoder.decode()
  );
};

/** Run a command to completion and keep the transcript a test asserts on. */
const transcribe = Effect.fnUntraced(function* (
  command: ChildProcess.Command,
): Effect.fn.Return<Transcript, never, ChildProcessSpawner.ChildProcessSpawner> {
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const handle = yield* spawner.spawn(command).pipe(Effect.orDie);
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [Stream.runCollect(handle.stdout), Stream.runCollect(handle.stderr), handle.exitCode],
        { concurrency: 3 },
      ).pipe(Effect.orDie);
      return { exitCode, stdout: textOf(stdout), stderr: textOf(stderr) };
    }),
  );
});

/** Whether a path this test assembled is there. */
const existsAt = Effect.fnUntraced(function* (
  location: string,
): Effect.fn.Return<boolean, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.exists(location).pipe(Effect.orDie);
});

/** A file the test expects to be there. */
const readText = Effect.fnUntraced(function* (
  location: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(location).pipe(Effect.orDie);
});

/** The bytes of a file, for a header the test reads in binary. */
const readBytes = Effect.fnUntraced(function* (
  location: string,
): Effect.fn.Return<Uint8Array, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFile(location).pipe(Effect.orDie);
});

/** The inode the host reports for a path: a replaced file gets a new one. */
const inodeOf = Effect.fnUntraced(function* (
  location: string,
): Effect.fn.Return<bigint, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  const info = yield* fileSystem.stat(location).pipe(Effect.orDie);
  return Option.getOrThrow(info.ino);
});

/** The hook under test, as a checkout copies it. */
const installScriptText = Effect.fnUntraced(function* (): Effect.fn.Return<
  string,
  never,
  FileSystem.FileSystem
> {
  return yield* readText(installScript);
});

const which = Effect.fnUntraced(function* (
  tool: string,
): Effect.fn.Return<string | null, never, ChildProcessSpawner.ChildProcessSpawner> {
  const found = Str.trim(
    (yield* transcribe(ChildProcess.make(SHELL, ["-c", `command -v ${tool}`]))).stdout,
  );
  return found === "" ? null : found;
});

/**
 * A PATH with the shell tools the script calls, but no curl, wget, Bun, or
 * checksum tool, so the download cannot happen and the build cannot either.
 */
const barePath = Effect.fnUntraced(function* (): Effect.fn.Return<
  string,
  never,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* scratch("mdv-path-");
  yield* Effect.forEach(
    ["awk", "chmod", "cp", "dirname", "mkdir", "mktemp", "rm", "sed", "tar", "uname"],
    (tool) =>
      Effect.gen(function* () {
        const found = yield* which(tool);
        if (found === null) return;
        yield* fileSystem.symlink(found, path.join(dir, tool)).pipe(Effect.orDie);
      }),
    { concurrency: 1 },
  );
  return dir;
});

/** A fake `bun` that records its arguments; prepended to the real PATH. */
const fakeBun = Effect.fnUntraced(function* (): Effect.fn.Return<
  { readonly path: string; readonly log: string },
  never,
  FileSystem.FileSystem | Path.Path | Scope.Scope
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* scratch("mdv-bun-");
  const log = path.join(dir, "calls");
  const bin = path.join(dir, "bin");
  yield* fileSystem.makeDirectory(bin).pipe(Effect.orDie);
  const script = path.join(bin, "bun");
  yield* fileSystem
    .writeFileString(script, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\n`)
    .pipe(Effect.orDie);
  yield* fileSystem.chmod(script, 0o755).pipe(Effect.orDie);
  return { path: bin, log };
});

/** A checkout shaped like the repository, with or without node_modules. */
const checkout = Effect.fnUntraced(function* (options: {
  readonly dependencies: boolean;
}): Effect.fn.Return<string, never, FileSystem.FileSystem | Path.Path | Scope.Scope> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* scratch("mdv-root-");
  const hook = yield* installScriptText();
  yield* fileSystem
    .makeDirectory(path.join(root, "packages/app/src"), { recursive: true })
    .pipe(Effect.orDie);
  yield* fileSystem
    .writeFileString(path.join(root, "packages/app/src/main.ts"), "")
    .pipe(Effect.orDie);
  yield* fileSystem.writeFileString(path.join(root, "install.sh"), hook).pipe(Effect.orDie);
  if (options.dependencies) {
    yield* fileSystem.makeDirectory(path.join(root, "node_modules")).pipe(Effect.orDie);
  }
  return root;
});

/** The artifact name the script resolves on this host. */
const hostName = Effect.fnUntraced(function* (): Effect.fn.Return<
  string,
  never,
  ChildProcessSpawner.ChildProcessSpawner
> {
  const uname = (
    flag: string,
  ): Effect.Effect<string, never, ChildProcessSpawner.ChildProcessSpawner> =>
    transcribe(ChildProcess.make("uname", [flag])).pipe(
      Effect.map((transcript) => Str.trim(transcript.stdout)),
    );
  const os = (yield* uname("-s")) === "Darwin" ? "darwin" : "linux";
  const machine = yield* uname("-m");
  const arch = machine === "arm64" || machine === "aarch64" ? "arm64" : "x64";
  return `mdv-${os}-${arch}`;
});

/** A release directory holding this host's tarball and checksum, like a tag. */
const release = Effect.fnUntraced(function* (options: {
  readonly checksum: "correct" | "wrong";
  readonly binary?: string;
}): Effect.fn.Return<
  string,
  never,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* scratch("mdv-release-");
  const payload = yield* scratch("mdv-payload-");
  const name = yield* hostName();
  yield* fileSystem.makeDirectory(path.join(payload, "client")).pipe(Effect.orDie);
  yield* fileSystem
    .writeFileString(path.join(payload, "client/index.html"), "<!doctype html>")
    .pipe(Effect.orDie);
  yield* fileSystem
    .writeFileString(path.join(payload, name), options.binary ?? "binary")
    .pipe(Effect.orDie);

  const asset = path.join(dir, `${name}.tar.gz`);
  const tar = yield* transcribe(ChildProcess.make("tar", ["-czf", asset, "-C", payload, "."]));
  if (tar.exitCode !== 0) return yield* Effect.die(new Error(`tar failed: ${tar.stderr}`));

  const shasum = (yield* which("sha256sum")) === null ? "shasum -a 256" : "sha256sum";
  const sum = Str.trim(
    (yield* transcribe(ChildProcess.make(SHELL, ["-c", `${shasum} '${asset}' | awk '{print $1}'`])))
      .stdout,
  );
  const digest = options.checksum === "correct" ? sum : Str.repeat("0", 64);
  yield* fileSystem
    .writeFileString(`${asset}.sha256`, `${digest}  ${name}.tar.gz\n`)
    .pipe(Effect.orDie);
  return dir;
});

/** Run the hook with only the variables the script is told about. */
const run = Effect.fnUntraced(function* (
  script: string,
  pathValue: string,
  env: Record<string, string> = {},
): Effect.fn.Return<
  Transcript,
  never,
  FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
> {
  const cache = yield* scratch("mdv-cache-");
  const home = yield* ambient("HOME");
  return yield* transcribe(
    ChildProcess.make(SHELL, [script], {
      env: {
        HOME: home,
        PATH: pathValue,
        MDV_CACHE_DIR: cache,
        ...env,
      },
    }),
  );
});

describe("install.sh", () => {
  it.effect("installs the release tarball when the download succeeds", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const dir = yield* release({ checksum: "correct" });
      const target = yield* scratch("mdv-install-");
      const root = yield* checkout({ dependencies: false });
      const name = yield* hostName();
      const hook = path.join(root, "install.sh");

      const result = yield* run(hook, pathValue, {
        MDV_RELEASE_BASE_URL: `file://${dir}`,
        MDV_INSTALL_DIR: target,
      });

      const installed = yield* readText(path.join(target, name));
      const client = yield* readText(path.join(target, "client/index.html"));
      expect(result.stdout).toContain(`downloading ${name}.tar.gz`);
      expect(result.stdout).toContain(`server: ${path.join(target, name)}`);
      expect(installed).toBe("binary");
      expect(client).toBe("<!doctype html>");
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("does not download again when the installed digest matches", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const dir = yield* release({ checksum: "correct" });
      const target = yield* scratch("mdv-install-");
      const root = yield* checkout({ dependencies: false });
      const name = yield* hostName();
      const hook = path.join(root, "install.sh");
      const env = {
        MDV_RELEASE_BASE_URL: `file://${dir}`,
        MDV_INSTALL_DIR: target,
      };

      const first = yield* run(hook, pathValue, env);
      expect(first.exitCode).toBe(0);
      const second = yield* run(hook, pathValue, env);
      const installed = yield* readText(path.join(target, name));

      expect(second.exitCode).toBe(0);
      expect(second.stdout).not.toContain("downloading");
      expect(second.stderr).toContain("already current");
      expect(installed).toBe("binary");
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("reuses a cached tarball for a fresh install directory", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const dir = yield* release({ checksum: "correct" });
      const cache = yield* scratch("mdv-cache-");
      const root = yield* checkout({ dependencies: false });
      const name = yield* hostName();
      const hook = path.join(root, "install.sh");
      const digest = yield* readText(path.join(dir, `${name}.tar.gz.sha256`));
      const sum = pipe(digest, Str.trim, Str.split(/\s+/))[0] ?? "";

      const spare = yield* scratch("mdv-install-");
      const first = yield* run(hook, pathValue, {
        MDV_RELEASE_BASE_URL: `file://${dir}`,
        MDV_INSTALL_DIR: spare,
        MDV_CACHE_DIR: cache,
      });
      const cached = yield* existsAt(path.join(cache, sum, `${name}.tar.gz`));
      expect(first.exitCode).toBe(0);
      expect(cached).toBe(true);

      const target = yield* scratch("mdv-install-");
      const second = yield* run(hook, pathValue, {
        MDV_RELEASE_BASE_URL: `file://${dir}`,
        MDV_INSTALL_DIR: target,
        MDV_CACHE_DIR: cache,
      });
      const installed = yield* readText(path.join(target, name));

      expect(second.exitCode).toBe(0);
      expect(second.stdout).not.toContain("downloading");
      expect(second.stderr).toContain("used the cached");
      expect(installed).toBe("binary");
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("downloads when the release digest changes", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const first = yield* release({ checksum: "correct" });
      const second = yield* release({ checksum: "correct", binary: "newer" });
      const target = yield* scratch("mdv-install-");
      const cache = yield* scratch("mdv-cache-");
      const root = yield* checkout({ dependencies: false });
      const name = yield* hostName();
      const hook = path.join(root, "install.sh");
      const env = { MDV_INSTALL_DIR: target, MDV_CACHE_DIR: cache };

      const older = yield* run(hook, pathValue, {
        ...env,
        MDV_RELEASE_BASE_URL: `file://${first}`,
      });
      expect(older.exitCode).toBe(0);
      const result = yield* run(hook, pathValue, {
        ...env,
        MDV_RELEASE_BASE_URL: `file://${second}`,
      });
      const installed = yield* readText(path.join(target, name));

      expect(result.stdout).toContain(`downloading ${name}.tar.gz`);
      expect(installed).toBe("newer");
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("replaces the server with a new inode", () =>
    Effect.gen(function* () {
      if (process.platform === "win32") return;
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const first = yield* release({ checksum: "correct" });
      const second = yield* release({ checksum: "correct", binary: "newer" });
      const target = yield* scratch("mdv-install-");
      const root = yield* checkout({ dependencies: false });
      const name = yield* hostName();
      const hook = path.join(root, "install.sh");
      const env = { MDV_INSTALL_DIR: target };

      const older = yield* run(hook, pathValue, {
        ...env,
        MDV_RELEASE_BASE_URL: `file://${first}`,
      });
      expect(older.exitCode).toBe(0);
      const before = yield* inodeOf(path.join(target, name));
      const newer = yield* run(hook, pathValue, {
        ...env,
        MDV_RELEASE_BASE_URL: `file://${second}`,
      });
      expect(newer.exitCode).toBe(0);
      const after = yield* inodeOf(path.join(target, name));

      expect(after).not.toBe(before);
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("replaces a corrupt cache entry", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const dir = yield* release({ checksum: "correct" });
      const cache = yield* scratch("mdv-cache-");
      const root = yield* checkout({ dependencies: false });
      const name = yield* hostName();
      const hook = path.join(root, "install.sh");
      const digest = yield* readText(path.join(dir, `${name}.tar.gz.sha256`));
      const sum = pipe(digest, Str.trim, Str.split(/\s+/))[0] ?? "";
      const entry = path.join(cache, sum, `${name}.tar.gz`);
      yield* fileSystem.makeDirectory(path.dirname(entry), { recursive: true }).pipe(Effect.orDie);
      yield* fileSystem.writeFileString(entry, "corrupt").pipe(Effect.orDie);

      const target = yield* scratch("mdv-install-");
      const result = yield* run(hook, pathValue, {
        MDV_RELEASE_BASE_URL: `file://${dir}`,
        MDV_INSTALL_DIR: target,
        MDV_CACHE_DIR: cache,
      });
      expect(result.stdout).toContain("downloading");
      const installed = yield* readText(path.join(target, name));
      expect(installed).toBe("binary");
      const header = (yield* readBytes(entry)).subarray(0, 2);
      expect(header).toEqual(Buffer.from([0x1f, 0x8b]));
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps the installed server when the release cannot be checked", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const dir = yield* release({ checksum: "correct" });
      const target = yield* scratch("mdv-install-");
      const root = yield* checkout({ dependencies: true });
      const bun = yield* fakeBun();
      const name = yield* hostName();
      const hook = path.join(root, "install.sh");
      const empty = yield* scratch("mdv-empty-");

      const first = yield* run(hook, pathValue, {
        MDV_RELEASE_BASE_URL: `file://${dir}`,
        MDV_INSTALL_DIR: target,
      });
      expect(first.exitCode).toBe(0);
      const second = yield* run(hook, `${bun.path}:${pathValue}`, {
        MDV_RELEASE_BASE_URL: `file://${empty}`,
        MDV_INSTALL_DIR: target,
      });
      const built = yield* existsAt(bun.log);
      const installed = yield* readText(path.join(target, name));

      expect(second.exitCode).toBe(0);
      expect(second.stderr).toContain("keeping the installed server");
      expect(built).toBe(false);
      expect(installed).toBe("binary");
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("refuses a download whose checksum does not match", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const dir = yield* release({ checksum: "wrong" });
      const target = yield* scratch("mdv-install-");
      const root = yield* checkout({ dependencies: true });
      const bun = yield* fakeBun();
      const name = yield* hostName();
      const hook = path.join(root, "install.sh");

      const result = yield* run(hook, `${bun.path}:${pathValue}`, {
        MDV_RELEASE_BASE_URL: `file://${dir}`,
        MDV_INSTALL_DIR: target,
      });
      expect(result.stderr).toContain("checksum mismatch");
      // The bad bytes never land; the build runs instead.
      expect(result.stderr).toContain("building from source instead");
      const calls = yield* readText(bun.log);
      expect(calls).toContain("scripts/build-editor-server.ts");
      const refused = yield* fileSystem.readFileString(path.join(target, name)).pipe(Effect.flip);
      expect(refused._tag).toBe("PlatformError");
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("builds from the checkout when no download is possible", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const root = yield* checkout({ dependencies: true });
      const bun = yield* fakeBun();
      const hook = path.join(root, "install.sh");
      const empty = yield* scratch("mdv-empty-");

      const result = yield* run(hook, `${bun.path}:${pathValue}`, {
        MDV_RELEASE_BASE_URL: `file://${empty}`,
      });
      const calls = yield* readText(bun.log);

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toContain("building from source instead");
      expect(Str.trim(calls)).toBe(path.join(root, "scripts/build-editor-server.ts"));
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("builds straight away when a developer asks for it", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const root = yield* checkout({ dependencies: true });
      const bun = yield* fakeBun();
      const dir = yield* release({ checksum: "correct" });
      const hook = path.join(root, "install.sh");

      const result = yield* run(hook, `${bun.path}:${pathValue}`, {
        MDV_RELEASE_BASE_URL: `file://${dir}`,
        MDV_BUILD_FROM_SOURCE: "1",
      });
      const calls = yield* readText(bun.log);

      expect(result.stdout).not.toContain("downloading");
      expect(Str.trim(calls)).toBe(path.join(root, "scripts/build-editor-server.ts"));
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("installs the dependencies first on a fresh clone", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const pathValue = yield* realPath;
      const root = yield* checkout({ dependencies: false });
      const bun = yield* fakeBun();
      const hook = path.join(root, "install.sh");
      const empty = yield* scratch("mdv-empty-");

      const result = yield* run(hook, `${bun.path}:${pathValue}`, {
        MDV_RELEASE_BASE_URL: `file://${empty}`,
      });
      const calls = yield* readText(bun.log);

      expect(result.stdout).toContain("installing dependencies");
      expect(pipe(calls, Str.trim, Str.split("\n"))).toEqual([
        "install --frozen-lockfile",
        path.join(root, "scripts/build-editor-server.ts"),
      ]);
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("names both ways out when there is no download, no Bun, and no checkout", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* scratch("mdv-bare-");
      const script = path.join(dir, "install.sh");
      const hook = yield* installScriptText();
      yield* fileSystem.writeFileString(script, hook).pipe(Effect.orDie);

      const bare = yield* barePath();
      const result = yield* run(script, bare);

      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain("no checkout");
      expect(result.stderr).toContain("MDV_RELEASE_BASE_URL");
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );

  it.effect("falls back to the build when neither curl nor wget exists", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const root = yield* checkout({ dependencies: true });
      const bun = yield* fakeBun();
      const dir = yield* release({ checksum: "correct" });
      const hook = path.join(root, "install.sh");
      const bare = yield* barePath();

      const result = yield* run(hook, `${bun.path}:${bare}`, {
        MDV_RELEASE_BASE_URL: `file://${dir}`,
      });
      const calls = yield* readText(bun.log);

      expect(result.stderr).toContain("building from source instead");
      expect(calls).toContain("scripts/build-editor-server.ts");
    }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer)),
  );
});
