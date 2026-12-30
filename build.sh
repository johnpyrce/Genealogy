#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"

case "$#" in
  0) exec uv run python -m scripts.website build ;;
  1)
    case "$1" in
      --serve) exec uv run python -m scripts.website preview ;;
      --publish-visitors)
        uv run python -m scripts.visitor_access validate data/email.csv
        uv run python -m scripts.website build
        printf 'Replacing the production visitor list from data/email.csv. Removed visitors lose access.\n'
        exec uv run python -m scripts.visitor_access --env-file .env.visitor-access import data/email.csv
        ;;
    esac
    ;;
esac

printf 'Usage: %s [--serve | --publish-visitors]\n' "$0" >&2
exit 2
