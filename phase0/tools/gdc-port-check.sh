#!/usr/bin/env bash
docker port garden-20261014-web-1
echo "== MIGRATION_BIND_ADDRESS =="
grep -r 'MIGRATION_BIND_ADDRESS' /home/yotin/migration-221/garden/ 2>/dev/null | head -3
echo "== ss 8870 =="
ss -ltn | grep 8870 || echo "no 8870 listener"
