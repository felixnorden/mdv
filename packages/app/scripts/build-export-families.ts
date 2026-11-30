import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

import { EXPORT_FAMILIES, exportFamilyConfig } from "../vite.export.config.ts";

/**
 * The generated entries live under `dist`: `dist` is gitignored and the client
 * staleness scan skips it, so writing and removing them never makes the client
 * look stale. Relative imports keep them portable.
 */
const entries = fileURLToPath(new URL("../dist/export-entries/", import.meta.url));

rmSync(entries, { recursive: true, force: true });
mkdirSync(entries, { recursive: true });

for (const family of EXPORT_FAMILIES) {
  const entry = join(entries, `${family}.ts`);
  writeFileSync(
    entry,
    [
      'import { installFamily } from "../../src/client/export/family-entry.ts";',
      `import module from "pele/diagrams/${family}";`,
      `installFamily(${JSON.stringify(family)}, { default: module });`,
      "",
    ].join("\n"),
  );
  await build({ ...exportFamilyConfig(entry, family), configFile: false });
  console.log(`export family: ${family} (${dirname(entry)})`);
}

// The entries are a build input, not a source file; the scan tests must see
// only the hand-written drawing glue.
rmSync(entries, { recursive: true, force: true });
