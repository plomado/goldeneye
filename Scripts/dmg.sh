#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash Scripts/build.sh
stage="$(mktemp -d "$PWD/build/disk.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/Scripts"
/usr/bin/ditto build/GoldenEye.app "$stage/GoldenEye.app"
cp -R Chrome "$stage/"
cp Scripts/register-chrome.sh Scripts/extension-id "$stage/Scripts/"
cp README.md VERIFY.md "$stage/"
hdiutil create -ov -srcfolder "$stage" -volname GoldenEye -format UDZO build/GoldenEye.dmg
hdiutil verify build/GoldenEye.dmg
echo "Verified disk image structure only. See VERIFY.md for runtime tests."
