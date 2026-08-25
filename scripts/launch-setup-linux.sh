#!/usr/bin/env sh
set -eu

scripts_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
export PATH="$HOME/.local/bin:${PATH:-}"

if ! command -v usql >/dev/null 2>&1 && [ ! -x "$HOME/.local/bin/usql" ]; then
  printf '%s\n' 'usql was not found. Installing the verified platform release...'
  "$scripts_dir/install-linux.sh"
fi

node "$scripts_dir/ensure-ui.mjs"
exec node "$scripts_dir/tui/manager.mjs"
