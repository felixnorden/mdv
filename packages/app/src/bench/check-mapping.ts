// `check:mapping`: the committed register parses, every row resolves, and the
// unlisted default is no-port. Node only: the map's honesty needs no browser.
import { resolve } from "node:path";

import { loadRegister, resolveEveryRow } from "./mapping.ts";

const repo = resolve(import.meta.dirname, "../../../..");
const register = loadRegister(repo);
const lines = resolveEveryRow(register);

process.stdout.write(
  `mapping register: ${register.rows.length} rows, ${lines.length} resolutions\n`,
);
for (const line of lines) process.stdout.write(`  ${line}\n`);
process.stdout.write("OK mapping register\n");
