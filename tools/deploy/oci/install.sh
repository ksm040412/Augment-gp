#!/usr/bin/env bash
# Fresh dedicated Ubuntu VM only. No firewall, DNS, package, account or cloud provisioning.
set -euo pipefail
if [[ $# != 2 || "$1" != --apply ]]; then
  echo 'No changes. Usage after approval: sudo bash install.sh --apply public.dns.name'
  exit 2
fi
host=$2
[[ "${#host}" -le 253 && "$host" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ && "$host" != *.invalid ]] || { echo "Use your real DNS hostname." >&2; exit 1; }
[[ $EUID == 0 && -d /run/systemd/system ]] || { echo 'Run on an approved systemd VM as root.' >&2; exit 1; }
for tool in openssl caddy systemctl; do command -v "$tool" >/dev/null; done
[[ "$(/opt/augment-node/bin/node -p 'process.versions.node.split(".")[0]')" = 24 ]]
d=$(cd -- "$(dirname -- "$0")" && pwd)
unit=/etc/systemd/system/augment-gp.service
envfile=/etc/augment-gp/server.env
caddyfile=/etc/caddy/augment-gp.caddy
journal=/etc/systemd/journald@augment-gp.conf.d/limits.conf
for f in "$unit" "$envfile" "$caddyfile" "$journal"; do [[ ! -e "$f" && ! -L "$f" ]] || { echo "Refusing to overwrite $f" >&2; exit 1; }; done
install -d -m 0755 /srv/augment-gp/releases /etc/caddy "$(dirname "$journal")"
install -d -m 0700 /etc/augment-gp
umask 077
# Never emit the secret to stdout, shell history, URLs, or frontend files.
{ sed -e "s/race\.example\.invalid/$host/g" -e '/^O0_ACCESS_TOKEN=/d' "$d/server.env.example"
  printf 'O0_ACCESS_TOKEN='; openssl rand -hex 32; } > "$envfile"
sed "s/race\.example\.invalid/$host/g" "$d/Caddyfile.example" > "$caddyfile"
chmod 0644 "$caddyfile"
install -m 0644 "$d/augment-gp.service" "$unit"
install -m 0644 "$d/journald.conf" "$journal"
systemctl daemon-reload
echo 'Prepared local configuration only; neither app nor reverse proxy was started or reloaded.'
