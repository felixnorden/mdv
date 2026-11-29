/**
 * The residual register: every place the runtime graph still reaches a Node
 * specifier, named with the family it belongs to. `graph-specifiers.test.ts`
 * reads this file as its input, and `docs/requirements.md` states the same list.
 *
 * A row here is a permission, not a preference. Removing a row that is still
 * needed fails `bun run check`; adding a row without a family fails review.
 */
export type PlatformResidual = {
  /** Repository-relative, POSIX separators. */
  readonly module: string;
  readonly specifier: string;
  readonly family: string;
};

/** Every `node:` specifier the graph may still carry, with the family it belongs to. */
export const PLATFORM_RESIDUALS: readonly PlatformResidual[] = [
  {
    module: "packages/app/src/main.ts",
    specifier: "node:os",
    family: "OS home and temporary directory names",
  },
];

/**
 * Builtin names a module may not import bare: a bare `fs` import makes the
 * same claim as the `node:`-prefixed one.
 */
export const NODE_BUILTINS: readonly string[] = [
  "assert",
  "buffer",
  "child_process",
  "crypto",
  "fs",
  "http",
  "https",
  "net",
  "os",
  "path",
  "process",
  "readline",
  "stream",
  "tty",
  "url",
  "util",
  "v8",
  "worker_threads",
  "zlib",
];

/**
 * The families that are not specifiers, so no walk can check them. They are
 * listed here because the requirements row claims them as residual too.
 */
export type ProseResidual = {
  readonly family: string;
  readonly modules: readonly string[];
  readonly why: string;
};

export const PROSE_RESIDUALS: readonly ProseResidual[] = [
  {
    family: "Process spawn",
    modules: ["packages/app/src/browser.ts", "packages/app/src/export/capture.ts"],
    why: "Opening a browser and capturing a page are a child process by definition.",
  },
  {
    family: "Editor-wire stdio",
    modules: ["packages/app/src/editor-stdio.ts"],
    why: "The editor protocol rides standard input and output, which the runtime owns.",
  },
  {
    family: "Executable path",
    modules: ["packages/app/src/client-assets.ts"],
    why: "A compiled server locates its own binary to find the client beside it.",
  },
  {
    family: "Environment and platform reads",
    modules: ["packages/app/src/export/discovery.ts", "packages/app/src/main.ts"],
    why: "The cache directory and the platform name are read once, at the edge.",
  },
];
