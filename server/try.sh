#!/bin/bash
# Try a server image with a copy of the newest backup, beside the live board. Runs on the server, in /srv/brotion.
#   try.sh IMAGE            starts it on 127.0.0.1:3910, without mail, and compares it with the live one
#   try.sh stop             removes it and its copy of the data
set -euo pipefail
T=/srv/brotion-try
if [ "${1:?image or stop}" = stop ]; then cd "$T" && docker compose down -v --remove-orphans 2>&1 | tail -1; rm -rf "${T:?}"; exit; fi
[ ! -e "$T" ] || { echo "$T is there. First: try.sh stop" >&2; exit 1; }
umask 077; mkdir -p "$T/in" "$T/data/storage"; cd "$T"
tar xzf "$(ls -1 /srv/brotion/backups/brotion-*.tar.gz | tail -1)" -C in
mv in/config config; cp -a in/data/storage/. data/storage/
python3 - <<'P'
import json
p = 'config/config.json'; d = json.load(open(p))
d.pop('mailer', None); d.pop('oauth', None); d.pop('calendar', None)
d.setdefault('server', {}); d['server'] = {k: v for k, v in d['server'].items() if k not in ('externalUrl', 'host', 'https', 'hosts')}; d['server']['externalUrl'] = 'http://127.0.0.1:3910'
json.dump(d, open(p, 'w'), indent=2)
P
cat > compose.yml <<C
name: brotion-try
x-app: &app
  image: $1
  volumes: ['./data/storage:/root/.affine/storage', './config:/root/.affine/config', '/srv/brotion/static:/app/static:ro']
  environment: ['REDIS_SERVER_HOST=redis', 'DATABASE_URL=postgresql://affine@postgres:5432/affine', 'DEPLOYMENT_TYPE=selfhosted']
services:
  app: { <<: *app, ports: ['127.0.0.1:3910:3010'], depends_on: { migration: { condition: service_completed_successfully } } }
  migration: { <<: *app, command: ['sh', '-c', 'node ./scripts/self-host-predeploy.js'], depends_on: { redis: { condition: service_healthy }, postgres: { condition: service_healthy } } }
  redis: { image: 'redis:8', healthcheck: { test: ['CMD', 'redis-cli', 'ping'], interval: 2s, retries: 20 } }
  postgres:
    image: pgvector/pgvector:pg16
    environment: { POSTGRES_USER: affine, POSTGRES_DB: affine, POSTGRES_HOST_AUTH_METHOD: trust }
    healthcheck: { test: ['CMD', 'pg_isready', '-U', 'affine', '-d', 'affine'], interval: 2s, retries: 30 }
C
docker compose up -d --wait redis postgres 2>&1 | tail -1
docker compose exec -T postgres pg_restore -U affine -d affine --no-owner < in/db.dump; rm -rf in
docker compose up -d app 2>&1 | tail -1
for i in $(seq 40); do curl -fs localhost:3910/info > /dev/null 2>&1 && break; sleep 1; done
curl -fs localhost:3910/info > /dev/null || { docker compose logs --tail 40 migration app; exit 1; }
for p in 3010 3910; do echo "$p $(curl -s localhost:$p/info) pages=$(curl -s -o /dev/null -w '%{http_code}' localhost:$p/)"; done
docker compose logs migration app 2>&1 | grep -iE "error|fail" | grep -v "0 failed" | head -5 || true
