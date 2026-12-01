#!/usr/bin/env bash
set -euo pipefail
cd /home/yotin/migration-221/garden
echo "worker image before: $(docker inspect garden-20261014-bcpc-worker-1 --format '{{.Config.Image}}')"
docker compose -f compose.json up -d bcpc-worker --force-recreate 2>&1 | tail -4
sleep 4
echo "worker image after: $(docker inspect garden-20261014-bcpc-worker-1 --format '{{.Config.Image}}')"
docker ps --filter name=garden-20261014 --format '{{.Names}}\t{{.Status}}'
echo WORKER_OK
