// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { describe, expect } from "vitest";

import { EDITOR_PROTOCOL_VERSION } from "@mdv/core/editor-protocol";

import { PlatformTestLayer } from "./test-platform.ts";

/** `packages/editor`: the Vim adapter and the test fixtures. */
const root = `${import.meta.dirname}/..`;
/** The repository root, which is the Neovim plugin: `plugin/` and `lua/`. */
const pluginRoot = `${import.meta.dirname}/../../..`;

/** Every file under a directory, or nothing when that directory is absent. */
const filesOf: (
  dir: string,
) => Effect.Effect<ReadonlyArray<string>, never, FileSystem.FileSystem | Path.Path> =
  Effect.fnUntraced(function* (dir: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const present = yield* fileSystem.exists(dir).pipe(Effect.orDie);
    if (!present) return [];
    const entries = yield* fileSystem.readDirectoryEntries(dir).pipe(Effect.orDie);
    const nested = yield* Effect.forEach(
      entries,
      (entry) => {
        const full = path.join(dir, entry.name);
        return entry.type === "Directory" ? filesOf(full) : Effect.succeed([full]);
      },
      { concurrency: 1 },
    );
    return Arr.flatten(nested);
  });

/** A Neovim path resolves from the plugin root; anything else from the package. */
const at = (path: Path.Path, relative: string): string =>
  path.join(
    Str.startsWith(relative, "plugin/") || Str.startsWith(relative, "lua/") ? pluginRoot : root,
    relative,
  );

const nvimFiles = Effect.fnUntraced(function* (): Effect.fn.Return<
  ReadonlyArray<string>,
  never,
  FileSystem.FileSystem | Path.Path
> {
  const path = yield* Path.Path;
  const plugin = yield* filesOf(path.join(pluginRoot, "plugin"));
  const lua = yield* filesOf(path.join(pluginRoot, "lua"));
  return [...plugin, ...lua];
});

const vimFiles = Effect.fnUntraced(function* (): Effect.fn.Return<
  ReadonlyArray<string>,
  never,
  FileSystem.FileSystem | Path.Path
> {
  const path = yield* Path.Path;
  return yield* filesOf(path.join(root, "vim"));
});

/** A file the test names by its plugin or package path. */
const read = Effect.fnUntraced(function* (
  relative: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem | Path.Path> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fileSystem.readFileString(at(path, relative)).pipe(Effect.orDie);
});

/** A file the walk found, which already carries its absolute path. */
const readFile = Effect.fnUntraced(function* (
  location: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(location).pipe(Effect.orDie);
});

/** Whether a path the walk or join produced is there. */
const existsAt = Effect.fnUntraced(function* (
  location: string,
): Effect.fn.Return<boolean, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.exists(location).pipe(Effect.orDie);
});

/** Whether a file the test names by its plugin or package path is there. */
const exists = Effect.fnUntraced(function* (
  relative: string,
): Effect.fn.Return<boolean, never, FileSystem.FileSystem | Path.Path> {
  const path = yield* Path.Path;
  return yield* existsAt(at(path, relative));
});

const handWritten = (path: Path.Path, list: readonly string[]): readonly string[] =>
  Arr.filter(list, (file) => !Str.includes(file, `${path.sep}generated${path.sep}`));

const describeFiles = (path: Path.Path, list: readonly string[]): string =>
  Arr.join(
    Arr.map(list, (file) => {
      const fromPlugin = path.relative(pluginRoot, file);
      return Str.startsWith(fromPlugin, "..") ? path.relative(root, file) : fromPlugin;
    }),
    ", ",
  );

/** The plugin and autoload trees only; tests may read JSON to load the cases. */
const vimModules = Effect.fnUntraced(function* (): Effect.fn.Return<
  ReadonlyArray<string>,
  never,
  FileSystem.FileSystem | Path.Path
> {
  const path = yield* Path.Path;
  const files = yield* vimFiles();
  return Arr.filter(
    handWritten(path, files),
    (file) =>
      Str.endsWith(file, ".vim") &&
      (Str.includes(file, `plugin`) || Str.includes(file, `autoload`)),
  );
});

