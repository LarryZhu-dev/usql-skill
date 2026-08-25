#!/usr/bin/env sh
set -eu
scripts_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

if ! command -v node >/dev/null; then
  if command -v apt-get >/dev/null; then sudo apt-get update && sudo apt-get install -y nodejs npm
  elif command -v dnf >/dev/null; then sudo dnf install -y nodejs npm
  elif command -v pacman >/dev/null; then sudo pacman -S --needed nodejs npm
  else echo 'Node.js is missing and no supported package manager was found. Install Node.js 20.17+ and rerun.' >&2; exit 1
  fi
fi
node -e 'const [M,m]=process.versions.node.split(".").map(Number);process.exit(((M===20&&m>=17)||(M===22&&m>=13)||(M===23&&m>=5)||M>=24)?0:1)' || {
  echo "A supported Node.js version (20.17+, 22.13+, 23.5+, or 24+) is required; found $(node --version)." >&2
  exit 1
}

if ! command -v usql >/dev/null; then
  arch="$(uname -m)"
  case "$arch" in
    x86_64|amd64) asset='usql_static-0.21.4-linux-amd64.tar.bz2'; expected='93537a7239737b3d0cd2f42b7a13766a455a40176be7c0896a3586cd698cf751' ;;
    aarch64|arm64) asset='usql_static-0.21.4-linux-arm64.tar.bz2'; expected='69cce9f81d95a855260437567453376e08539ca412305818d08cc4e17b9a42cb' ;;
    *) echo "unsupported Linux architecture: $arch" >&2; exit 1 ;;
  esac
  cache="$(mktemp -d "${TMPDIR:-/tmp}/use-usql-install.XXXXXX")"
  trap 'rm -rf "$cache"' EXIT HUP INT TERM
  curl -fL --retry 2 "https://github.com/xo/usql/releases/download/v0.21.4/$asset" -o "$cache/$asset"
  actual="$(sha256sum "$cache/$asset" | awk '{print $1}')"
  [ "$actual" = "$expected" ] || { echo "usql checksum mismatch: $actual" >&2; exit 1; }
  tar -xjf "$cache/$asset" -C "$cache"
  mkdir -p "$HOME/.local/bin"
  install -m 0755 "$cache/usql" "$HOME/.local/bin/usql"
  case ":${PATH:-}:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$HOME/.local/bin:${PATH:-}"; printf '%s\n' 'Add $HOME/.local/bin to PATH in your shell profile for future terminals.' ;; esac
fi

node "$scripts_dir/ensure-ui.mjs"
node "$scripts_dir/use-usql.mjs" doctor || true
printf '%s\n' 'use-usql is ready. Run node scripts/tui/manager.mjs to manage profiles.'
