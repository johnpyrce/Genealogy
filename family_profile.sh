#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

usage() {
  cat <<EOF
Usage: $0 [-d | --desktop | -b | --browser] [--gedcom] [GEDCOM ...]
  -d, --desktop     Open Family Profile.app (default).
  -b, --browser     Build and open the HTML profile in your default browser.
                    Accepts --output PATH to set the HTML destination.
  -h, --help        Show this help.
EOF
}

mode=desktop
profile_args=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    -d|--desktop) mode=desktop ;;
    -b|--browser) mode=browser ;;
    -h|--help) usage; exit 0 ;;
    --) profile_args+=("$@"); break ;;
    *) profile_args+=("$1") ;;
  esac
  shift
done

if [ "$mode" = browser ]; then
  exec uv run python -m scripts.build_family_profile --open "${profile_args[@]}"
fi

# The desktop app accepts absolute GEDCOM paths as positional arguments.
files=()
set -- "${profile_args[@]}"
while [ "$#" -gt 0 ]; do
  file=$1
  case "$1" in
    --gedcom)
      shift
      case "${1:-}" in
        ''|-*) printf '%s\n' '--gedcom requires at least one GEDCOM path.' >&2; exit 2 ;;
      esac
      file=$1
      ;;
    --gedcom=) printf '%s\n' '--gedcom requires at least one GEDCOM path.' >&2; exit 2 ;;
    --gedcom=*) file=${1#--gedcom=} ;;
    --) shift; break ;;
    --output|--output=*) printf '%s\n' '--output requires --browser.' >&2; exit 2 ;;
    -*) printf 'Unknown desktop option: %s\n' "$1" >&2; exit 2 ;;
  esac
  files+=("$file")
  shift
done
files+=("$@")

app="$PWD/artifacts/desktop/Family Profile.app"
if [ ! -x "$app/Contents/MacOS/Family Profile" ]; then
  printf '%s\n' 'Build Family Profile.app before launching desktop mode:' \
    '  uv run --no-managed-python --python 3.13 --script apps/family-profile/setup.py py2app' >&2
  exit 1
fi

if [ "${#files[@]}" -eq 0 ]; then
  exec open -a "$app"
fi

for index in "${!files[@]}"; do
  case "${files[index]}" in
    /*) ;;
    *) files[index]="$PWD/${files[index]}" ;;
  esac
done
exec open -n -a "$app" --args "${files[@]}"
