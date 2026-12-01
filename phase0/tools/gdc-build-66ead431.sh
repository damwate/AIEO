#!/usr/bin/env bash
set -euo pipefail
umask 077
rel=/home/yotin/migration-221/core-releases/66ead431
mkdir -p "$rel"
mv /tmp/src-66ead431.tar.gz /tmp/src-66ead431.tar.gz.sha256 "$rel/"
cd "$rel"
sha256sum -c src-66ead431.tar.gz.sha256
tar xzf src-66ead431.tar.gz
printf '%s\n' '66ead431d73c7ccf8843333a0f3164d75316bfb3' > src/.deploy-sha
cat > src/.env <<'ENVEOF'
POSTGRES_PASSWORD=0a9ec797e808b6eb687ac2acfc2f25d3
AI_IMAGE_SERVICE_URL=http://ai-image-service-api-1:8000
AI_IMAGE_SERVICE_API_KEY=aisk_4de95ad3f5b328c45353e8db32c04da8
AI_IMAGE_SERVICE_ADMIN_TOKEN=bbsxodQmnFysyQJOWfYS5yJI8JDCHWLV8Q7Nq_zEWdOyh3y4
ENVEOF
chmod 600 src/.env
cd src
export CORE_API_IMAGE=garden-core-api:66ead431d73c7ccf8843333a0f3164d75316bfb3
export WEB_IMAGE=garden-web:66ead431d73c7ccf8843333a0f3164d75316bfb3
docker compose build api web < /dev/null
docker image inspect "$CORE_API_IMAGE" --format 'BUILT_API {{.Id}}'
docker image inspect "$WEB_IMAGE" --format 'BUILT_WEB {{.Id}}'
echo BUILD_OK
