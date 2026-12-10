import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

import { prepaint } from "./vite-plugin-prepaint.ts";

// Absolute paths keep a build started from the repo root correct.
const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/**
 * The ported arm is its own build, into the same output directory.
 *
 * One build with two inputs forced rollup to hoist the modules both pages use
 * into a shared chunk, and gzip's the worse for the split: the React page's
 * initial bytes rose 5.5 KB without a single React source change. The React arm
 * must stay byte-identical for the comparison, so each entry gets its own pass.
 * `emptyOutDir` stays false: the React pass ran first.
 */
export default defineConfig({
  plugins: [tailwindcss(), prepaint()],
  root: here("./src/client"),
  base: "/",
  build: {
    outDir: here("./dist/client"),
    emptyOutDir: false,
    rollupOptions: {
      input: { effect: here("./src/client/effect/index.html") },
      // The ported page's own build, so its optimisation is its own decision.
      // Its closure is pure modules: nothing registers itself on import, and the
      // entry's stylesheet imports are emitted by the CSS pipeline before this
      // runs, which is why both entries still share one CSS hash. A property
      // read in this closure is a field, never a getter with work in it; the
      // default keeps those reads only because an unread result might throw.
      // Saying so costs nothing and holds 5.6 KB gzip. React's build keeps the
      // defaults, so its bytes cannot move with this change. The price is the
      // usual one: an import added for its side effect alone would be dropped,
      // which is why the ported page's browser suites run on every gate.
      treeshake: { moduleSideEffects: false, propertyReadSideEffects: false },
    },
  },
});
