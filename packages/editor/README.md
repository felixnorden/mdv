# Editor adapters

Neovim (`nvim/`) and Vim (`vim/`) start the preview server, send document and
cursor updates, and open the browser. `docs/editor-protocol.md` states every
member, the start order, the cursor fraction and the health field order;
`bun run editor:protocol` runs a second adapter written from that document.
Both adapters keep the same commands:

- `:MarkdownPreview` opens a preview, or refreshes an open one
- `:MarkdownPreviewStop` closes it
- `:MarkdownPreviewToggle` opens or closes it
- `:MarkdownExport [path]` writes `pdf` or `html`; no argument uses the buffer's
  stem beside the buffer
- `:MarkdownExportStop` cancels the export in flight
- `:MarkdownViewerHealth` prints the eight health fields

The preview commands exist buffer-locally in a configured filetype
(`preview.filetypes`, `markdown` by default). They are global only when
`preview.command_for_global` is on.

## Install

Add the adapter directory to `runtimepath`. The server can be a compiled binary
in the plugin's gitignored `bin/` directory, or a checkout run with Bun. Every
snippet below uses `~/development/markdown-viewer` as the checkout path; change
it to yours.

### lazy.nvim, LazyVim

One file under `lua/plugins/` returns the spec below; `opts` is the whole
configuration, so the rest of this page's table needs no second call.

The plugin survives any load order. If it loads after a Markdown buffer's
`FileType` event, it sweeps the loaded buffers and gives each configured one the
commands, so `lazy = true` with only a key mapping works.

```lua
{
  dir = vim.fn.expand("~/development/markdown-viewer/packages/editor/nvim"),
  name = "markdown-viewer",
  -- The spec name is dashed, the module is not. Without `main`, lazy calls
  -- require("markdown-viewer") and reports "module 'markdown-viewer' not found".
  main = "markdown_viewer",
  build = "./install.sh",
  cmd = {
    "MarkdownPreview",
    "MarkdownPreviewStop",
    "MarkdownPreviewToggle",
    "MarkdownExport",
    "MarkdownExportStop",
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
    preview = { width = "900px", font_size = "16px", filetypes = { "markdown" } },
    export = { format = "pdf" },
  },
}
```

`opts` reaches `require("markdown_viewer").setup(opts)`. With an explicit
`config` function lazy does not call `setup(opts)` for you, so forward the table
yourself: `config = function(_, opts) require("markdown_viewer").setup(opts) end`.

`main` is exact: it must name the module, never the dashed spec name. The plugin
also ships `lua/markdown-viewer.lua`, a one-line entry point returning the real
module, so `opts` works under `name = "markdown-viewer"` even without `main`.
Set `main` yourself for any other spec name.

### vim-plug

Neovim, in `init.vim` or `init.lua`'s `vim.cmd` block. The plugin adapter is
enough; the Vim adapter beside it is for Vim only.

```vim
call plug#begin()
Plug '~/development/markdown-viewer/packages/editor/nvim', { 'do': './install.sh' }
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
  preview = { width = "900px", font_size = "16px", filetypes = { "markdown" } },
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

### Vim and Neovim packages

Link or clone the adapter into a package directory, then load it. Values must
exist before the plugin loads, because the commands, the filetype autocmd, and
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

Build the server once per checkout: `./install.sh` from the adapter directory, or
`bun run build:server` from the checkout. A plugin manager's `do` hook runs it on
install and update only.

## Configure

One declaration feeds two carriers: the `setup{}` table in Neovim and the
`g:markdown_viewer_*` variables in both editors. The setup path is the dotted key
spelled as a nested table, so `theme.page_dark` is `theme = { page_dark = … }`.

| Setup path          | Variable                              | Values                                                                                                                                         | Default          |
| ------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `theme.mode`        | `g:markdown_viewer_theme`             | `system`, `light`, `dark`                                                                                                                      | `system`         |
| `theme.page_light`  | `g:markdown_viewer_theme_page_light`  | `mdv-light`, `catppuccin-latte`, `corporate`, `garden`                                                                                         | shipped light    |
| `theme.page_dark`   | `g:markdown_viewer_theme_page_dark`   | `mdv-dark`, `catppuccin-frappe`, `catppuccin-macchiato`, `catppuccin-mocha`, `dim`, `dracula`                                                  | shipped dark     |
| `theme.code_light`  | `g:markdown_viewer_theme_code_light`  | `github-light`, `github-light-default`, `github-light-high-contrast`, `light-plus`                                                             | shipped light    |
| `theme.code_dark`   | `g:markdown_viewer_theme_code_dark`   | `catppuccin-frappe`, `catppuccin-macchiato`, `catppuccin-mocha`, `dark-plus`, `github-dark-default`, `github-dark-high-contrast`, `slack-dark` | shipped dark     |
| `theme.print`       | `g:markdown_viewer_theme_print`       | `light`, `dark`                                                                                                                                | `light`          |
| `preview.width`     | `g:markdown_viewer_preview_width`     | a CSS length                                                                                                                                   | `900px`          |
| `preview.font_size` | `g:markdown_viewer_preview_font_size` | a CSS length                                                                                                                                   | `16px`           |
| `preview.filetypes` | `g:markdown_viewer_filetypes`         | a list of filetypes                                                                                                                            | `{ "markdown" }` |
| `export.format`     | `g:markdown_viewer_export_format`     | `pdf`, `html`                                                                                                                                  | `pdf`            |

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
packages/editor/bin/mdv-<os>-<arch>[.exe]
packages/editor/bin/client/
```

`bin/` is gitignored. Never commit the binary or the client build. A checkout
build is shared by the Neovim and Vim adapters.

The script resolves `packages/app/dist/client` first. It runs the Vite build
when that index is missing or older than any client source, then copies the
result to `bin/client/`. A stale bundle is therefore never installed; touch a
client file to force a rebuild.

`install.sh` is the plugin-manager build hook. Each adapter has a thin
`install.sh` wrapper that runs the package-level script, so a plugin manager can
use `./install.sh` from the adapter root.

It builds from the checkout, always:

1. It exits with the reason when the script is outside a checkout, or when Bun
   is not on `PATH`. Bun compiles the binary, and the workspace's catalog
   versions only Bun resolves, so no other toolchain can substitute.
2. It runs `bun install --frozen-lockfile` when `node_modules` is missing, so a
   fresh clone needs one command.
3. It runs `scripts/build-editor-server.ts`, which rebuilds the client only when
   it is stale and then compiles `bin/mdv-<os>-<arch>`.

Nothing is downloaded: there is no release artifact to fetch. That makes a clean
install cost one registry round trip and one build.

For a read-only plugin directory, set `MDV_INSTALL_DIR` and point
`g:markdown_viewer_server` at the installed binary. A machine that already has a
binary sets the same variable and skips this hook, which is the way to install
without Bun.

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

To use a tarball by hand, extract it into `packages/editor/bin/`, or anywhere,
and set `g:markdown_viewer_server` to the binary path. The install hook still
builds from source; it does not fetch these files.

## Server discovery

The adapter tries, in order:

1. `g:markdown_viewer_server`
2. `bin/mdv-<os>-<arch>` in the adapter directory (`.exe` first on Windows)
3. `bin/mdv-<os>-<arch>` in the shared `packages/editor/bin` directory
4. `bun <checkout>/packages/app/src/main.ts`

The compiled binary serves `client/` from the directory beside the executable.
A checkout serves `packages/app/dist/client`.
