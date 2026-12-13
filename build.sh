#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"

if [ "$#" -eq 0 ]; then
  exec uv run python -m scripts.website build
fi
if [ "$#" -eq 1 ] && [ "$1" = "--serve" ]; then
  exec uv run python -m scripts.website preview
fi

printf 'Usage: %s [--serve]\n' "$0" >&2
exit 2
