# Editor adapters

Neovim (the repository root) and Vim (`vim/`) start the preview server, send document and
cursor updates, and open the browser. `docs/editor-protocol.md` states every
member, the start order, the cursor fraction and the health field order;
`bun run editor:protocol` runs a second adapter written from that document.
Both adapters keep the same commands:

This page calls the editor-side code an adapter. A plugin manager installs one as
a plugin, and a Vim plugin directory is the directory that goes on `runtimepath`.

- `:MarkdownPreview` opens a preview, or refreshes an open one
- `:MarkdownPreviewStop` closes it
- `:MarkdownPreviewToggle` opens or closes it
- `:MarkdownExport [path]` writes `pdf` or `html`; no argument uses the buffer's
  stem beside the buffer
- `:MarkdownExportStop` cancels the export in flight
- `:MarkdownViewerHealth` prints the eight health fields
- `:MarkdownViewerInstall` downloads or refreshes the server

The preview commands exist buffer-locally in a configured filetype
(`preview.filetypes`, `markdown` by default). They are global only when
`preview.command_for_global` is on. Health and install are global.

## Install

Add the plugin directory to `runtimepath`: the repository root for Neovim,
`packages/editor/vim` for Vim. The server can be a compiled binary
in the adapter's gitignored `bin/` directory, or a checkout run with Bun. Every
snippet below uses `~/development/markdown-viewer` as the checkout path; change
it to yours.

### lazy.nvim, LazyVim

One file under `lua/plugins/` returns the spec below; `opts` is the whole
configuration, so the rest of this page's table needs no second call.

The adapter survives any load order. If it loads after a Markdown buffer's
`FileType` event, it sweeps the loaded buffers and gives each configured one the
commands, so `lazy = true` with only a key mapping works.

```lua
{
  dir = vim.fn.expand("~/development/markdown-viewer"),
  name = "markdown-viewer",
  -- The module is underscored. The alias files cover the default names; an
  -- explicit main is the general answer for any other spec name.
  main = "markdown_viewer",
  cmd = {
    "MarkdownPreview",
    "MarkdownPreviewStop",
    "MarkdownPreviewToggle",
    "MarkdownExport",
    "MarkdownExportStop",
    "MarkdownViewerInstall",
    "MarkdownViewerHealth",
  },
  keys = {
    {
      "<leader>cp",
      ft = "markdown",
      "<cmd>MarkdownPreviewToggle<cr>",
      desc = "Markdown Preview",
    },
    {
      "<leader>cE",
      ft = "markdown",
      function()
        require("markdown_viewer.session").export(vim.fn.expand("%:t:r") .. ".html")
      end,
      desc = "Export as HTML",
    },
  },
  opts = {
    theme = {
      mode = "system",
      page_light = "catppuccin-latte",
      page_dark = "catppuccin-mocha",
      code_light = "light-plus",
      code_dark = "catppuccin-mocha",
      print = "light",
    },
    preview = { width = "1024px", font_size = "16px", filetypes = { "markdown" } },
    export = { format = "pdf" },
  },
}
```

`opts` reaches `require("markdown_viewer").setup(opts)`. With an explicit
`config` function lazy does not call `setup(opts)` for you, so forward the table
yourself: `config = function(_, opts) require("markdown_viewer").setup(opts) end`.

`main` is exact: it must name the module, never the dashed spec name. The adapter
ships `lua/mdv.lua` and `lua/markdown-viewer.lua`, one-line entry points
returning the real module, so `opts` works under the repository name (`mdv`) or
`name = "markdown-viewer"` without `main`. Set `main` yourself for any other
spec name.

### vim-plug

Neovim, in `init.vim` or `init.lua`'s `vim.cmd` block. The Neovim adapter is
enough; the Vim adapter beside it is for Vim only.

```vim
call plug#begin()
Plug '~/development/markdown-viewer', { 'do': './install.sh' }
call plug#end()

lua << EOF
require("markdown_viewer").setup({
  theme = {
    mode = "system",
    page_light = "catppuccin-latte",
    page_dark = "catppuccin-mocha",
    code_light = "light-plus",
    code_dark = "catppuccin-mocha",
    print = "light",
  },
  preview = { width = "1024px", font_size = "16px", filetypes = { "markdown" } },
  export = { format = "pdf" },
})
EOF
```

`setup{}` wins over every `g:` variable, so the two carriers can be mixed during
a migration.

Vim has no Lua. Install the Vim adapter and configure it with variables:

```vim
call plug#begin()
Plug '~/development/markdown-viewer/packages/editor/vim', { 'do': './install.sh' }
call plug#end()

let g:markdown_viewer_theme_page_light = 'catppuccin-latte'
let g:markdown_viewer_theme_page_dark = 'catppuccin-mocha'
let g:markdown_viewer_theme_code_dark = 'catppuccin-mocha'
```

