import { fileURLToPath } from "node:url";
import type { UserConfig } from "vite";

/** The families a build writes; the loader's keys must equal this list. */
export const EXPORT_FAMILIES = [
  "flowchart",
  "sequence",
  "class",
  "state",
  "er",
  "gantt",
  "journey",
  "pie",
  "mindmap",
  "timeline",
  "gitGraph",
] as const;

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/**
 * One self-contained IIFE per family. Each entry imports only the drawing glue
 * and the one renderer module, so a document pays for the families it names.
 * Entries are generated into `dist/export-entries` (gitignored) before each
 * build; there is no shared chunk to fetch.
 */
export const exportFamilyConfig = (entry: string, family: string): UserConfig => ({
  root: here("./src/client"),
  // The families are scripts, not pages: copying `public/` here would duplicate
  // the theme sheets under `export/` eleven times.
  publicDir: false,
  build: {
    outDir: here("./dist/client/export"),
    emptyOutDir: false,
    minify: true,
    lib: {
      entry,
      formats: ["iife"],
      name: "mdvExportFamily",
      fileName: () => `${family}.js`,
    },
    // One iife entry means the bundler already turns splitting off, so a
    // dynamic import is inlined. Do not also set `inlineDynamicImports`: it is
    // ignored, and the ignored-option warning repeats once per family.
  },
});
