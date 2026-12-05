#!/bin/sh
# Installs the editor server into the plugin's bin directory.
#
#   bin/mdv-<os>-<arch>[.exe]
#   bin/client/
#
# Download first: the release publishes one tarball per platform, with a
# .sha256 beside it, so a consumer needs neither Bun nor a compiler. A repeat
# run fetches only the .sha256: a matching bin/.mdv-sha256 ends it, and the
# tarball comes from the cache when one exists. Build from a checkout when the
# download cannot happen, or when MDV_BUILD_FROM_SOURCE=1 says to (a developer's
# tree must not be shadowed by the last release).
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

# An empty MDV_CACHE_DIR disables the cache; an unset one picks the platform
# cache directory. The installed digest lives in the install directory, so a
# repeat run stops before it looks at the cache.
if [ "${MDV_CACHE_DIR+x}" = x ]; then
  cache_dir=$MDV_CACHE_DIR
elif [ -n "${HOME:-}" ]; then
  if [ "$os" = darwin ]; then
    cache_dir=$HOME/Library/Caches/mdv
  else
    cache_dir=${XDG_CACHE_HOME:-$HOME/.cache}/mdv
  fi
else
  cache_dir=
fi
stamp_file=$install_dir/.mdv-sha256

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

cache_entry() {
  [ -n "$cache_dir" ] || return 1
  [ -n "${1:-}" ] || return 1
  printf '%s/%s/%s' "$cache_dir" "$1" "$asset"
}

cache_store() {
  entry=$(cache_entry "$expected") || return 0
  mkdir -p "$(dirname -- "$entry")" 2>/dev/null || return 0
  cp "$tmp/$asset" "$entry.tmp.$$" 2>/dev/null || {
    rm -f "$entry.tmp.$$"
    return 0
  }
  mv "$entry.tmp.$$" "$entry" 2>/dev/null || rm -f "$entry.tmp.$$"
  return 0
}

installed_current() {
  [ -f "$install_dir/$name" ] || return 1
  [ -d "$install_dir/client" ] || return 1
  [ -f "$stamp_file" ] || return 1
  [ "$(awk 'NR == 1 {print $1}' "$stamp_file")" = "$1" ]
}

install_archive() {
  rm -rf "$tmp/extract"
  mkdir -p "$tmp/extract"
  tar -xzf "$1" -C "$tmp/extract" || return 1
  [ -f "$tmp/extract/$name" ] || return 1
  [ -d "$tmp/extract/client" ] || return 1

  mkdir -p "$install_dir"
  # Stage the binary and rename it. Overwriting an executable in place can leave
  # macOS's code-signing cache pointing at the old contents, and the next launch
  # is killed before it runs.
  staged_server=$install_dir/$name.tmp.$$
  cp "$tmp/extract/$name" "$staged_server" || {
    rm -f "$staged_server"
    return 1
  }
  chmod +x "$staged_server" 2>/dev/null || true
  mv -f "$staged_server" "$install_dir/$name" || {
    rm -f "$staged_server"
    return 1
  }
  rm -rf "$install_dir/client"
  cp -R "$tmp/extract/client" "$install_dir/client" || return 1
  printf '%s\n' "$expected" > "$stamp_file" || return 1

  printf 'server: %s\n' "$install_dir/$name"
  printf 'client: %s\n' "$install_dir/client"
}

install_download() {
  base=$(release_base)

  fetch "$base/$asset.sha256" "$tmp/$asset.sha256" || return 1
  expected=$(awk 'NR == 1 {print $1}' "$tmp/$asset.sha256")
  [ -n "$expected" ] || return 1

  if installed_current "$expected"; then
    note "already current; no download needed"
    return 0
  fi

  cached=$(cache_entry "$expected") || cached=
  if [ -n "$cached" ] && [ -f "$cached" ]; then
    actual=$(digest "$cached") || actual=
    if [ "$actual" = "$expected" ] && install_archive "$cached"; then
      note "used the cached $asset"
      return 0
    fi
    rm -f "$cached"
  fi

  printf 'downloading %s from %s…\n' "$asset" "$base"
  fetch "$base/$asset" "$tmp/$asset" || return 1
  actual=$(digest "$tmp/$asset") || return 1
  if [ "$expected" != "$actual" ]; then
    note "checksum mismatch for $asset; not installing the download"
    return 1
  fi

  cache_store
  install_archive "$tmp/$asset"
}

if [ "${MDV_BUILD_FROM_SOURCE:-}" = "1" ]; then
  build_from_source
fi

if install_download; then
  exit 0
fi

# The release check failed, but a server from an earlier run still works.
if [ -f "$stamp_file" ] && [ -f "$install_dir/$name" ] && [ -d "$install_dir/client" ]; then
  note "no usable download; keeping the installed server"
  exit 0
fi

note "no usable download; building from source instead"
build_from_source