On Windows, `do` cannot run `./install.sh` from `cmd.exe`. Run
`:MarkdownViewerInstall` after the adapter loads; it finds Git for Windows and
runs the script.

### Vim and Neovim packages

Link or clone the adapter into a package directory, then load it. Values must
exist before the adapter loads, because the commands, the filetype autocmd, and
the first `session` frame all read the normalized configuration at that moment.

```vim
" ~/.vimrc, or ~/.config/nvim/init.vim
let g:markdown_viewer_theme_page_light = 'catppuccin-latte'
let g:markdown_viewer_theme_page_dark = 'catppuccin-mocha'
let g:markdown_viewer_theme_code_dark = 'catppuccin-mocha'
let g:markdown_viewer_export_format = 'html'

packadd markdown-viewer
```

A `pack/*/start` package loads during startup, after `vimrc`, so the variables
are already set and `packadd` is unnecessary. An `opt` package needs the
`packadd` line, placed after the variables.

Build the server once per checkout: `./install.sh` from the repository root, or
`bun run build:server` from the checkout. A plugin manager's `do` hook runs it on
install and update only. A run with no release change fetches one checksum and
stops. `:MarkdownViewerInstall` runs the same hook by hand. lazy.nvim uses
`build.lua` when the spec has no `build`; it finds a POSIX shell, so the hook
also works from a Windows GUI.

## Build from source

`install.sh` downloads the matching release tarball. When you change the
renderer, the page, or an adapter, build the checkout instead:

```sh
bun install
bun run build:server
```

That writes `bin/mdv-<os>-<arch>` and `bin/client/`. To make a plugin manager
hook build rather than download, set `MDV_BUILD_FROM_SOURCE=1` in the
environment that runs the hook, or run `./install.sh` with it set once.

Bun is the build requirement and nothing else can substitute: the server is a
`bun build --compile` binary, and the workspace's `catalog:` versions only Bun
resolves. The runtime needs neither Bun nor Node, because the binary embeds it.

## Configure

One declaration feeds two carriers: the `setup{}` table in Neovim and the
`g:markdown_viewer_*` variables in both editors. The setup path is the dotted key
spelled as a nested table, so `theme.page_dark` is `theme = { page_dark = … }`.

| Setup path            | Variable                                | Values                                                                                                                                         | Default          |
| --------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `theme.mode`          | `g:markdown_viewer_theme`               | `system`, `light`, `dark`                                                                                                                      | `system`         |
| `theme.page_light`    | `g:markdown_viewer_theme_page_light`    | `mdv-light`, `catppuccin-latte`, `corporate`, `garden`                                                                                         | shipped light    |
| `theme.page_dark`     | `g:markdown_viewer_theme_page_dark`     | `mdv-dark`, `catppuccin-frappe`, `catppuccin-macchiato`, `catppuccin-mocha`, `dim`, `dracula`                                                  | shipped dark     |
| `theme.code_light`    | `g:markdown_viewer_theme_code_light`    | `github-light`, `github-light-default`, `github-light-high-contrast`, `light-plus`                                                             | shipped light    |
| `theme.code_dark`     | `g:markdown_viewer_theme_code_dark`     | `catppuccin-frappe`, `catppuccin-macchiato`, `catppuccin-mocha`, `dark-plus`, `github-dark-default`, `github-dark-high-contrast`, `slack-dark` | shipped dark     |
| `theme.print`         | `g:markdown_viewer_theme_print`         | `light`, `dark`                                                                                                                                | `light`          |
| `preview.width`       | `g:markdown_viewer_preview_width`       | a CSS length                                                                                                                                   | `1024px`         |
| `preview.font_size`   | `g:markdown_viewer_preview_font_size`   | a CSS length                                                                                                                                   | `16px`           |
| `preview.diagnostics` | `g:markdown_viewer_preview_diagnostics` | `off`, `summary`, `full`                                                                                                                       | `summary`        |
| `preview.filetypes`   | `g:markdown_viewer_filetypes`           | a list of filetypes                                                                                                                            | `{ "markdown" }` |
| `export.format`       | `g:markdown_viewer_export_format`       | `pdf`, `html`                                                                                                                                  | `pdf`            |

Four details decide most surprises:

1. **A theme value is a name, not a label.** `catppuccin-latte`, never
   `Catppuccin Latte`.
2. **Each key admits one scheme.** `catppuccin-latte` is page-light only, so
   `page_dark = "catppuccin-latte"` is refused. See the table.
