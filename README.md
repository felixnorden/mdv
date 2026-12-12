<p align="center">
  <img src="docs/assets/brand/hero-banner.png" alt="mdv: a two-tone mark cut on the diagonal, and one screen of the preview page rendering a Markdown document with a highlighted code fence and a table." width="1200">
</p>

Markdown preview for Neovim and Vim. The editor sends the buffer over a local
socket. A browser page on a loopback port renders it. The buffer stays on the
machine.

The server speaks a documented JSON protocol, so another editor is a client, not
a fork. See [the editor protocol](docs/editor-protocol.md).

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

<p align="center">
  <img src="docs/assets/readme-preview.gif" alt="The mdv preview rendering this README, split on a diagonal: light mode in the top-left half, dark mode in the bottom-right half, scrolled to the Commands table." width="880">
</p>

- Optional Discord mention expansion. See [Discord mentions](docs/mentions/discord.md) for setup, scopes, and permissions.

The familiar `g:mkdp_*` keys and `<Plug>` maps still resolve, so a move from
markdown-preview.nvim takes one `Plug` line.

## Install

Requirements: Neovim 0.10+ or Vim 8.2+ built with `+channel`, `+job`, and
`+timers`. Nothing else is required. The install hook downloads a compiled
server for your platform, so Neovim and Vim users need no Node, Bun, or npm.

Artifacts exist for macOS and Linux (arm64, x64) and Windows (x64).

Quickstart from a checkout:

```sh
git clone https://github.com/felixnorden/mdv
cd mdv
./install.sh
```

Then open a Markdown file and run `:MarkdownPreview`.

[`packages/editor/README.md`](packages/editor/README.md#install) holds the manager
specs: lazy.nvim and LazyVim, vim-plug for Neovim and for Vim, and the Vim
package layout.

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

The full table (setup path, Vim variable, admitted values, default) and the
theme names for both schemes are in
[`packages/editor/README.md`](packages/editor/README.md#configure). A name is
refused when it is not in its own scheme: `catppuccin-latte` is a light page
theme, so setting it as `page_dark` warns once and behaves as absent.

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

The install hook, its environment variables, the release workflow, and server
discovery are documented in
[`packages/editor/README.md`](packages/editor/README.md).

## Development

Run two processes against one origin:

```sh
bun run dev         # the app, watching, on the dev-only port 4317
bun run dev:client  # Vite, proxying /rpc and /local to 4317
```

Open Vite's URL and edit `fixtures/kitchen-sink.md`.

```sh
bun run check              # types, lint, format, design, brand, unit tests
bun run check:a11y         # needs Chromium: axe, contrast, focus, scroll
bun run check:page         # needs Chromium: the page's own suite, smoke and every example
bun run editor:conformance # replays the recorded adapter cases in both editors
bun run check:bundle       # the page's gzip budget
bun run measure:arms       # needs Chromium: measures the regression schedule on one fixture
```

The effect-ui measurement writes raw runs to the gitignored `packages/app/bench/arms/` and keeps
its committed records under `docs/effect-ui/`. It adds no CI job. A full run is 85 windows per
fixture, so pass `--fixtures=` and `--iterations=` for a quick one.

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
bun run brand:build        # the brand assets and the page favicon (Chromium)
```

[`docs/brand.md`](docs/brand.md) is the rule for those assets: the roles the
brand draws with, the mark and wordmark geometry, and how each file is
regenerated.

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
