#!/usr/bin/env bash
echo "== T1 marker in web bundle =="
docker exec garden-20261014-web-1 sh -c "grep -rl '截图暂不可用' /usr/share/nginx/html/assets/ 2>/dev/null | head -2" || echo "(grep exec failed)"
echo "== marker in api image =="
docker exec garden-20261014-api-1 sh -c "grep -r 'sceneReady' /app/frontend/dist/assets/ 2>/dev/null | head -1 | cut -c1-80" || true
echo "== bundle file list (latest) =="
docker exec garden-20261014-web-1 sh -c "ls -t /usr/share/nginx/html/assets/ | head -5"
