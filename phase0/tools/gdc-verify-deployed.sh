#!/usr/bin/env bash
set -uo pipefail
echo "== deployed commit marker =="
cat /home/yotin/migration-221/core-releases/66ead431/src/.deploy-sha
echo "== web bundle T1 markers =="
for f in $(docker exec garden-20261014-web-1 sh -c "grep -rl '截图暂不可用' /usr/share/nginx/html/assets/ 2>/dev/null"); do
  echo "file=$f"
  docker exec garden-20261014-web-1 sh -c "grep -o '截图暂不可用[^;]\{0,40\}' '$f' | head -1"
done
echo "== T1 wiring strings in bundle =="
docker exec garden-20261014-web-1 sh -c "grep -rlo 'loadState\|registerMesh\|isReady' /usr/share/nginx/html/assets/ 2>/dev/null | head -5" || true
echo "== api health =="
curl -s -o /dev/null -w 'ready=%{http_code}\n' http://127.0.0.1:8870/api/ready
echo "== release log tail =="
tail -2 /home/yotin/migration-221/garden/logs/core-releases.log
