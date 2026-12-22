#!/bin/bash
# Deliberately limited to the public project's disposable GitHub-hosted Mac job.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ${GITHUB_ACTIONS:-} != true || ${GE_RUNNER_ENVIRONMENT:-} != github-hosted ||
      ${RUNNER_OS:-} != macOS || ${GITHUB_REPOSITORY:-} != plomado/goldeneye ||
      ${GITHUB_REF:-} != refs/heads/main || "$(uname -s)" != Darwin ]]; then
  echo "Refusing this session. Requires GoldenEye main on a GitHub-hosted Mac." >&2
  exit 64
fi
mode="${1:-all}"
case "$mode" in all|preflight|applications|windows|chrome|fullscreen|spaces|visual) ;; *) exit 64 ;; esac
: "${RUNNER_TEMP:?}"
umask 077
out="$RUNNER_TEMP/ge-integration"
mkdir "$out"
printf '%s\n' '## Mac integration' '' 'INCOMPLETE — harness did not reach its final report.' > "$out/summary.md"
printf '%s\n' '{"complete":false,"status":"UNVERIFIED"}' > "$out/results.json"
root="$(mktemp -d /tmp/ge-mac.XXXXXXXX)"
mounted=false
cleanup() {
  if [[ "$mounted" == true ]]; then
    hdiutil detach "$root/disk" >/dev/null || { echo 'Read-only image still mounted. Leaving scratch directory to the disposable VM.' >&2; return 1; }
  fi
  rm -rf -- "$root"
}
trap cleanup EXIT
mkdir -p "$root/home/Library/Caches" "$root/disk"
export MACOSX_DEPLOYMENT_TARGET=14.0
export GE_CFT_APP="/Applications/Google Chrome for Testing.app"
export GE_DEMO_APP="$root/GoldenEye.app"
export GE_RUN_ROOT="$root" GE_OUTPUT="$out"
test -f build/GoldenEye.dmg
hdiutil attach -readonly -nobrowse -mountpoint "$root/disk" build/GoldenEye.dmg >/dev/null
mounted=true
ditto "$root/disk/GoldenEye.app" "$GE_DEMO_APP"
ditto "$root/disk/Chrome" "$root/Chrome"
cp "$root/disk/Scripts/extension-id" "$root/extension-id"
codesign --verify --strict --deep "$GE_DEMO_APP"
cmp "$root/disk/GoldenEye.app/Contents/MacOS/GoldenEye" "$GE_DEMO_APP/Contents/MacOS/GoldenEye"
cmp "$root/disk/GoldenEye.app/Contents/Helpers/ChromeLink" "$GE_DEMO_APP/Contents/Helpers/ChromeLink"
hdiutil detach "$root/disk" >/dev/null
mounted=false
xcrun clang -O2 -Wall -c Sources/Channel.c -o "$root/Channel.o"
xcrun swiftc -swift-version 5 -O -import-objc-header Sources/Channel.h \
  Tests/MacIntegration/main.swift Sources/Desktop.swift Sources/Links.swift \
  "$root/Channel.o" -framework AppKit -framework ApplicationServices \
  -framework ScreenCaptureKit -framework Vision -o "$root/fixture"
for role in Probe Notes Editor; do
  dir="$root/$role.app/Contents"
  mkdir -p "$dir/MacOS"
  cp "$root/fixture" "$dir/MacOS/$role"
  plutil -create xml1 "$dir/Info.plist"
  plutil -insert CFBundlePackageType -string APPL "$dir/Info.plist"
  plutil -insert CFBundleVersion -string 1 "$dir/Info.plist"
  plutil -insert CFBundleIdentifier -string "local.goldeneye.integration.$role" "$dir/Info.plist"
  plutil -insert CFBundleExecutable -string "$role" "$dir/Info.plist"
  plutil -insert CFBundleName -string "$role" "$dir/Info.plist"
  plutil -insert GEFixtureRole -string "$role" "$dir/Info.plist"
  codesign --force --sign - "$root/$role.app"
done
node Tests/MacIntegration/run.mjs "$mode"
