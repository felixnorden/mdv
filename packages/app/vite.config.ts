import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

import { DEV_PORT } from "./src/dev-config.ts";
import { prepaint } from "./vite-plugin-prepaint.ts";

// Absolute paths keep a build started from the repo root correct.
const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [tailwindcss(), prepaint()],
  root: here("./src/client"),
  base: "/",
  build: {
    outDir: here("./dist/client"),
    emptyOutDir: true,
    // The page's closure is pure: nothing registers itself on import, and the
    // entry's stylesheet imports are emitted by the CSS pipeline before this
    // runs. A property read in this closure is a field, never a getter with work
    // in it; the default keeps those reads only because an unread result might
    // throw. Saying so holds 5.6 KB gzip. The price is the usual one: an import
    // added for its side effect alone would be dropped, which is why the
    // browser suites run on every gate.
    rollupOptions: {
      treeshake: { moduleSideEffects: false, propertyReadSideEffects: false },
    },
  },
  server: {
    // Dev-only: the page's RPC route targets the fixed dev port; the proxy never
    // reaches the build output.
    proxy: {
      "/rpc": { target: `http://127.0.0.1:${DEV_PORT}`, ws: true },
      "/local": { target: `http://127.0.0.1:${DEV_PORT}` },
      "/image-root": { target: `http://127.0.0.1:${DEV_PORT}` },
    },
  },
});
