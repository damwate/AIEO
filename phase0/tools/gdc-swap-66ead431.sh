#!/usr/bin/env bash
set -euo pipefail
umask 077
g=/home/yotin/migration-221/garden
old=7c8250061dff7109ead9762a6cdd394906cee458
new=66ead431d73c7ccf8843333a0f3164d75316bfb3
ts=$(date -u +%Y%m%d%H%M%S)
cd "$g"
cp -p compose.json "compose.json.bak-$ts"
python3 - "$old" "$new" <<'PYEOF'
import json, sys
old, new = sys.argv[1], sys.argv[2]
p = '/home/yotin/migration-221/garden/compose.json'
c = json.load(open(p))
n = 0
for name, s in c.get('services', {}).items():
    img = s.get('image', '')
    if img.endswith(':' + old):
        s['image'] = img[:-len(old)] + new
        n += 1
    elif ':' + old in img:
        raise SystemExit(f'unexpected image format: {img}')
json.dump(c, open(p, 'w'), indent=2, ensure_ascii=False)
print(f'updated {n} services')
PYEOF
echo "backup=compose.json.bak-$ts"
cd "$g"
docker compose up -d 2>&1 | tail -6
sleep 5
docker ps --filter name=garden-20261014 --format '{{.Names}}\t{{.Status}}'
echo "SWAP_OK ts=$ts"
