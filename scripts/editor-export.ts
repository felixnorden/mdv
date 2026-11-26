#!/usr/bin/env bun
/**
 * One command, both adapters, the same destination rule. Runs each adapter's
 * export driver headless against the shared case table. `SKIP` names the
 * missing binary; a missing driver with its binary present is a failure.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { root } from "./editor-process.ts";

interface Runner {
  readonly label: string;
  readonly binary: string;
  readonly driver: string;
  readonly command: readonly string[];
}

const run = (runner: Runner): boolean => {
  const result = Bun.spawnSync({
    cmd: [...runner.command],
    cwd: root,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const output = `${result.stdout.toString()}${result.stderr.toString()}`.trimEnd();
  if (output !== "") console.log(output);
  if (result.exitCode !== 0) {
    console.log(`FAIL ${runner.label}: exit ${result.exitCode}`);
    return false;
  }
  return true;
};

const runners: readonly Runner[] = [
  {
    label: "nvim",
    binary: "nvim",
    driver: path.join(root, "packages/editor/tests/export-driver.lua"),
    command: [
      "nvim",
      "--headless",
      "-u",
      "NONE",
      "-l",
      path.join(root, "packages/editor/tests/export-driver.lua"),
    ],
  },
  {
    label: "vim",
    binary: "vim",
    driver: path.join(root, "packages/editor/tests/export-driver.vim"),
    command: [
      "vim",
      "-u",
      "NONE",
      "-N",
      "-es",
      "-S",
      path.join(root, "packages/editor/tests/export-driver.vim"),
    ],
  },
];

let failed = false;
let ran = 0;

for (const runner of runners) {
  if (Bun.which(runner.binary) === null) {
    console.log(`SKIP ${runner.label}: no ${runner.binary} binary on PATH`);
    continue;
  }
  if (!existsSync(runner.driver)) {
    console.log(`FAIL ${runner.label}: missing driver ${path.relative(root, runner.driver)}`);
    failed = true;
    continue;
  }
  ran += 1;
  failed = !run(runner) || failed;
}

if (ran === 0) {
  console.log("SKIP editor:export: no editor binary on PATH");
  process.exit(0);
}

if (failed) {
  console.error("FAIL editor:export");
  process.exit(1);
}

console.log("OK editor:export");
