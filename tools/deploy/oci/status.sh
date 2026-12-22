#!/usr/bin/env bash
set -euo pipefail
[[ $# = 1 && "$1" =~ ^[a-z0-9.-]+$ ]] || { echo 'Usage: bash status.sh public.dns.name' >&2; exit 2; }
host=$1
readlink /srv/augment-gp/current
systemctl show augment-gp -p ActiveState -p SubState -p NRestarts -p MainPID -p MemoryCurrent -p CPUUsageNSec
curl -fsS --max-time 4 -H "Host: $host" http://127.0.0.1:8787/healthz; echo
curl -fsS --max-time 8 "https://$host/healthz"; echo
journalctl --namespace=augment-gp --disk-usage
