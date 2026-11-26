// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { logDirectoryFrom } from "@mdv/core/log-directory";
import { Effect, FileSystem, Path } from "effect";

/** One place an engine has been seen. `hint` is the request's own `browser`. */
export type EngineKind = "hint" | "browser" | "cache" | "developer";

export type EngineCandidate = {
  readonly path: string;
  readonly kind: EngineKind;
};

export type EngineRefusal = { readonly message: string };

export type Discovery =
  | { readonly ok: true; readonly candidates: readonly EngineCandidate[] }
  | { readonly ok: false; readonly message: string };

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

const cacheDirectory = (input: DiscoveryInput): string => {
  if (input.cacheDir !== undefined) return input.cacheDir;
  return logDirectoryFrom({
    platform: input.platform ?? process.platform,
    xdgCacheHome: process.env.XDG_CACHE_HOME ?? "",
    localAppData: process.env.LOCALAPPDATA ?? "",
    home: input.home ?? process.env.HOME ?? "",
    tmp: process.env.TMPDIR ?? "/tmp",
  }).dir;
};

/**
 * The developer cache is read-only and never written. Revisions sort highest
 * first, because the newest installed shell is the one the bench last used.
 */
const developerRows = (
  input: DiscoveryInput,
  path: Path.Path,
  fileSystem: FileSystem.FileSystem,
): Effect.Effect<readonly string[]> =>
  Effect.gen(function* () {
    if (input.developerCandidates !== undefined) return input.developerCandidates();

    const platform = input.platform ?? process.platform;
    const home = input.home ?? process.env.HOME ?? "";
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
    const revisions = entries
      .map((entry) => /^chromium_headless_shell-(\d+)$/u.exec(entry))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => ({ entry: match[0], revision: Number(match[1]) }))
      .toSorted((left, right) => right.revision - left.revision);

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
  [
    "Markdown Viewer: no print engine was found. Tried:",
    ...rows.map((row) => `  ${row.path} (missing)`),
    "install a browser (Chrome, Chromium, Edge, or Brave), or wait for the downloader.",
  ].join("\n");

/**
 * The catalogue, in probe order: the request's own browser first, then the
 * platform rows, the application cache slot, and the read-only developer cache.
 */
export const engineRows = (
  input: DiscoveryInput = {},
): Effect.Effect<readonly EngineCandidate[], never, Path.Path | FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const fileSystem = yield* FileSystem.FileSystem;

    const platform = input.platform ?? process.platform;
    const hint =
      input.browser === undefined || input.browser === null || input.browser === ""
        ? []
        : [{ path: input.browser, kind: "hint" as const }];
    const platformRows =
      platform === "darwin" ? DARWIN_ROWS : platform === "win32" ? WINDOWS_ROWS : LINUX_ROWS;
    const cache = path.join(cacheDirectory(input), "engines", "chrome-headless-shell");
    const developer = yield* developerRows(input, path, fileSystem);

    return [
      ...hint,
      ...platformRows.map((entry) => ({ path: entry, kind: "browser" as const })),
      { path: cache, kind: "cache" as const },
      ...developer.map((entry) => ({ path: entry, kind: "developer" as const })),
    ];
  });

/** First existing row wins; the refusal names every path that was tried. */
export const discover = (
  input: DiscoveryInput = {},
): Effect.Effect<Discovery, never, Path.Path | FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const rows = yield* engineRows(input);
    const isExisting =
      input.exists === undefined
        ? (target: string) => fileSystem.exists(target).pipe(Effect.orElseSucceed(() => false))
        : (target: string) => Effect.succeed((input.exists as (path: string) => boolean)(target));

    const candidates: EngineCandidate[] = [];
    for (const row of rows) {
      if (yield* isExisting(row.path)) candidates.push(row);
    }

    if (candidates.length === 0) return { ok: false, message: refusal(rows) };
    return { ok: true, candidates };
  });
