/**
 * Starts one preview server for a document and reports its loopback URL.
 *
 * Shared by the scripts that capture the real page for an image:
 * `record-readme-preview.ts` and `brand-assets.ts`.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createConnection } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { DEV_PORT } from "../packages/app/src/dev-config.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
export const repo = resolve(here, "..");

const URL_PATTERN = /http:\/\/127\.0\.0\.1:\d+\/?/u;

export interface PreviewServer {
  readonly url: string;
  readonly stop: () => Promise<void>;
}

/**
 * `dev` binds the one fixed dev port, so a capture cannot run beside a dev
 * server. Probe first: the failure then names the cause instead of quoting
 * another process's stderr.
 */
const portTaken = async (port: number): Promise<boolean> =>
  new Promise<boolean>((settle) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    const end = (taken: boolean): void => {
      socket.destroy();
      settle(taken);
    };
    socket.once("connect", () => end(true));
    socket.once("error", () => end(false));
    socket.setTimeout(750, () => end(false));
  });

/** Run `bun packages/app/src/main.ts dev <file>` and wait for its URL line. */
export const startPreview = async (file: string): Promise<PreviewServer> => {
  if (await portTaken(DEV_PORT)) {
    throw new Error(
      `port ${String(DEV_PORT)} is already serving: stop the running dev server before a capture`,
    );
  }

  const child: ChildProcess = spawn(
    "bun",
    [resolve(repo, "packages/app/src/main.ts"), "dev", file],
    {
      cwd: repo,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  const url = await new Promise<string>((resolveUrl, rejectUrl) => {
    let buffer = "";
    let errors = "";
    const timer = setTimeout(() => rejectUrl(new Error(`no URL from preview: ${buffer}`)), 30_000);
    child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const match = URL_PATTERN.exec(buffer);
      if (match?.[0] !== undefined) {
        clearTimeout(timer);
        resolveUrl(match[0].endsWith("/") ? match[0] : `${match[0]}/`);
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      errors += chunk.toString();
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      rejectUrl(new Error(`preview exited with ${String(code)}: ${buffer}${errors}`));
    });
  });

  return {
    url,
    stop: async () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill("SIGKILL");
      await new Promise<void>((done) => {
        child.once("exit", () => done());
        setTimeout(done, 2_000);
      });
    },
  };
};
