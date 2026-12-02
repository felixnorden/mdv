#!/bin/sh
# Builds the editor server into packages/editor/bin from this checkout.
#
#   packages/editor/bin/mdv-<os>-<arch>
#   packages/editor/bin/client/
#
# Bun is required: the server is a Bun-compiled binary, and the workspace's
# catalog versions only Bun resolves. A machine that already has a binary skips
# this script entirely (set vim.g.markdown_viewer_server or MDV_SERVER).
set -eu

plugin_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
root=$(CDPATH= cd -- "$plugin_dir/../.." && pwd)

fail() {
  printf 'markdown-viewer install: %s\n' "$*" >&2
  exit 1
}

[ -f "$root/packages/app/src/main.ts" ] ||
  fail "no checkout at $root. This script builds from source; point the plugin at the repository."

command -v bun >/dev/null 2>&1 ||
  fail "Bun is required to build the server and is not on PATH. Install it from https://bun.sh, then run this hook again. If you already have a built binary, set vim.g.markdown_viewer_server (or MDV_SERVER) to its path instead."

# The build reads Vite and Effect from the workspace, so a fresh clone needs its
# dependencies first. A warm checkout keeps its lockfile as the source of truth.
if [ ! -d "$root/node_modules" ]; then
  printf 'installing dependencies…\n'
  (cd "$root" && bun install --frozen-lockfile)
fi

exec bun "$root/scripts/build-editor-server.ts"
