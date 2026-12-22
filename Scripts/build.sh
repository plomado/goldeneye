#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Darwin ]]; then echo "Requires macOS 14+ with the Mac SDK and Apple Swift." >&2; exit 1; fi
export MACOSX_DEPLOYMENT_TARGET=14.0
mkdir -p build
work="$(mktemp -d "$PWD/build/work.XXXXXX")"
trap 'rm -rf "$work"' EXIT
app="$work/GoldenEye.app"
bin="$app/Contents/MacOS"
mkdir -p "$bin" "$app/Contents/Resources" "$app/Contents/Helpers"
cp Info.plist "$app/Contents/"
cp -R Rail "$app/Contents/Resources/"
id="$(cat Scripts/extension-id)"
xcrun clang -O2 -Wall -c Sources/Channel.c -o "$work/Channel.o"
xcrun clang -O2 -Wall -c Sources/Keys.c -o "$work/Keys.o"
xcrun clang -O2 -Wall -DRELAY -DEXTENSION_ID="\"$id\"" Sources/Channel.c -o "$app/Contents/Helpers/ChromeLink"
xcrun swiftc -swift-version 5 -O -import-objc-header Sources/Channel.h Sources/*.swift \
  "$work/Channel.o" "$work/Keys.o" -framework AppKit -framework ApplicationServices \
  -framework WebKit -framework Carbon -o "$bin/GoldenEye"
plutil -lint "$app/Contents/Info.plist"
codesign --force --sign - "$app/Contents/Helpers/ChromeLink"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
if [[ -e build/GoldenEye.app ]]; then mv build/GoldenEye.app "$work/previous.app"; fi
mv "$app" build/
echo "Built and ad hoc signed build/GoldenEye.app for $(uname -m)."