3. **A refused value warns once and then behaves as absent**, naming the key,
   the admitted names, the received value, and the source. `:messages` keeps it.
4. **`theme.print` is export-only.** It chooses the sheet the exported document
   uses; it never repaints the page, whose print mode comes from the reader's
   color mode at export time.

A picker choice in the page is stored with the configured default as its stamp.
Changing `theme.page_dark` therefore retires the stored pick and the new default
paints; a pick made under the same default survives a reload.

## Build the server

From a checkout:

```sh
bun run build:server
```

This writes:

```text
bin/mdv-<os>-<arch>[.exe]
bin/client/
```

`bin/` is gitignored. Never commit the binary or the client build. A checkout
build is shared by the Neovim and Vim adapters.

The script resolves `packages/app/dist/client` first. It runs the Vite build
when that index is missing or older than any client source, then copies the
result to `bin/client/`. A stale bundle is therefore never installed; touch a
client file to force a rebuild.

`install.sh` at the repository root is the plugin-manager install hook. The Vim
adapter carries a thin wrapper that runs it with `MDV_INSTALL_DIR` set to its own
`bin/`, so a plugin manager can use `./install.sh` from either adapter root.

1. **Download first.** It fetches the `.sha256` from the releases of
   `felixnorden/mdv` (latest, or `MDV_VERSION`). When the checksum matches
   `bin/.mdv-sha256`, the run stops. Otherwise the tarball comes from the cache,
   or is downloaded, verified against that checksum, and extracted with
   `client/` into `bin/`. A consumer needs neither Bun nor a compiler.
2. **Keep a working server.** When the checksum cannot be fetched, or the
   download does not match it, an installed server stays in place.
3. **Build as the fallback.** With no usable download and no installed server,
   it builds from the checkout: `bun install --frozen-lockfile` when
   `node_modules` is missing, then `scripts/build-editor-server.ts`.
4. **Fail with both ways out.** With no download, no checkout, and no Bun, the
   message names Bun, `MDV_RELEASE_BASE_URL`, and
   `vim.g.markdown_viewer_server`.

| Variable                | Effect                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `MDV_INSTALL_DIR`       | Where the binary and `client/` land; default is `bin/` beside the adapter                |
| `MDV_CACHE_DIR`         | Tarball cache; default is `~/.cache/mdv` (macOS: `~/Library/Caches/mdv`); empty disables |
| `MDV_VERSION`           | Download a tag, for example `0.3.0` or `v0.3.0`; default is latest                       |
| `MDV_RELEASE_BASE_URL`  | Point at any directory holding the tarballs; wins over `MDV_VERSION`                     |
| `MDV_REPO`              | Change the `owner/name` the default URL is built from                                    |
| `MDV_BUILD_FROM_SOURCE` | `1` skips the download, so a developer's tree is never shadowed by the last release      |

A machine that already has a binary sets `g:markdown_viewer_server` and skips
this hook entirely. For a read-only plugin directory, set `MDV_INSTALL_DIR` and
point `g:markdown_viewer_server` at the installed binary.

## Releases

`.github/workflows/release.yml` runs on a `v*` tag, or by hand with a version
input. Two runners build five targets with `MDV_TARGET`, because Bun compiles any
target from any host:

| Runner          | Targets                                               |
| --------------- | ----------------------------------------------------- |
| `macos-latest`  | `bun-darwin-arm64`, `bun-darwin-x64`                  |
| `ubuntu-latest` | `bun-linux-x64`, `bun-linux-arm64`, `bun-windows-x64` |

Each target produces `mdv-<os>-<arch>.tar.gz` plus `.sha256`, holding the binary
at the root and `client/` beside it. The tag also stamps the package version, so
`mdv version` prints the release rather than `0.0.0`. The publish job extracts
the Linux artifact, verifies every checksum, and runs `mdv-linux-x64 version`
before attaching the files to the GitHub Release.

The install hook fetches these files; extracting one by hand into
`bin/` at the repository root works too. A downloaded artifact is not notarized, but it
arrives through `curl`, so macOS sets no quarantine flag and Gatekeeper stays
quiet. `MDV_TARGET=bun-<os>-<arch>` compiles one target, and `MDV_ARCHIVE_DIR`
also writes that target's tarball and `.sha256`.

## Server discovery

The adapter tries, in order:

1. `g:markdown_viewer_server`
2. `bin/mdv-<os>-<arch>` in the plugin directory, then up to three levels up
   (the nearest wins, so a checkout's `bin/` is found), with the
   `.exe` form first on Windows
3. `bun <root>/packages/app/src/main.ts`, probed at those same levels

The compiled binary serves `client/` from the directory beside the executable.
A checkout serves `packages/app/dist/client`.
