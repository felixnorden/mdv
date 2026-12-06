# mdv

<p align="center">
  <img src="docs/assets/readme-preview.gif" alt="The mdv preview rendering this README, split on a diagonal: light mode in the top-left half, dark mode in the bottom-right half, scrolled to the Commands table." width="880">
</p>

Markdown preview for Neovim and Vim. The editor sends the buffer over a local
socket. A browser page on a loopback port renders it. The buffer stays on the
machine.

The renderer is a TypeScript package, the page is React, and the editor adapters
are Lua and Vimscript. Effect and Bun build the app.

## What it does

- One loopback port serves the page. No script, stylesheet, or font comes from a
  CDN, and the buffer stays on the machine.
- Only changed blocks are patched. An edit in a 1 MB document repaints in 49 ms
  p95, and the page keeps its scroll position.
- Edits reach the page on save and on insert leave. The page follows the cursor
  in `middle`, `top`, or `relative` mode; a manual scroll pauses placement until
  the next cursor move.
- GFM tables and task lists, footnotes, definition lists, emoji, image sizes,
  KaTeX math, front matter, and eleven Mermaid diagram types render. 47 code
  languages [get syntax highlighting](#syntax-highlighting).
- Page and code themes move independently: `mdv` light and dark, Catppuccin,
  Dracula, GitHub, and daisyUI presets. A separate print theme applies to
  export.
- `:MarkdownExport` writes a PDF or one self-contained HTML file, with page
  size, margins, TOC, header, and footer.
- Optional Discord mention expansion. See [Discord mentions](docs/mentions/discord.md) for setup, scopes, and permissions.

The familiar `g:mkdp_*` keys and `<Plug>` maps still resolve, so a move from
markdown-preview.nvim takes one `Plug` line.

## Install

Requirements: Neovim 0.10+ or Vim 8.2+ built with `+channel`, `+job`, and
`+timers`. Nothing else is required. The install hook downloads a compiled
server for your platform, so Neovim and Vim users need no Node, Bun, or npm.

Artifacts exist for macOS and Linux (arm64, x64) and Windows (x64).

lazy.nvim runs `build.lua` when the spec has no `build`. It finds a POSIX shell,
including Git for Windows, so the hook also works from a Windows GUI. vim-plug
and packer run `./install.sh` from their `do` or `run` hook; if that fails, run
`:MarkdownViewerInstall` once after the plugin loads.

### lazy.nvim, LazyVim

Add this to `lua/plugins/markdown.lua`:

```lua
return {
  {
    "felixnorden/mdv",
    version = "*", -- newest release tag; pin "v0.4.3" instead if you prefer
    cmd = {
      "MarkdownPreview",
      "MarkdownExport",
      "MarkdownViewerInstall",
      "MarkdownViewerHealth",
    },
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
{ dir = "~/development/markdown-viewer", ... }
```

### vim-plug, Neovim

```vim
call plug#begin()
Plug 'felixnorden/mdv', { 'do': './install.sh', 'tag': 'v0.4.3' }
call plug#end()

lua << EOF
require("markdown_viewer").setup({
  theme = { page_dark = "catppuccin-mocha" },
})
EOF
```

### vim-plug, Vim

Vim has no `setup{}`. The same settings arrive as variables, set before the
plugin loads. The Vim adapter is in `packages/editor/vim`, so it installs from a
checkout rather than from the plugin root:

```vim
let g:markdown_viewer_theme_page_dark = 'catppuccin-mocha'

call plug#begin()
Plug '~/development/markdown-viewer/packages/editor/vim', { 'do': './install.sh' }
call plug#end()
```

### Vim packages and other managers

`pack/*/start` needs no command. An `opt` package needs `packadd mdv`. Set any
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
server is missing, the fix line names the next step. Run `:MarkdownViewerInstall`
to download it without restarting.

## Commands

| Command                  | Does                                                    |
| ------------------------ | ------------------------------------------------------- |
| `:MarkdownPreview`       | Open the preview, or refresh it with the current buffer |
| `:MarkdownPreviewToggle` | Open or close the preview                               |
| `:MarkdownPreviewStop`   | Close the preview                                       |
| `:MarkdownExport [path]` | Write a PDF or HTML file, then open it                  |
| `:MarkdownExportStop`    | Cancel a running export                                 |
| `:MarkdownViewerHealth`  | Print the health report                                 |
| `:MarkdownViewerInstall` | Download or refresh the preview server                  |

The preview and export commands are buffer-local in a configured filetype
(`markdown` by default) and exist globally only when
`preview.command_for_global` is on. Health and install are global. No mappings
ship. The preview and export commands also have a `<Plug>` map:

```lua
vim.keymap.set("n", "<leader>cp", "<Plug>(MarkdownPreviewToggle)")
```

## Syntax highlighting

Fenced code is highlighted for 47 languages. Anything else renders as plain
text.

| Language        | Fence                | Aliases                           |
| --------------- | -------------------- | --------------------------------- |
| Bash            | `bash`               | `sh`, `shell`, `zsh`              |
| Cadence         | `cadence`            | `cdc`                             |
| Cairo           | `cairo`              |                                   |
| Clarity         | `clarity`            |                                   |
| CMake           | `cmake`              |                                   |
| CSS             | `css`                |                                   |
| diff            | `diff`               |                                   |
| Dockerfile      | `dockerfile`         | `docker`                          |
| dotenv          | `dotenv`             |                                   |
| Fortran (fixed) | `fortran-fixed-form` | `f`, `for`, `f77`                 |
| Fortran (free)  | `fortran-free-form`  | `f90`, `f95`, `f03`, `f08`, `f18` |
| GLSL            | `glsl`               |                                   |
| Go              | `go`                 |                                   |
| HCL             | `hcl`                |                                   |
| HLSL            | `hlsl`               |                                   |
| HTML            | `html`               |                                   |
| HTTP            | `http`               |                                   |
| JavaScript      | `javascript`         | `js`, `cjs`, `mjs`                |
| JSON            | `json`               |                                   |
| JSX             | `jsx`                |                                   |
| Julia           | `julia`              | `jl`                              |
| Just            | `just`               | `justfile`                        |
| Lua             | `lua`                |                                   |
| Make            | `make`               | `makefile`                        |
| Markdown        | `markdown`           | `md`                              |
| MATLAB          | `matlab`             |                                   |
| Move            | `move`               |                                   |
| Nix             | `nix`                |                                   |
| Python          | `python`             | `py`                              |
| R               | `r`                  |                                   |
| regexp          | `regexp`             | `regex`                           |
| Rust            | `rust`               | `rs`                              |
| SAS             | `sas`                |                                   |
| Solidity        | `solidity`           |                                   |
| SQL             | `sql`                |                                   |
| ssh-config      | `ssh-config`         |                                   |
| Stata           | `stata`              |                                   |
| systemd         | `systemd`            |                                   |
| Terraform       | `terraform`          | `tf`, `tfvars`                    |
| TOML            | `toml`               |                                   |
| TSX             | `tsx`                |                                   |
| TypeScript      | `typescript`         | `ts`, `cts`, `mts`                |
| Vim script      | `viml`               | `vim`, `vimscript`                |
| Vyper           | `vyper`              | `vy`                              |
| WASM            | `wasm`               |                                   |
| WIT             | `wit`                |                                   |
| YAML            | `yaml`               | `yml`                             |

Missing your language? [Open an issue](https://github.com/felixnorden/mdv/issues/new?title=Syntax%20highlighting%20request)
and name the fence you use.

## Configure

Every key has a default. An empty `setup{}` is a complete configuration: theme
mode follows the system, text is 16px in a 1024px frame, exports are A4 PDF with
the header on, remote images are allowed, and logging is `warn`.

The full table (setup path, Vim variable, admitted values, default) is in
[`packages/editor/README.md`](packages/editor/README.md#configure). The theme
keys are the ones most people change:

| Key                | Values                                                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `theme.mode`       | `system` (default), `light`, `dark`                                                                                                            |
| `theme.page_light` | `mdv-light`, `catppuccin-latte`, `corporate`, `garden`                                                                                         |
| `theme.page_dark`  | `mdv-dark`, `catppuccin-frappe`, `catppuccin-macchiato`, `catppuccin-mocha`, `dim`, `dracula`                                                  |
| `theme.code_light` | `github-light`, `github-light-default`, `github-light-high-contrast`, `light-plus`                                                             |
| `theme.code_dark`  | `catppuccin-frappe`, `catppuccin-macchiato`, `catppuccin-mocha`, `dark-plus`, `github-dark-default`, `github-dark-high-contrast`, `slack-dark` |
| `theme.print`      | `light` (default), `dark` (export only)                                                                                                        |

A name is refused when it is not in its own scheme: `catppuccin-latte` is a
light page theme, so setting it as `page_dark` warns once and behaves as absent.

## Build from source

Needed only when you change the renderer, the page, or an adapter. Bun 1.4+ and
Node 26+ (`.nvmrc` pins Node 26.14.0; it runs Vitest and the install patch).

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

`./install.sh` does the same thing for a plugin manager. It downloads a release
tarball first. Force the local build instead:

```sh
MDV_BUILD_FROM_SOURCE=1 ./install.sh
```

Useful variables:

| Variable                | Effect                                                  |
| ----------------------- | ------------------------------------------------------- |
| `MDV_BUILD_FROM_SOURCE` | `1` skips the download and builds from the checkout     |
| `MDV_CACHE_DIR`         | Tarball cache; an empty value disables it               |
| `MDV_INSTALL_DIR`       | Where the binary and `client/` land                     |
| `MDV_VERSION`           | Download a specific release instead of the latest       |
| `MDV_TARGET`            | `bun-linux-arm64` and similar: cross-compile one target |
| `MDV_ARCHIVE_DIR`       | Also write `mdv-<os>-<arch>.tar.gz` plus `.sha256`      |

A repeat run fetches only the release checksum. The installed digest is kept in
`bin/.mdv-sha256`; when the fresh checksum matches it, the hook stops. The
tarball is cached under the platform cache directory (`~/Library/Caches/mdv` on
macOS, `~/.cache/mdv` elsewhere), so a fresh checkout reuses it. Set
`MDV_CACHE_DIR` to move the cache, or set it to an empty value to disable it.
When the checksum cannot be fetched, an installed server stays in place.

Pushing a `v*` tag runs `.github/workflows/release.yml`. It runs the test gate,
builds five artifacts (`darwin-arm64`, `darwin-x64`, `linux-arm64`, `linux-x64`,
`win32-x64`), renders a code fence with the Linux binary, verifies the
checksums, and attaches everything to a GitHub Release.

## Development

Run two processes against one origin:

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
bun run check:mapping      # the effect-ui scope register parses and resolves
bun run measure:arms       # needs Chromium: measures the bench schedule on one fixture
bun run verdict:arms       # turns the runs into bench/arms-summary.json
bun run calibration:report # writes docs/effect-ui/calibration.md; refuses an unsigned cap
```

The effect-ui measurement writes raw runs to the gitignored `packages/app/bench/arms/` and keeps
its committed records under `docs/effect-ui/`. It adds no CI job. A full calibration is 258 windows
per fixture, so pass `--fixtures=` and `--iterations=` for a quick run.

`banner:record` renders the README in light and dark mode, splits the frames on
a diagonal, scrolls both to the Commands heading, and writes
`docs/assets/readme-preview.gif`. It needs Chromium, `ffmpeg`, and ImageMagick.
Re-run it after the README's opening sections change.

Unit tests run on Node through Vitest because they use `layer()` from
`@effect/vitest`, which `bun:test` does not provide. Bun runs the app.

Generators own the committed files they write. Do not edit them by hand:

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

- Versions live in the root `catalog`. Packages use `"catalog:"`. Bump `effect`
  together with `@effect/vitest`, and `@effect/tsgo` with `typescript`.
- `bun install` patches `tsc` and `oxlint` for Effect diagnostics. Run it at the
  root only. Every package shares one TypeScript binary.
- Read `node_modules/effect/AGENTS.md` before writing Effect code, and
  `design.md` before changing the page.
- `.agents/` is gitignored. Run `bun run skills:check`, and
  `bun run skills:sync` when it fails.

## License

MIT.
