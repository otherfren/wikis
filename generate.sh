#!/bin/sh
# ./generate.sh [config.toml] [site/index.html]
set -e
config=$(realpath "${1:-$(dirname "$0")/config.toml}")
out=$(realpath "${2:-$(dirname "$0")/site/index.html}")
cd "$(dirname "$0")"
exec cargo run -q --release -- "$config" "$out"
