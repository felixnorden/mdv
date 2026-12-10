// @effect-diagnostics asyncFunction:off
/**
 * The shared preview harness: a temporary fixture copy and the app under test.
 * The bench, the a11y suite, and the scroll check all spawn the real app.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = resolve(here, "../../..");

/**
 * Every preview this harness spawned. A failed assertion still runs its
 * `finally`, but a killed worker does not: without this net an abandoned
 * server keeps the fixed dev port and the next spec reads `EADDRINUSE`.
 */
const spawnedServers = new Set<ChildProcess>();

const stopSpawned = (): void => {
  for (const child of spawnedServers) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }
  spawnedServers.clear();
};

process.on("exit", stopSpawned);
process.on("SIGINT", () => {
  stopSpawned();
  process.exit(130);
});
process.on("SIGTERM", () => {
  stopSpawned();
  process.exit(143);
});

export const copyFixture = (
  fixture: string,
): { readonly file: string; readonly stop: () => void } => {
  const dir = mkdtempSync(join(tmpdir(), "preview-bench-"));
  const file = join(dir, "document.md");
  copyFileSync(resolve(repo, fixture), file);
  return { file, stop: () => rmSync(dir, { recursive: true, force: true }) };
};

/**
 * Spawn the app on a port of its own and read the printed URL. `--port 0` asks
 * the OS for one, so specs that run in parallel never share an address.
 */
export const startPreview = async (
  file: string,
  options: { readonly env?: Record<string, string> } = {},
): Promise<{ url: string; stop: () => Promise<void> }> => {
  const child: ChildProcess = spawn(
    "bun",
    [resolve(here, "../src/main.ts"), "dev", file, "--port", "0"],
    {
      cwd: repo,
      stdio: ["ignore", "pipe", "pipe"],
      // A spec that must be deterministic pins the variables it cares about; an
      // empty value reads as missing, so a developer's token cannot leak in.
      env: { ...process.env, ...options.env },
    },
  );
  spawnedServers.add(child);
  child.once("exit", () => spawnedServers.delete(child));

  const url = await new Promise<string>((resolveUrl, rejectUrl) => {
    let buffer = "";
    let errors = "";
    const timer = setTimeout(() => rejectUrl(new Error(`no URL from preview: ${buffer}`)), 30_000);
    child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const match = /http:\/\/127\.0\.0\.1:\d+\/?/u.exec(buffer);
      if (match?.[0] !== undefined) {
        clearTimeout(timer);
        resolveUrl(match[0].endsWith("/") ? match[0] : `${match[0]}/`);
      }
    });
    // A start failure prints to stderr, not stdout: keep it for the message.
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
      child.kill();
      const exited = await new Promise<boolean>((resolveStop) => {
        child.once("exit", () => resolveStop(true));
        setTimeout(() => resolveStop(false), 2_000);
      });
      if (exited) return;
      // The fixed dev port must be free before the next preview starts.
      child.kill("SIGKILL");
      await new Promise((resolveStop) => {
        child.once("exit", () => resolveStop(undefined));
        setTimeout(() => resolveStop(undefined), 2_000);
      });
    },
  };
};

export type EditorFrame =
  | {
      readonly _tag: "document";
      readonly editorProtocolVersion: number;
      readonly path: string;
      readonly text: string;
    }
  | {
      readonly _tag: "configuration";
      readonly editorProtocolVersion: number;
      readonly values: readonly unknown[];
    }
  | {
      readonly _tag: "cursor";
      readonly editorProtocolVersion: number;
      readonly line: number;
      readonly fraction: number;
    };

export type EditorPage = {
  readonly url: string;
  readonly write: (message: EditorFrame) => void;
  /** Append-only: a spec may read it, never reset it. */
  readonly serverFrames: () => readonly ServerToEditorFrame[];
  /** Kill the server and spawn it again on the port the first address named. */
  readonly restart: () => Promise<string>;
  readonly stop: () => Promise<void>;
};

export type ServerToEditorFrame =
  | { readonly _tag: "ready"; readonly url: string; readonly sessionId: string }
  | { readonly _tag: "error"; readonly stage: string; readonly message: string }
  | {
      readonly _tag: "open";
      readonly path: string;
      readonly editorProtocolVersion: number;
    };