const quoted = (text: string): readonly string[] =>
  Arr.map([...Str.matchAll(text, /["']([^"']+)["']/g)], (match) => match[1] ?? "");

const tagsUnder = (text: string, marker: RegExp): readonly string[] =>
  Option.match(Str.match(text, marker), {
    onNone: () => [],
    onSome: (match) => Arr.filter(quoted(match[0]), (value) => value !== "tags"),
  });

const versionUnder = (text: string, marker: RegExp): number | null =>
  Option.match(Str.match(text, marker), {
    onNone: () => null,
    onSome: (match) => Number(match[1]),
  });

describe("editor assets", () => {
  it.effect("has every Neovim module and calls the generated codec", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const required = [
        "plugin/markdown_viewer.lua",
        "lua/markdown_viewer/session.lua",
        "lua/markdown_viewer/frames.lua",
        "lua/markdown_viewer/discovery.lua",
        "lua/markdown_viewer/messages.lua",
        "lua/markdown_viewer/refresh.lua",
        "lua/markdown_viewer/config.lua",
        "lua/markdown_viewer/init.lua",
        "lua/markdown_viewer/health.lua",
        "lua/markdown_viewer/install.lua",
        "lua/markdown-viewer.lua",
        "lua/mdv.lua",
        "tests/config-cases.json",
        "tests/load-cases.json",
        "tests/refresh-cases.json",
        "tests/session-cases.json",
        "tests/opener-cases.json",
        "tests/sessions-driver.lua",
        "tests/cursor-cases.json",
        "tests/cursor-driver.lua",
        "tests/cursor-replay.lua",
        "lua/markdown_viewer/generated/wire.lua",
        "lua/markdown_viewer/generated/codec.lua",
        "lua/markdown_viewer/generated/config.lua",
      ];

      for (const file of required) {
        const found = yield* exists(file);
        expect(found, file).toBe(true);
      }
      const build = yield* existsAt(path.join(pluginRoot, "build.lua"));
      expect(build).toBe(true);

      const session = yield* read("lua/markdown_viewer/session.lua");
      const frames = yield* read("lua/markdown_viewer/frames.lua");
      const plugin = yield* read("plugin/markdown_viewer.lua");

      expect(session).toContain('require("markdown_viewer.generated.codec")');
      expect(plugin).toContain('require("markdown_viewer")');
      for (const text of [session, frames]) {
        expect(text).not.toContain("vim.json");
        expect(text).not.toContain("vim.mpack");
        expect(text).not.toContain("0x0A");
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("defines the three commands, six maps, and no version literal", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const plugin = yield* read("plugin/markdown_viewer.lua");
      const commands = ["MarkdownPreview", "MarkdownPreviewStop", "MarkdownPreviewToggle"];

      for (const command of commands) {
        expect(plugin).toContain(`nvim_create_user_command("${command}"`);
        const plug = `"<Plug>(${command})"`;
        expect(Str.split(plugin, plug).length - 1, command).toBe(2);
      }

      const nvim = yield* nvimFiles();
      const handWrittenFiles = Arr.filter(handWritten(path, nvim), (file) =>
        Str.endsWith(file, ".lua"),
      );
      for (const file of handWrittenFiles) {
        const text = yield* readFile(file);
        expect(/editorProtocolVersion\s*=\s*\d/.test(text), describeFiles(path, [file])).toBe(
          false,
        );
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("exposes the install command in both editors", () =>
    Effect.gen(function* () {
      const plugin = yield* read("plugin/markdown_viewer.lua");
      const vim = yield* read("vim/plugin/markdown_viewer.vim");
      expect(plugin).toContain('"MarkdownViewerInstall"');
      expect(vim).toContain("MarkdownViewerInstall");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("the protocol adapter imports only the frame encoder", () =>
    Effect.gen(function* () {
      const text = yield* read("tests/protocol-adapter/adapter.ts");
      const imports = Arr.map(
        [...Str.matchAll(text, /from\s+["']([^"']+)["']/g)],
        (match) => match[1],
      );
      expect(imports).toEqual(["@mdv/core/editor-frame"]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("has every Vim module and calls the generated codec", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const required = [
        "vim/plugin/markdown_viewer.vim",
        "vim/autoload/markdown_viewer/session.vim",
        "vim/autoload/markdown_viewer/frames.vim",
        "vim/autoload/markdown_viewer/discovery.vim",
        "vim/autoload/markdown_viewer/messages.vim",
        "vim/autoload/markdown_viewer/refresh.vim",
        "vim/autoload/markdown_viewer/config.vim",
        "vim/autoload/markdown_viewer/init.vim",
        "vim/autoload/markdown_viewer/health.vim",
        "vim/autoload/markdown_viewer/install.vim",
        "vim/autoload/markdown_viewer/generated/wire.vim",
        "vim/autoload/markdown_viewer/generated/codec.vim",
        "vim/autoload/markdown_viewer/generated/config.vim",
        "tests/session-cases.json",
        "tests/opener-cases.json",
        "tests/sessions-driver.vim",
        "tests/cursor-cases.json",
        "tests/cursor-driver.vim",
        "tests/cursor-replay.vim",
      ];

      for (const file of required) {
        const found = yield* exists(file);
        expect(found, file).toBe(true);
      }

      const frames = yield* read("vim/autoload/markdown_viewer/frames.vim");
      const plugin = yield* read("vim/plugin/markdown_viewer.vim");
      expect(frames).toContain("markdown_viewer#generated#codec#");
      expect(plugin).toContain("markdown_viewer#init#get()");

      const handWrittenFiles = yield* vimModules();
      for (const file of handWrittenFiles) {
        const text = yield* readFile(file);
        expect(text, describeFiles(path, [file])).not.toContain("json_encode");
        expect(text, describeFiles(path, [file])).not.toContain("json_decode");
        expect(text, describeFiles(path, [file])).not.toContain("msgpack");
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps both adapters on the same generated names", () =>
    Effect.gen(function* () {
      const lua = yield* read("lua/markdown_viewer/generated/wire.lua");
      const vim = yield* read("vim/autoload/markdown_viewer/generated/wire.vim");

      const luaTags = tagsUnder(lua, /M\.tags = \{[^}]*\}/);
      const vimTags = tagsUnder(vim, /'tags': \[[^\]]*\]/);

      expect(new Set(luaTags)).toEqual(
        new Set([
          "document",
          "ready",
          "error",
          "configuration",
          "cursor",
          "open",
          "export",
          "exportProgress",
          "exportResult",
          "exportCancel",
          "diagnostics",
        ]),
      );
      expect(new Set(vimTags)).toEqual(new Set(luaTags));
      expect(versionUnder(lua, /M\.editor_protocol_version = (\d+)/)).toBe(EDITOR_PROTOCOL_VERSION);
      expect(versionUnder(vim, /'editor_protocol_version': (\d+)/)).toBe(EDITOR_PROTOCOL_VERSION);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("defines the same five commands and ten maps in Vim, with no version literal", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const plugin = yield* read("vim/plugin/markdown_viewer.vim");
      const commands = [
        "MarkdownPreview",
        "MarkdownPreviewStop",
        "MarkdownPreviewToggle",
        "MarkdownExport",
        "MarkdownExportStop",
      ];

      for (const command of commands) {
        const declared = Str.split(plugin, `command! ${command} `).length - 1;
        const withFlags =
          Str.split(plugin, new RegExp(`command! [^\\n]*\\b${command}\\b`, "gu")).length - 1;
        expect(Math.max(declared, withFlags), command).toBe(2);
        const plug = `<Plug>(${command})`;
        // Two scopes (buffer and global), two modes each.
        expect(Str.split(plugin, plug).length - 1, command).toBe(4);
      }

      const handWrittenFiles = yield* vimModules();
      for (const file of handWrittenFiles) {
        const text = yield* readFile(file);
        expect(/editorProtocolVersion\s*=\s*\d/.test(text), describeFiles(path, [file])).toBe(
          false,
        );
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
