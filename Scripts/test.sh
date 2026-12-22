#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
for f in Rail/*.js Chrome/*.js; do node --check "$f"; done
node --test --test-reporter=tap Tests/*.test.js
base="${TMPDIR:-/tmp}"
# Keep the synthetic HOME short enough for Darwin's sockaddr_un.
if [[ "$(uname -s)" == Darwin ]]; then base=/tmp; fi
work="$(mktemp -d "$base/ge.XXXXXX")"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/Library/Caches"
cc -Wall -Wextra -Werror -DRELAY -DEXTENSION_ID='"fixture"' Sources/Channel.c -o "$work/helper"
cc -Wall -Wextra -Werror -ISources Tests/transport.c Sources/Channel.c -o "$work/test"
if "$work/helper" chrome-extension://wrong/ ; then exit 1; fi
HOME="$work" "$work/test" "$work/helper"