const SERVER_TAGS = new Set(["ready", "error", "open"]);

/** Server-to-editor frames only, in arrival order. Address and log lines are ignored. */
const readFrames = (chunk: Buffer, buffer: string, frames: ServerToEditorFrame[]): string => {
  const lines = `${buffer}${chunk.toString()}`.split("\n");
  const rest = lines.pop() ?? "";

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    let payload: unknown;
    try {
      payload = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (typeof payload !== "object" || payload === null) continue;
    const tag = (payload as { readonly _tag?: unknown })._tag;
    if (typeof tag !== "string" || !SERVER_TAGS.has(tag)) continue;
    frames.push(payload as ServerToEditorFrame);
  }

  return rest;
};

/** A promise that rejects after `ms`, and clears its timer when the work wins. */
const within = async <T>(work: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`nothing arrived within ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

/** Spawn the real editor entry and write the frames a page restore needs. */
export const startEditorPage = async (options: {
  readonly configuration?: readonly unknown[];
  readonly document?: { readonly path: string; readonly text: string };
}): Promise<EditorPage> => {
  const recorded: EditorFrame[] = [];
  const frames: ServerToEditorFrame[] = [];
  let frameBuffer = "";
  let stderr = "";
  let child: ChildProcess | null = null;

  /** One spawn and one URL parse; every recorded frame is replayed after spawn. */
  const launch = async (port?: number): Promise<string> => {
    const spawned = spawn(
      "bun",
      [
        resolve(here, "../src/main.ts"),
        "editor",
        ...(port === undefined ? [] : ["--port", String(port)]),
      ],
      { cwd: repo, stdio: ["pipe", "pipe", "pipe"] },
    );
    child = spawned;
    spawnedServers.add(spawned);
    spawned.once("exit", () => spawnedServers.delete(spawned));
    spawned.stdout?.on("data", (chunk: Buffer) => {
      frameBuffer = readFrames(chunk, frameBuffer, frames);
    });
    spawned.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    for (const frame of recorded) {
      spawned.stdin?.write(`${JSON.stringify(frame)}\n`);
    }

    return await new Promise<string>((resolveUrl, rejectUrl) => {
      let buffer = "";
      const timer = setTimeout(
        () => rejectUrl(new Error(`no URL from editor: ${buffer}${stderr}`)),
        60_000,
      );
      spawned.stdout?.on("data", (chunk: Buffer) => {
        buffer += chunk.toString();
        const match = /http:\/\/127\.0\.0\.1:\d+\/?/u.exec(buffer);
        if (match?.[0] !== undefined) {
          clearTimeout(timer);
          resolveUrl(match[0].endsWith("/") ? match[0] : `${match[0]}/`);
        }
      });
      spawned.on("exit", (code) => {
        clearTimeout(timer);
        rejectUrl(new Error(`editor exited with ${code}: ${buffer}${stderr}`));
      });
    });
  };

  const stop = async (): Promise<void> => {
    const target = child;
    if (target === null) return;
    if (target.exitCode !== null || target.signalCode !== null) return;
    target.stdin?.end();
    target.kill();
    await new Promise<void>((resolveStop) => {
      target.once("exit", () => resolveStop());
      setTimeout(resolveStop, 2_000);
    });
  };

  const write = (message: EditorFrame): void => {
    recorded.push(message);
    child?.stdin?.write(`${JSON.stringify(message)}\n`);
  };

  // Seeded before the first spawn: the server prints its address on the first document.
  if (options.configuration !== undefined) {
    recorded.push({
      _tag: "configuration",
      editorProtocolVersion: 1,
      values: options.configuration,
    });
  }
  recorded.push({
    _tag: "document",
    editorProtocolVersion: 1,
    path: options.document?.path ?? join(tmpdir(), "preview-session.md"),
    text: options.document?.text ?? "# Session\n\nBody text.\n",
  });

  const url = await launch();
  const port = Number(new URL(url).port);

  return {
    url,
    write,
    serverFrames: () => frames,
    restart: async () => {
      await stop();
      try {
        return await within(launch(port), 2_000);
      } catch {
        // Port reuse after a SIGKILL can lose the race; retry one respawn.
        await stop();
        return launch(port);
      }
    },
    stop,
  };
};
