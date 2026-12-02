#!/usr/bin/env bun
/**
 * Builds the editor server into the plugin's gitignored bin directory:
 *
 *   packages/editor/bin/mdv-<os>-<arch>
 *   packages/editor/bin/client/
 *
 * The client is rebuilt with Vite when it is missing or older than any input it
 * reads. The server is a compiled Bun binary, so a plugin install needs no Bun
 * at runtime.
 */
import { chmodSync, cpSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Effect } from "effect";

import { clientBuildStale, newestMtime } from "../packages/app/src/client-assets.ts";
import { platformLayer } from "../packages/app/src/platform.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const binDir = path.join(root, "packages/editor/bin");
const clientSource = path.join(root, "packages/app/dist/client");
const clientIndex = path.join(clientSource, "index.html");
const entry = path.join(root, "packages/app/src/main.ts");

/** Every path the client build reads, so a stale bundle cannot be copied. */
const clientInputs = [
  path.join(root, "packages/app/src"),
  path.join(root, "packages/core/src"),
  path.join(root, "packages/app/vite.config.ts"),
  path.join(root, "packages/app/vite-plugin-prepaint.ts"),
  path.join(root, "packages/app/package.json"),
  path.join(root, "package.json"),
  path.join(root, "bun.lock"),
];

/** A Bun compile target, in Bun's spelling: `bun-<os>-<arch>`. */
type Target = {
  readonly name: string;
  readonly os: "darwin" | "linux" | "win32";
  readonly arch: "arm64" | "x64";
};

const nameFor = (target: { readonly os: string; readonly arch: string }): string =>
  `mdv-${target.os}-${target.arch}${target.os === "win32" ? ".exe" : ""}`;

/**
 * `MDV_TARGET=bun-linux-arm64` cross-compiles that runner's artifact, which is
 * how the release workflow builds all five from two machines. Absent, the build
 * matches the machine it runs on.
 */
const resolveTarget = (spelling: string | undefined): Target => {
  const current = { os: process.platform, arch: process.arch };
  const platform = current.os === "darwin" ? "darwin" : current.os === "win32" ? "win32" : "linux";
  const fallback: Target = {
    name: nameFor({ os: platform, arch: current.arch }),
    os: platform,
    arch: current.arch === "arm64" ? "arm64" : "x64",
  };
  if (spelling === undefined || spelling === "") return fallback;

  const parsed = /^bun-(darwin|linux|windows)-(arm64|x64)$/u.exec(spelling);
  if (parsed === null) {
    console.error(`MDV_TARGET must look like bun-linux-arm64; received ${spelling}`);
    process.exit(1);
  }
  const os = parsed[1] === "windows" ? "win32" : (parsed[1] as "darwin" | "linux");
  const arch = parsed[2] as "arm64" | "x64";
  return { name: nameFor({ os, arch }), os, arch };
};

const target = resolveTarget(process.env["MDV_TARGET"]);
const outfile = path.join(binDir, target.name);

const run = (cmd: readonly string[], label: string): void => {
  const result = Bun.spawnSync({
    cmd,
    cwd: root,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  if (result.exitCode !== 0) {
    throw new Error(`${label} exited ${result.exitCode}`);
  }
};

const sizeOf = (file: string): string => `${(statSync(file).size / 1024 / 1024).toFixed(1)} MB`;

if (!existsSync(path.join(root, "node_modules"))) {
  console.error("Run bun install first.");
  process.exit(1);
}

const indexMtime = existsSync(clientIndex) ? statSync(clientIndex).mtimeMs : null;
/** The export families are the second build; a copy without them cannot draw. */
const exportMissing = !existsSync(path.join(clientSource, "export"));
const mtimes = await Promise.all(
  clientInputs.map((input) =>
    Effect.runPromise(newestMtime(input).pipe(Effect.provide(platformLayer))),
  ),
);
const newestSource = mtimes.reduce((newest, value) => Math.max(newest, value), 0);

if (clientBuildStale({ indexMtime, newestSourceMtime: newestSource }) || exportMissing) {
  console.log(
    indexMtime === null
      ? "building client (missing)…"
      : exportMissing
        ? "building client (export bundles missing)…"
        : "building client (stale)…",
  );
  run(["bun", "run", "build"], "client build");
}

if (!existsSync(clientIndex)) {
  console.error(`client build is missing ${clientIndex}`);
  process.exit(1);
}

mkdirSync(binDir, { recursive: true });
console.log(`compiling ${target.name}…`);
const compile = ["bun", "build", "--compile", "--minify", "--external", "vite"];
if (process.env["MDV_TARGET"] !== undefined && process.env["MDV_TARGET"] !== "") {
  compile.push("--target", process.env["MDV_TARGET"]);
}
run([...compile, entry, "--outfile", outfile], "server compile");
chmodSync(outfile, 0o755);

const clientDest = path.join(binDir, "client");
rmSync(clientDest, { recursive: true, force: true });
cpSync(clientSource, clientDest, { recursive: true });

console.log(`server: ${path.relative(root, outfile)} (${sizeOf(outfile)})`);
console.log(`client: ${path.relative(root, clientDest)}`);

/** The release tarball: the binary at the root, `client/` beside it. */
const archiveDir = process.env["MDV_ARCHIVE_DIR"];
if (archiveDir !== undefined && archiveDir !== "") {
  const stage = path.join(archiveDir, "stage");
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  cpSync(outfile, path.join(stage, target.name));
  cpSync(clientDest, path.join(stage, "client"), { recursive: true });

  const tarball = path.join(archiveDir, `${target.name.replace(/\.exe$/u, "")}.tar.gz`);
  const tar = Bun.spawnSync({
    cmd: ["tar", "-czf", tarball, "-C", stage, "."],
    stdin: "ignore",
    stdout: "inherit",
    stderr: "inherit",
  });
  if (tar.exitCode !== 0) throw new Error(`tar exited ${tar.exitCode}`);
  rmSync(stage, { recursive: true, force: true });

  const digest = new Bun.CryptoHasher("sha256")
    .update(await Bun.file(tarball).arrayBuffer())
    .digest("hex");
  await Bun.write(`${tarball}.sha256`, `${digest}  ${path.basename(tarball)}\n`);

  console.log(`archive: ${path.relative(root, tarball)} (${sizeOf(tarball)})`);
  console.log(`checksum: ${digest}`);
}
