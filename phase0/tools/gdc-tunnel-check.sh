#!/usr/bin/env bash
echo "== tunnel processes =="
ps aux | grep -iE 'frpc|frps|ngrok|cloudflared|nps|ssh -R' | grep -v grep || echo "(none)"
echo "== outbound to 180.171.118.83 =="
ss -tnp 2>/dev/null | grep '180.171.118.83' || echo "(no established conn)"
echo "== listeners on 220 =="
ss -ltnp 2>/dev/null | grep -vE '127.0.0.1|::1' | head -12
echo "== proxy project dir =="
ls /home/yotin/migration-221/proxy 2>/dev/null | head -5
docker ps --filter name=proxy --format '{{.Names}}\t{{.Status}}\t{{.Ports}}'
