#!/usr/bin/env bash
# Local preparation only. No cloud API, service start, public listener, or credentials.
set -euo pipefail
[[ $# == 2 && "$1" =~ ^[0-9a-f]{40}$ ]] || { echo "Usage: bash prepare.sh REVIEWED_FULL_SHA NEW_DIRECTORY" >&2; exit 2; }
[[ "$(id -u)" != 0 ]] || { echo "Prepare as a normal user, not root." >&2; exit 1; }
sha=$1; dest=$2; repo=$(git rev-parse --show-toplevel)
[[ "$(git -C "$repo" rev-parse --verify "$sha^{commit}")" = "$sha" ]]
[[ "$(node -p 'process.versions.node.split(".")[0]')" = 24 ]] || { echo "Use reviewed Node 24 and its npm." >&2; exit 1; }
# Refuse to reuse any existing destination; failed staging never touches a live release.
mkdir -- "$dest"
git -C "$repo" archive "$sha" | tar -x -C "$dest"
npm ci --prefix "$dest/tools/online-o0" --ignore-scripts --omit=optional --omit=dev --no-audit --no-fund
node --test "$dest/tools/online-o0/transport.test.mjs"
printf '%s\n' "$sha" > "$dest/.agp-release"
printf 'Prepared %s only. No service was started.\n' "$sha"
