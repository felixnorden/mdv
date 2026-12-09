#!/usr/bin/env bun
/**
 * The deletion gate's measurement: today's `e2e-a11y` suite, run against the
 * ported page, at the address the ported page will really have.
 *
 * The suite was written against React's markup, so the only honest measure of
 * "does the port satisfy it" is the suite itself. Two things have to be arranged
 * for that to mean anything:
 *
 * 1. The ported build must be served at `/`, not `/effect/index.html`, because
 *    the rows compare the page's own address (a copied heading link) and read
 *    the stored state the page writes at its own origin.
 * 2. The ported page's dev gate must still see exactly `arm=effect`, and the
 *    address must be clean again before any row reads it. So the flag is set by
 *    an inline script *before* the module script, and cleared on
 *    `DOMContentLoaded` — which fires after the deferred module has run. The
 *    flag joins a query the row asked for (`?specimen`) rather than replacing
 *    it, so the specimen row opens the specimen page.
 *
 * `dist/client/index.html` is swapped for that patched copy and restored
 * afterwards, in a `finally`. `dist/` is gitignored: if this is interrupted, run
 * `bun run build:client` to put the React page back.
 *
 * Outside `bun run check`, like both browser suites: it builds and runs Chromium.
 * Usage: `bun run check:a11y:port`, and anything after `--` goes to Playwright:
 * `bun run check:a11y:port -- --grep issues`.
 */
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const appDir = path.join(repoRoot, "packages/app");
const dist = path.join(appDir, "dist/client");
const served = path.join(dist, "index.html");
const ported = path.join(dist, "effect/index.html");
const saved = path.join(dist, "index.react.html");

/** The two inserted scripts: the gate's flag, then the clean address. The flag
 * joins whatever query the row asked for, so a spec that navigates with
 * `?specimen` still reaches the page it named. */
const GATE_FLAG =
  '<script>history.replaceState(null, "", location.pathname + location.search + (location.search === "" ? "?" : "&") + "arm=effect")</script>';
const CLEAN_ADDRESS =
  '<script>document.addEventListener("DOMContentLoaded", () => history.replaceState(null, "", location.pathname))</script>';

const run = (command: string[], cwd: string): number => {
  const result = Bun.spawnSync(command, { cwd, stdio: ["inherit", "inherit", "inherit"] });
  return result.exitCode ?? 1;
};

/** The ported page, with the gate satisfied and the address left clean. */
const patched = (source: string): string => {
  const withFlag = source.replace(
    '<script type="module"',
    `    ${GATE_FLAG}\n    <script type="module"`,
  );
  if (withFlag === source) throw new Error("the ported page has no module script to gate");
  return withFlag.replace("</body>", `    ${CLEAN_ADDRESS}\n  </body>`);
};

const main = (): number => {
  const build = run(["bun", "run", "build:client"], appDir);
  if (build !== 0) return build;
  if (!existsSync(ported)) {
    console.error(`check:a11y:port: no ported page at ${ported}`);
    return 1;
  }

  copyFileSync(served, saved);
  writeFileSync(served, patched(readFileSync(ported, "utf8")));
  try {
    return run(
      ["bunx", "playwright", "test", "-c", "playwright.a11y.config.ts", ...process.argv.slice(2)],
      appDir,
    );
  } finally {
    copyFileSync(saved, served);
    rmSync(saved, { force: true });
  }
};

process.exit(main());
