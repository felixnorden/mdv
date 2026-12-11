import { existsSync, readFileSync, readdirSync } from "node:fs";
import { EDITOR_PROTOCOL_VERSION } from "@mdv/core/editor-protocol";
import { Array as Arr, Option, String as Str } from "effect";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** `packages/editor`: the Vim adapter and the test fixtures. */
const root = fileURLToPath(new URL("../", import.meta.url));
/** The repository root, which is the Neovim plugin: `plugin/` and `lua/`. */
const pluginRoot = fileURLToPath(new URL("../../../", import.meta.url));

const files = (dir: string): readonly string[] =>
  existsSync(dir)
    ? Arr.flatMap(readdirSync(dir, { withFileTypes: true }), (entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? files(full) : [full];
      })
    : [];

/** A Neovim path resolves from the plugin root; anything else from the package. */
const at = (relative: string): string =>
  path.join(
    Str.startsWith(relative, "plugin/") || Str.startsWith(relative, "lua/") ? pluginRoot : root,
    relative,
  );

const nvimFiles = (): readonly string[] => [
  ...files(path.join(pluginRoot, "plugin")),
  ...files(path.join(pluginRoot, "lua")),
];
const vimFiles = (): readonly string[] => files(path.join(root, "vim"));

const read = (relative: string): string => readFileSync(at(relative), "utf8");

const handWritten = (list: readonly string[]): readonly string[] =>
  Arr.filter(list, (file) => !Str.includes(file, `${path.sep}generated${path.sep}`));

const describeFiles = (list: readonly string[]): string =>
  Arr.join(
    Arr.map(list, (file) => {
      const fromPlugin = path.relative(pluginRoot, file);
      return Str.startsWith(fromPlugin, "..") ? path.relative(root, file) : fromPlugin;
    }),
    ", ",
  );

/** The plugin and autoload trees only; tests may read JSON to load the cases. */
const vimModules = (): readonly string[] =>
  Arr.filter(
    handWritten(vimFiles()),
    (file) =>
      Str.endsWith(file, ".vim") &&
      (Str.includes(file, `plugin`) || Str.includes(file, `autoload`)),
  );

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
  it("has every Neovim module and calls the generated codec", () => {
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
      expect(existsSync(at(file)), file).toBe(true);
    }
    expect(existsSync(path.join(pluginRoot, "build.lua"))).toBe(true);

    const session = read("lua/markdown_viewer/session.lua");
    const frames = read("lua/markdown_viewer/frames.lua");

    expect(session).toContain('require("markdown_viewer.generated.codec")');
    expect(read("plugin/markdown_viewer.lua")).toContain('require("markdown_viewer")');
    for (const text of [session, frames]) {
      expect(text).not.toContain("vim.json");
      expect(text).not.toContain("vim.mpack");
      expect(text).not.toContain("0x0A");
    }
  });

  it("defines the three commands, six maps, and no version literal", () => {
    const plugin = read("plugin/markdown_viewer.lua");
    const commands = ["MarkdownPreview", "MarkdownPreviewStop", "MarkdownPreviewToggle"];

    for (const command of commands) {
      expect(plugin).toContain(`nvim_create_user_command("${command}"`);
      const plug = `"<Plug>(${command})"`;
      expect(Str.split(plugin, plug).length - 1, command).toBe(2);
    }

    const handWrittenFiles = Arr.filter(handWritten(nvimFiles()), (file) =>
      Str.endsWith(file, ".lua"),
    );
    for (const file of handWrittenFiles) {
      const text = readFileSync(file, "utf8");
      expect(/editorProtocolVersion\s*=\s*\d/.test(text), describeFiles([file])).toBe(false);
    }
  });

  it("exposes the install command in both editors", () => {
    expect(read("plugin/markdown_viewer.lua")).toContain('"MarkdownViewerInstall"');
    expect(read("vim/plugin/markdown_viewer.vim")).toContain("MarkdownViewerInstall");
  });

  it("the protocol adapter imports only the frame encoder", () => {
    const text = read("tests/protocol-adapter/adapter.ts");
    const imports = Arr.map(
      [...Str.matchAll(text, /from\s+["']([^"']+)["']/g)],
      (match) => match[1],
    );
    expect(imports).toEqual(["@mdv/core/editor-frame"]);
  });

  it("has every Vim module and calls the generated codec", () => {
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
      expect(existsSync(at(file)), file).toBe(true);
    }

    const frames = read("vim/autoload/markdown_viewer/frames.vim");
    expect(frames).toContain("markdown_viewer#generated#codec#");
    expect(read("vim/plugin/markdown_viewer.vim")).toContain("markdown_viewer#init#get()");

    const handWrittenFiles = vimModules();
    for (const file of handWrittenFiles) {
      const text = readFileSync(file, "utf8");
      expect(text, describeFiles([file])).not.toContain("json_encode");
      expect(text, describeFiles([file])).not.toContain("json_decode");
      expect(text, describeFiles([file])).not.toContain("msgpack");
    }
  });

  it("keeps both adapters on the same generated names", () => {
    const lua = read("lua/markdown_viewer/generated/wire.lua");
    const vim = read("vim/autoload/markdown_viewer/generated/wire.vim");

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
  });

  it("defines the same five commands and ten maps in Vim, with no version literal", () => {
    const plugin = read("vim/plugin/markdown_viewer.vim");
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

    const handWrittenFiles = vimModules();
    for (const file of handWrittenFiles) {
      const text = readFileSync(file, "utf8");
      expect(/editorProtocolVersion\s*=\s*\d/.test(text), describeFiles([file])).toBe(false);
    }
  });
});
