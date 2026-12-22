#!/bin/bash
# Explicit per-user setup. No system-wide installation or browser launch.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
if [[ "$(uname -s)" != Darwin ]]; then echo "Run on macOS." >&2; exit 1; fi
host=local.goldeneye.link
dest="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
manifest="$dest/$host.json"
if [[ "${1:-}" == "--remove" ]]; then
  if [[ -f "$manifest" ]] && [[ "$(plutil -extract name raw "$manifest")" == "$host" ]]; then
    rm "$manifest"
    echo "Removed GoldenEye Chrome registration."
  fi
  exit 0
fi
app="${1:?Pass the permanent path to GoldenEye.app}"
helper="$(cd "$app/Contents/Helpers" && pwd)/ChromeLink"
if [[ ! -x "$helper" ]]; then echo "Build the app first." >&2; exit 1; fi
if [[ -e "$manifest" ]]; then echo "Registration already exists. Use --remove first to change paths." >&2; exit 1; fi
umask 077
mkdir -p "$dest"
temp="$(mktemp "$dest/.goldeneye.XXXXXX")"
trap 'rm -f "$temp"' EXIT
plutil -create xml1 "$temp"
plutil -insert name -string "$host" "$temp"
plutil -insert description -string 'GoldenEye local Chrome link' "$temp"
plutil -insert type -string stdio "$temp"
plutil -insert path -string "$helper" "$temp"
plutil -insert allowed_origins -array "$temp"
plutil -insert allowed_origins.0 -string "chrome-extension://$(cat "$here/extension-id")/" "$temp"
plutil -convert json "$temp"
ln "$temp" "$manifest"
echo "Registered $manifest"
