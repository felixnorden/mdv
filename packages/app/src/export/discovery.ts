// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { logDirectoryFrom } from "@mdv/core/log-directory";
import { Array as Arr, Config, Effect, FileSystem, Order, Path, pipe, Result } from "effect";

/** One place an engine has been seen. `hint` is the request's own `browser`. */
export type EngineKind = "hint" | "browser" | "cache" | "developer";

export type EngineCandidate = {
  readonly path: string;
  readonly kind: EngineKind;
};

export type EngineRefusal = { readonly message: string };

export type Discovery = Result.Result<readonly EngineCandidate[], string>;

export type DiscoveryInput = {
  /** `browser.name`, read as an absolute path to an engine executable. */
  readonly browser?: string | null;
  readonly platform?: string;
  readonly home?: string;
  readonly cacheDir?: string;
  /** A test seam; the real check is the FileSystem service. */
  readonly exists?: (path: string) => boolean;
  /** The developer cache, highest revision first; a test injects its rows. */
  readonly developerCandidates?: () => readonly string[];
};

const DARWIN_ROWS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
] as const;

const LINUX_ROWS = [
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/microsoft-edge",
  "/usr/bin/brave-browser",
] as const;

const WINDOWS_ROWS = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Chromium\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
] as const;

/** A configuration value, or the fallback when no provider answers. */
const envOr = (name: string, fallback: string): Effect.Effect<string> =>
  Config.String(name).pipe(Effect.orElseSucceed(() => fallback));

const cacheDirectory = Effect.fnUntraced(function* (
  input: DiscoveryInput,
): Effect.fn.Return<string> {
  if (input.cacheDir !== undefined) return input.cacheDir;
  const [xdgCacheHome, localAppData, home, tmp] = yield* Effect.all(
    [
      envOr("XDG_CACHE_HOME", ""),
      envOr("LOCALAPPDATA", ""),
      envOr("HOME", ""),
      envOr("TMPDIR", "/tmp"),
    ],
    // Four independent reads; order between them carries nothing.
    { concurrency: "unbounded" },
  );
  return logDirectoryFrom({
    platform: input.platform ?? process.platform,
    xdgCacheHome,
    localAppData,
    home: input.home ?? home,
    tmp,
  }).dir;
});

const newestFirst = Order.flip(
  Order.mapInput(Order.Number, (row: { readonly revision: number }) => row.revision),
);

/**
 * The developer cache is read-only and never written. Revisions sort highest
 * first, because the newest installed shell is the one the bench last used.
 */
const developerRows = Effect.fnUntraced(function* (
  input: DiscoveryInput,
  path: Path.Path,
  fileSystem: FileSystem.FileSystem,
): Effect.fn.Return<readonly string[]> {
  if (input.developerCandidates !== undefined) return input.developerCandidates();

  const platform = input.platform ?? process.platform;
  // A provider that cannot answer names no home directory; the read below
  // already treats an absent cache as no candidates.
  const home = input.home ?? (yield* envOr("HOME", ""));
  const base =
    platform === "darwin"
      ? path.join(home, "Library/Caches/ms-playwright")
      : platform === "win32"
        ? path.join(home, "AppData/Local/ms-playwright")
        : path.join(home, ".cache/ms-playwright");
  const inner =
    platform === "darwin"
      ? /^chrome-headless-shell-mac-(?:arm64|x64)$/u
      : platform === "win32"
        ? /^chrome-headless-shell-win64$/u
        : /^chrome-headless-shell-linux64$/u;
  const binary = platform === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell";

  const entries = yield* fileSystem.readDirectory(base).pipe(Effect.orElseSucceed(() => []));
  const revisions = Arr.sort(
    pipe(
      entries,
      Arr.map((entry) => /^chromium_headless_shell-(\d+)$/u.exec(entry)),
      Arr.filter((match): match is RegExpExecArray => match !== null),
      Arr.map((match) => ({ entry: match[0], revision: Number(match[1]) })),
    ),
    newestFirst,
  );

  const found: string[] = [];
  for (const { entry } of revisions) {
    const children = yield* fileSystem
      .readDirectory(path.join(base, entry))
      .pipe(Effect.orElseSucceed(() => []));
    for (const child of children) {
      if (inner.test(child)) found.push(path.join(base, entry, child, binary));
    }
  }
  return found;
});

const refusal = (rows: readonly EngineCandidate[]): string =>
  Arr.join(
    [
      "Markdown Viewer: no print engine was found. Tried:",
      ...Arr.map(rows, (row) => `  ${row.path} (missing)`),
      "install a browser (Chrome, Chromium, Edge, or Brave), or wait for the downloader.",
    ],
    "\n",
  );

/**
 * The catalogue, in probe order: the request's own browser first, then the
 * platform rows, the application cache slot, and the read-only developer cache.
 */
export const engineRows = Effect.fnUntraced(function* (
  input: DiscoveryInput = {},
): Effect.fn.Return<readonly EngineCandidate[], never, Path.Path | FileSystem.FileSystem> {
  const path = yield* Path.Path;
  const fileSystem = yield* FileSystem.FileSystem;

  const platform = input.platform ?? process.platform;
  const hint =
    input.browser === undefined || input.browser === null || input.browser === ""
      ? []
      : [{ path: input.browser, kind: "hint" as const }];
  const platformRows =
    platform === "darwin" ? DARWIN_ROWS : platform === "win32" ? WINDOWS_ROWS : LINUX_ROWS;
  const cacheRoot = yield* cacheDirectory(input);
  const cache = path.join(cacheRoot, "engines", "chrome-headless-shell");
  const developer = yield* developerRows(input, path, fileSystem);

  return [
    ...hint,
    ...Arr.map(platformRows, (entry) => ({ path: entry, kind: "browser" as const })),
    { path: cache, kind: "cache" as const },
    ...Arr.map(developer, (entry) => ({ path: entry, kind: "developer" as const })),
  ];
});

/** First existing row wins; the refusal names every path that was tried. */
export const discover = Effect.fnUntraced(function* (
  input: DiscoveryInput = {},
): Effect.fn.Return<Discovery, never, Path.Path | FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  const rows = yield* engineRows(input);
  const exists = input.exists;
  const isExisting =
    exists === undefined
      ? (target: string) => fileSystem.exists(target).pipe(Effect.orElseSucceed(() => false))
      : (target: string) => Effect.succeed(exists(target));

  const candidates: EngineCandidate[] = [];
  for (const row of rows) {
    if (yield* isExisting(row.path)) candidates.push(row);
  }

  if (candidates.length === 0) return Result.fail(refusal(rows));
  return Result.succeed(candidates);
});
