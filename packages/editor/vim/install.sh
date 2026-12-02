#!/bin/sh
set -eu
adapter_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# The build hook is the repository's, but a Vim adapter installed on its own
# keeps its binary beside itself, which is where discovery looks first.
MDV_INSTALL_DIR="${MDV_INSTALL_DIR:-$adapter_dir/bin}" exec "$adapter_dir/../../../install.sh" "$@"
