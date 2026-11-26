// @effect-diagnostics asyncFunction:off
/**
 * One export helper for the a11y suite: copy the fixture, write the file beside
 * it, and give the spec one `stop` to clean up. A light export runs the CLI; a
 * print-theme export runs the editor frame, because `theme.print` is a process
 * key and rides `export.options`, not the configuration frame.
 */
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = resolve(here, "../../..");

export type ExportedFile = {
  readonly file: string;
  readonly stop: () => void;
};

const cliExport = (source: string, destination: string): Promise<void> =>
  new Promise((resolveRun, rejectRun) => {
    const child = spawn(
      "bun",
      [resolve(repo, "packages/app/src/main.ts"), "export", source, destination],
      { cwd: repo, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("exit", (code) => {
      if (code === 0) resolveRun();
      else rejectRun(new Error(`export exited with ${code}: ${stderr}`));
    });
  });

const editorExport = (options: {
  readonly source: string;
  readonly text: string;
  readonly destination: string;
  readonly printTheme: "light" | "dark";
}): Promise<void> =>
  new Promise((resolveRun, rejectRun) => {
    const child = spawn("bun", [resolve(repo, "packages/app/src/main.ts"), "editor"], {
      cwd: repo,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let buffer = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      rejectRun(new Error(`export did not finish: ${buffer}${stderr}`));
    }, 120_000);

    const finish = (error: Error | null): void => {
      clearTimeout(timer);
      child.kill();
      if (error === null) resolveRun();
      else rejectRun(error);
    };

    child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("{")) continue;
        const message = JSON.parse(trimmed) as {
          readonly _tag?: string;
          readonly outcome?: string;
          readonly message?: string;
        };
        if (message._tag === "error") finish(new Error(message.message ?? "export failed"));
        if (message._tag === "exportResult") {
          if (message.outcome === "written") finish(null);
          else finish(new Error(`export ended ${message.outcome ?? "without a file"}`));
        }
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.stdin?.write(
      `${JSON.stringify({
        _tag: "document",
        editorProtocolVersion: 1,
        path: options.source,
        text: options.text,
      })}\n`,
    );
    child.stdin?.write(
      `${JSON.stringify({
        _tag: "export",
        editorProtocolVersion: 1,
        path: options.source,
        text: options.text,
        destination: options.destination,
        format: "html",
        options: [{ key: "theme.print", value: options.printTheme, source: "frame" }],
      })}\n`,
    );
  });

export const exportFixture = async (input: {
  readonly fixture: string;
  readonly printTheme?: "light" | "dark";
}): Promise<ExportedFile> => {
  const directory = mkdtempSync(join(tmpdir(), "mdv-export-spec-"));
  const source = join(directory, "document.md");
  copyFileSync(resolve(repo, input.fixture), source);
  const destination = join(directory, "document.html");

  if (input.printTheme === "dark") {
    await editorExport({
      source,
      text: readFileSync(source, "utf8"),
      destination,
      printTheme: "dark",
    });
  } else {
    await cliExport(source, destination);
  }

  return { file: destination, stop: () => rmSync(directory, { recursive: true, force: true }) };
};
