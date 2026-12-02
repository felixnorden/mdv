# mdv

<p align="center">
  <img src="docs/assets/readme-preview.gif" alt="The mdv preview rendering this README, split on a diagonal: light mode in the top-left half, dark mode in the bottom-right half, scrolled to the Commands table." width="880">
</p>

Markdown preview for Neovim and Vim. Your editor sends the buffer over a local
socket, the renderer paints it in a browser page on a loopback port, and nothing
leaves the machine.

Built with Effect and Bun. The renderer is a TypeScript core package; the page is
React; the editor adapters are plain Lua and Vimscript.

## Why mdv

- **Local by construction.** One loopback port serves the page; no script,
  stylesheet, or font comes from a CDN, and the buffer never leaves the machine.
- **Incremental, not re-rendered.** Only changed blocks are patched: an edit in
  a 1 MB document repaints in 49 ms p95, and the page keeps its scroll and its
  DOM identity.
- **The buffer is the source.** Edits stream to the page on save and insert
  leave, and the page follows the cursor in `middle`, `top`, or `relative` mode.
  A hand scroll pauses placement until the next cursor move.
- **More than CommonMark.** GFM tables and task lists, footnotes, definition
  lists, emoji, image sizes, KaTeX math, front matter, eleven Mermaid diagram
  families, and [47 highlighted code languages](#syntax-highlighting) render out
  of the box.
- **Themes for the whole page.** Page and code themes move independently —
  `mdv` light and dark, Catppuccin, Dracula, GitHub, and daisyUI presets — plus
  a separate print theme for export.
- **Export from the same render.** `:MarkdownExport` writes a PDF or one
  self-contained HTML file, with page size, margins, TOC, header, and footer.

Commands, `<Plug>` maps, and the familiar `g:mkdp_*` keys still resolve, so
moving from markdown-preview.nvim is mostly a change of `Plug` line.

## Install

Requirements: Neovim 0.10+ or Vim 8.2+ built with `+channel`, `+job`, and
`+timers`. Nothing else — the install hook downloads a compiled server for your
platform, so Neovim and Vim users need no Node, Bun, or npm.

Artifacts exist for macOS and Linux (arm64, x64) and Windows (x64).

### lazy.nvim, LazyVim

Drop this in `lua/plugins/markdown.lua`:

```lua
return {
  {
    "felixnorden/mdv",
    version = "*", -- newest release tag; pin "v0.1.0" instead if you prefer
    build = "./install.sh",
    cmd = { "MarkdownPreview", "MarkdownExport", "MarkdownViewerHealth" },
    keys = {
      { "<leader>cp", ft = "markdown", "<cmd>MarkdownPreviewToggle<cr>", desc = "Preview markdown" },
      { "<leader>ce", ft = "markdown", "<cmd>MarkdownExport<cr>", desc = "Export as PDF" },
    },
    opts = {
      theme = { page_dark = "catppuccin-mocha" },
    },
  },
}
```

`opts` is optional. Without it the page follows the system light or dark mode.

Working on the plugin itself? Point `dir` at the checkout instead of using the
repository name:

```lua
{ dir = "~/development/markdown-viewer", build = "./install.sh", ... }
```

### vim-plug, Neovim

```vim
call plug#begin()
Plug 'felixnorden/mdv', { 'do': './install.sh', 'tag': 'v0.1.0' }
call plug#end()

lua << EOF
require("markdown_viewer").setup({
  theme = { page_dark = "catppuccin-mocha" },
})
EOF
```

### vim-plug, Vim

Vim has no `setup{}`; the same settings arrive as variables, set before the
plugin loads. The Vim adapter sits in `packages/editor/vim`, so it installs from
a checkout rather than from the plugin root:

```vim
let g:markdown_viewer_theme_page_dark = 'catppuccin-mocha'

call plug#begin()
Plug '~/development/markdown-viewer/packages/editor/vim', { 'do': './install.sh' }
call plug#end()
```

### Vim packages and other managers

`pack/*/start` needs no command; an `opt` package needs `packadd mdv`. Set any
`g:markdown_viewer_*` variables above the `packadd` line, because the plugin
reads its configuration when it loads.

For Neovim, the package is the repository root. For Vim, it is
`packages/editor/vim`.

### Check it worked

```vim
:checkhealth markdown-viewer      " Neovim
:MarkdownViewerHealth             " Vim
```

Both print the server path, its version, the wire version, and the opener. If the
server is missing, the fix line names the next step.

## Commands

| Command                  | Does                                                    |
| ------------------------ | ------------------------------------------------------- |
| `:MarkdownPreview`       | Open the preview, or refresh it with the current buffer |
| `:MarkdownPreviewToggle` | Open or close the preview                               |
| `:MarkdownPreviewStop`   | Close the preview                                       |
| `:MarkdownExport [path]` | Write a PDF or HTML file, then open it                  |
| `:MarkdownExportStop`    | Cancel a running export                                 |
| `:MarkdownViewerHealth`  | Print the health report                                 |

Commands are buffer-local in a configured filetype (`markdown` by default) and
exist globally only when `preview.command_for_global` is on. No mappings ship.
Each command also has a `<Plug>` map, so a keymap looks like:

```lua
vim.keymap.set("n", "<leader>cp", "<Plug>(MarkdownPreviewToggle)")
```

## Syntax highlighting

Fenced code is highlighted for 47 languages. Anything else renders as plain
text.

| Kind     | Language        | Fence                | Aliases                           |
| -------- | --------------- | -------------------- | --------------------------------- |
| Web      | CSS             | `css`                | —                                 |
| Web      | HTML            | `html`               | —                                 |
| Web      | HTTP            | `http`               | —                                 |
| Web      | JavaScript      | `javascript`         | `js`, `cjs`, `mjs`                |
| Web      | JSON            | `json`               | —                                 |
| Web      | JSX             | `jsx`                | —                                 |
| Web      | Markdown        | `markdown`           | `md`                              |
| Web      | TSX             | `tsx`                | —                                 |
| Web      | TypeScript      | `typescript`         | `ts`, `cts`, `mts`                |
| Web      | YAML            | `yaml`               | `yml`                             |
| Editor   | Bash            | `bash`               | `sh`, `shell`, `zsh`              |
| Editor   | Vim script      | `viml`               | `vim`, `vimscript`                |
| Language | Fortran (fixed) | `fortran-fixed-form` | `f`, `for`, `f77`                 |
| Language | Fortran (free)  | `fortran-free-form`  | `f90`, `f95`, `f03`, `f08`, `f18` |
| Language | Go              | `go`                 | —                                 |
| Language | Julia           | `julia`              | `jl`                              |
| Language | Lua             | `lua`                | —                                 |
| Language | MATLAB          | `matlab`             | —                                 |
| Language | Python          | `python`             | `py`                              |
| Language | R               | `r`                  | —                                 |
| Language | Rust            | `rust`               | `rs`                              |
| Language | SAS             | `sas`                | —                                 |
| Language | SQL             | `sql`                | —                                 |
| Language | Stata           | `stata`              | —                                 |
| Chain    | Cadence         | `cadence`            | `cdc`                             |
| Chain    | Cairo           | `cairo`              | —                                 |
| Chain    | Clarity         | `clarity`            | —                                 |
| Chain    | Move            | `move`               | —                                 |
| Chain    | Solidity        | `solidity`           | —                                 |
| Chain    | Vyper           | `vyper`              | `vy`                              |
| Shader   | GLSL            | `glsl`               | —                                 |
| Shader   | HLSL            | `hlsl`               | —                                 |
| Bytecode | WASM            | `wasm`               | —                                 |
| Bytecode | WIT             | `wit`                | —                                 |
| Config   | CMake           | `cmake`              | —                                 |
| Config   | diff            | `diff`               | —                                 |
| Config   | Dockerfile      | `dockerfile`         | `docker`                          |
| Config   | dotenv          | `dotenv`             | —                                 |
| Config   | HCL             | `hcl`                | —                                 |
| Config   | Just            | `just`               | `justfile`                        |
| Config   | Make            | `make`               | `makefile`                        |
| Config   | Nix             | `nix`                | —                                 |
| Config   | regexp          | `regexp`             | `regex`                           |
| Config   | ssh-config      | `ssh-config`         | —                                 |
| Config   | systemd         | `systemd`            | —                                 |
| Config   | Terraform       | `terraform`          | `tf`, `tfvars`                    |
| Config   | TOML            | `toml`               | —                                 |

Missing your language? [Open an issue](https://github.com/felixnorden/mdv/issues/new?title=Syntax%20highlighting%20request)
and name the fence you use.

## Configure

Every key has a default, so an empty `setup{}` is a complete configuration: theme
mode follows the system, text is 16px in a 1024px frame, exports are A4 PDF with
the header on, remote images are allowed, and logging is `warn`.

The full table — setup path, Vim variable, admitted values, default — lives in
[`packages/editor/README.md`](packages/editor/README.md#configure). The theme
keys are the ones most people touch:

| Key                | Values                                                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `theme.mode`       | `system` (default), `light`, `dark`                                                                                                            |
| `theme.page_light` | `mdv-light`, `catppuccin-latte`, `corporate`, `garden`                                                                                         |
| `theme.page_dark`  | `mdv-dark`, `catppuccin-frappe`, `catppuccin-macchiato`, `catppuccin-mocha`, `dim`, `dracula`                                                  |
| `theme.code_light` | `github-light`, `github-light-default`, `github-light-high-contrast`, `light-plus`                                                             |
| `theme.code_dark`  | `catppuccin-frappe`, `catppuccin-macchiato`, `catppuccin-mocha`, `dark-plus`, `github-dark-default`, `github-dark-high-contrast`, `slack-dark` |
| `theme.print`      | `light` (default), `dark` — export only                                                                                                        |

A name is refused when it is not in its own scheme: `catppuccin-latte` is a
light page theme, so setting it as `page_dark` warns once and behaves as absent.

## Build from source

Needed only when you change the renderer, the page, or an adapter. Bun 1.4+ and
Node 22.20+ (`.nvmrc` pins Node; it runs Vitest and the install patch).

```sh
git clone https://github.com/felixnorden/mdv
cd mdv
bun install
bun run build:server
```

That writes two gitignored paths:

```txt
bin/mdv-<os>-<arch>[.exe]   # the compiled server, a Bun binary
bin/client/                 # the page, built by Vite
```

`build:server` rebuilds the client only when a source file is newer than
`dist/client/index.html`, so a stale page cannot ship.

`./install.sh` does the same thing for a plugin manager, and it downloads a
release tarball first. Force the local build instead:

```sh
MDV_BUILD_FROM_SOURCE=1 ./install.sh
```

Useful variables:

| Variable                | Effect                                                  |
| ----------------------- | ------------------------------------------------------- |
| `MDV_BUILD_FROM_SOURCE` | `1` skips the download and builds from the checkout     |
| `MDV_INSTALL_DIR`       | Where the binary and `client/` land                     |
| `MDV_VERSION`           | Download a specific release instead of the latest       |
| `MDV_TARGET`            | `bun-linux-arm64` and friends: cross-compile one target |
| `MDV_ARCHIVE_DIR`       | Also write `mdv-<os>-<arch>.tar.gz` plus `.sha256`      |

Pushing a `v*` tag runs `.github/workflows/release.yml`: it builds five
artifacts — `darwin-arm64`, `darwin-x64`, `linux-arm64`, `linux-x64`,
`win32-x64` — verifies the checksums, runs the Linux binary once, and attaches
everything to a GitHub Release.

## Development

Two processes, one origin:

```sh
bun run dev         # the app, watching, on the dev-only port 4317
bun run dev:client  # Vite, proxying /ws and /local to 4317
```

Open Vite's URL and edit `fixtures/kitchen-sink.md`.

```sh
bun run check              # types, lint, format, unit tests
bun run check:a11y         # needs Chromium: axe, contrast, focus, scroll
bun run editor:conformance # replays the recorded adapter cases in both editors
bun run bench:browser      # paint budgets against the stored baseline
bun run check:bundle       # the page's gzip budget
```

`banner:record` renders the README in light and dark mode, splits the frames on
a diagonal, scrolls both to the Commands heading, and writes
`docs/assets/readme-preview.gif`. It needs Chromium, `ffmpeg`, and ImageMagick.
Re-run it after the README's opening sections change.

Unit tests run on Node through Vitest because they use `layer()` from
`@effect/vitest`, which `bun:test` does not provide. Bun runs the app.

Generators own the committed files they write; do not edit those by hand:

```sh
bun run fixtures:generate  # large Markdown fixtures
bun run themes:generate    # theme sheets and the offerable theme list
bun run config:generate    # the Lua and Vim configuration tables
bun run frames:generate    # editor wire frames and both codecs
```

## Layout

```txt
plugin/, lua/            # the Neovim plugin: the repository root is installable
install.sh               # download the server, or build from the checkout
bin/                     # the server and the page, gitignored
packages/
├─ core/                 # renderer, document session, protocol
├─ app/                  # CLI, file watch, server, React page
└─ editor/
   ├─ vim/               # the Vim adapter
   ├─ src/               # adapter checks and the install tests
   └─ tests/             # recorded editor cases
```

## Project notes

- Versions live in the root `catalog`; packages use `"catalog:"`. Bump `effect`
  together with `@effect/vitest`, and `@effect/tsgo` with `typescript`.
- `bun install` patches `tsc` and `oxlint` for Effect diagnostics. Run it at the
  root only; every package shares one TypeScript binary.
- Read `node_modules/effect/AGENTS.md` before writing Effect code, and
  `design.md` before changing the page.
- `.agents/` is gitignored: `bun run skills:check`, then `bun run skills:sync`.

## License

MIT.
