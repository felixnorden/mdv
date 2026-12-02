#!/bin/sh
# Installs the editor server into the plugin's bin directory.
#
#   bin/mdv-<os>-<arch>[.exe]
#   bin/client/
#
# Download first: the release publishes one tarball per platform, with a
# .sha256 beside it, so a consumer needs neither Bun nor a compiler. Build from
# a checkout when the download cannot happen, or when MDV_BUILD_FROM_SOURCE=1
# says to (a developer's tree must not be shadowed by the last release).
set -eu

plugin_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# The repository root is the plugin root: `plugin/`, `lua/`, and this script.
root=$plugin_dir
install_dir=${MDV_INSTALL_DIR:-"$root/bin"}
repo=${MDV_REPO:-felixnorden/mdv}

fail() {
  printf 'markdown-viewer install: %s\n' "$*" >&2
  exit 1
}

note() {
  printf 'markdown-viewer install: %s\n' "$*" >&2
}

case "$(uname -s)" in
  Darwin) os=darwin ;;
  Linux) os=linux ;;
  MINGW* | MSYS* | CYGWIN*) os=win32 ;;
  *) fail "unsupported operating system: $(uname -s)" ;;
esac

case "$(uname -m)" in
  arm64 | aarch64) arch=arm64 ;;
  x86_64 | amd64) arch=x64 ;;
  *) fail "unsupported architecture: $(uname -m)" ;;
esac

suffix=
[ "$os" = win32 ] && suffix=.exe
name="mdv-$os-$arch$suffix"
asset="mdv-$os-$arch.tar.gz"

release_base() {
  if [ -n "${MDV_RELEASE_BASE_URL:-}" ]; then
    printf '%s' "${MDV_RELEASE_BASE_URL%/}"
  elif [ -n "${MDV_VERSION:-}" ]; then
    printf 'https://github.com/%s/releases/download/v%s' "$repo" "$(printf '%s' "$MDV_VERSION" | sed 's/^v//')"
  else
    printf 'https://github.com/%s/releases/latest/download' "$repo"
  fi
}

fetch() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$1" -o "$2"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$2" "$1"
  else
    return 1
  fi
}

digest() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    return 1
  fi
}

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM

build_from_source() {
  [ -f "$root/packages/app/src/main.ts" ] ||
    fail "no download for $os-$arch and no checkout at $root. Install Bun (https://bun.sh) and use a checkout, point MDV_RELEASE_BASE_URL at a release directory, or set vim.g.markdown_viewer_server to an existing binary."
  command -v bun >/dev/null 2>&1 ||
    fail "no download for $os-$arch and Bun is not on PATH. Install Bun from https://bun.sh, or set vim.g.markdown_viewer_server (or MDV_SERVER) to an existing binary."

  if [ ! -d "$root/node_modules" ]; then
    printf 'installing dependencies…\n'
    (cd "$root" && bun install --frozen-lockfile)
  fi
  exec bun "$root/scripts/build-editor-server.ts"
}

install_download() {
  base=$(release_base)
  printf 'downloading %s from %s…\n' "$asset" "$base"
  fetch "$base/$asset" "$tmp/$asset" || return 1
  fetch "$base/$asset.sha256" "$tmp/$asset.sha256" || return 1

  expected=$(awk 'NR == 1 {print $1}' "$tmp/$asset.sha256")
  actual=$(digest "$tmp/$asset") || return 1
  [ -n "$expected" ] || return 1
  if [ "$expected" != "$actual" ]; then
    note "checksum mismatch for $asset; not installing the download"
    return 1
  fi

  mkdir -p "$tmp/extract"
  tar -xzf "$tmp/$asset" -C "$tmp/extract" || return 1
  [ -f "$tmp/extract/$name" ] || return 1
  [ -d "$tmp/extract/client" ] || return 1

  mkdir -p "$install_dir"
  cp "$tmp/extract/$name" "$install_dir/$name"
  rm -rf "$install_dir/client"
  cp -R "$tmp/extract/client" "$install_dir/client"
  chmod +x "$install_dir/$name" 2>/dev/null || true

  printf 'server: %s\n' "$install_dir/$name"
  printf 'client: %s\n' "$install_dir/client"
}

if [ "${MDV_BUILD_FROM_SOURCE:-}" = "1" ]; then
  build_from_source
fi

if install_download; then
  exit 0
fi

note "no usable download; building from source instead"
build_from_source
