#!/usr/bin/env bash
set -euo pipefail
cd /home/yotin/migration-221/garden
docker compose -f compose.json up -d 2>&1 | tail -8
sleep 6
docker ps --filter name=garden-20261014 --format '{{.Names}}\t{{.Status}}'
echo UP_OK
