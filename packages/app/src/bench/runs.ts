import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Mode, RunDirectory } from "./summary.ts";

/** One entry of `bench/arms/index.json`, as `measure:arms` writes it. */
export type RunIndexEntry = {
  readonly family: string;
  readonly mode: Mode;
  readonly dir: string;
};

export class RunSetError extends Error {}

/**
 * The runs one `measure:arms` invocation wrote.
 *
 * `verdict:arms` must judge exactly one run set. The raw directories are never
 * cleaned, so scanning them mixes a new run with an older one, and an older mode
 * with the one being recorded; the index names the set instead.
 */
export const readRunSet = (input: {
  readonly armsDir: string;
  readonly mode: Mode;
}): readonly RunDirectory[] => {
  const indexPath = resolve(input.armsDir, "index.json");
  if (!existsSync(indexPath)) {
    throw new RunSetError(`no ${indexPath}: run measure:arms first`);
  }
  const index = JSON.parse(readFileSync(indexPath, "utf8")) as readonly RunIndexEntry[];
  const wrong = index.find((entry) => entry.mode !== input.mode);
  if (wrong !== undefined) {
    throw new RunSetError(
      `index.json holds a ${wrong.mode} run for ${wrong.family}: measure ${input.mode} first`,
    );
  }
  return index.map((entry) => {
    const file = resolve(entry.dir, "run.json");
    if (!existsSync(file)) throw new RunSetError(`index.json names a missing run: ${file}`);
    return JSON.parse(readFileSync(file, "utf8")) as RunDirectory;
  });
};
