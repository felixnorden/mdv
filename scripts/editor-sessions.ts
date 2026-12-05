// @effect-diagnostics asyncFunction:off
/**
 * The real two-buffer session evidence: one headless editor per language, real
 * jobs, one server per row. Prints the mode it ran so a green run cannot claim
 * more.
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const repo = resolve(import.meta.dir, "..");

const run = (command: string, args: readonly string[]): number => {
  const result = spawnSync(command, args, { cwd: repo, stdio: "inherit" });
  return result.status ?? 1;
};

const installed = (command: string): boolean =>
  spawnSync(command, ["--version"], { stdio: "ignore" }).status === 0;

let ran = false;
let code = 0;

const selection = (() => {
  const index = process.argv.indexOf("--editor");
  if (index === -1) return "both";
  const value = process.argv[index + 1];
  if (value === "both" || value === "nvim" || value === "vim") return value;
  console.error(`--editor expects both, nvim or vim; received ${value ?? "(none)"}`);
  process.exit(2);
  return "both";
})();

if (selection !== "vim" && installed("nvim")) {
  ran = true;
  const status = run("nvim", [
    "--headless",
    "-u",
    "NONE",
    "-l",
    "packages/editor/tests/sessions-driver.lua",
  ]);
  if (status !== 0) {
    code = status;
  }
}

if (selection !== "nvim" && installed("vim")) {
  ran = true;
  const status = run("vim", [
    "-u",
    "NONE",
    "-N",
    "-es",
    "-S",
    "packages/editor/tests/sessions-driver.vim",
  ]);
  if (status !== 0) {
    code = status;
  }
}

if (!ran) {
  console.log(`SKIP editor:sessions: no ${selection} editor installed`);
}

process.exit(code);
