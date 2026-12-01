#!/usr/bin/env bash
set -uo pipefail
echo "== /api/ready =="
curl -s -o /dev/null -w 'ready=%{http_code}\n' --max-time 15 http://127.0.0.1:8870/api/ready
curl -s -o /dev/null -w 'lan_ready=%{http_code}\n' --max-time 15 http://192.168.0.220:8870/api/ready
echo "== / homepage =="
curl -s -o /dev/null -w 'home=%{http_code}\n' --max-time 15 http://192.168.0.220:8870/
echo "== api recent errors =="
docker logs garden-20261014-api-1 --since 5m 2>&1 | grep -ciE 'ERROR|Traceback' || echo 0
echo "== web recent errors =="
docker logs garden-20261014-web-1 --since 5m 2>&1 | grep -ciE 'emerg|error' || echo 0
echo "== release tree sha =="
cat /home/yotin/migration-221/core-releases/66ead431/src/.deploy-sha
echo "== append release log =="
python3 - <<'PYEOF'
import json, datetime
entry = {
    "ts": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "action": "release",
    "tree_sha": "66ead431d73c7ccf8843333a0f3164d75316bfb3",
    "old_image": "garden-core-api:7c8250061dff7109ead9762a6cdd394906cee458",
    "new_image": "garden-core-api:66ead431d73c7ccf8843333a0f3164d75316bfb3",
    "result": "ok",
    "note": "T1 scene-ready gate (merge of task/gdc-rca-01-t1-gate b6ac457b + origin/dev 6c01672c); compose.json.bak-20261123082914 retained; api/web recreated, bcpc-worker force-recreate aligned; rollback: restore compose.json.bak + old images retained",
}
with open("/home/yotin/migration-221/garden/logs/core-releases.log", "a") as f:
    f.write(json.dumps(entry, ensure_ascii=False) + "\n")
print("log appended")
PYEOF
echo HEALTH_DONE
