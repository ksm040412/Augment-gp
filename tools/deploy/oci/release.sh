#!/usr/bin/env bash
# Activate a reviewed staged tree, or return to a previously installed SHA.
set -euo pipefail
if [[ $# -lt 2 || ! "$2" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'No changes. Usage: release.sh --publish SHA STAGED_DIR | --rollback INSTALLED_SHA' >&2; exit 2
fi
mode=$1; sha=$2; base=/srv/augment-gp; root=$base/releases; target=$root/$sha
[[ $EUID == 0 && -d "$root" && -d /run/systemd/system ]]
exec 9>/run/lock/augment-gp-release.lock; flock -n 9 || { echo 'Another release is active' >&2; exit 1; }
work=$(mktemp -d -- "$base/.activate.XXXXXXXX"); trap 'rm -rf -- "$work"' EXIT
if [[ "$mode" == --publish && $# == 3 ]]; then
  src=$(realpath -- "$3")
  [[ "$(cat "$src/.agp-release")" = "$sha" && ! -e "$target" && ! -L "$target" ]]
  for file in tools/online-o0/server.mjs tools/online-o0/node_modules/ws/package.json data/tracks.json; do [[ -f "$src/$file" ]]; done
  # This project contains only regular files/directories. Reject special files and links;
  # copy release then validate the private copy, never chown or chmod caller-supplied paths.
  cp -R --no-preserve=ownership,mode -- "$src" "$work/app"
  [[ -z "$(find "$work/app" ! -type f ! -type d -print -quit)" && -z "$(find "$work/app" -name .git -print -quit)" ]] || { echo 'Unexpected file type or .git in release' >&2; exit 1; }
  chown -R root:root "$work/app"
  find "$work/app" -type d -exec chmod 0755 {} +
  find "$work/app" -type f -exec chmod 0644 {} +
  mv -T -- "$work/app" "$target"
elif [[ "$mode" == --rollback && $# == 2 ]]; then
  [[ -d "$target" && ! -L "$target" && "$(cat "$target/.agp-release")" = "$sha" ]]
else echo 'Unknown operation' >&2; exit 2; fi
old=$(readlink "$base/current" || true)
switch_to(){ ln -s -- "$1" "$work/link"; mv -Tf -- "$work/link" "$base/current"; }
switch_to "$target"
host=$(sed -n 's@^O0_PUBLIC_ORIGIN=https://@@p' /etc/augment-gp/server.env)
if systemctl restart augment-gp; then
  for i in {1..12}; do
    if systemctl is-active --quiet augment-gp && curl -fsS --max-time 2 -H "Host: $host" http://127.0.0.1:8787/healthz 2>/dev/null | grep -q '"mode":"external"'; then
      echo "Active SHA: $sha. Verify HTTPS, probe, authorized WSS, then a real room."; exit 0
    fi
    sleep 1
  done
fi
if [[ -n "$old" && -d "$old" ]]; then
  switch_to "$old"; systemctl restart augment-gp
  echo 'Failed health gate; restored previous release. Check its health explicitly.' >&2
else
  systemctl stop augment-gp
  echo 'First release failed; service stopped. Inspect its private journal.' >&2
fi
exit 1
