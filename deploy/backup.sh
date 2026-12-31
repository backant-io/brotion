#!/bin/bash
# Save the database, the uploaded files, the settings and the server key in one file. Keeps 14 days.
#   Run it on the server each night: deploy/brotion-backup.timer
# Restore: stop the app, unpack the file in /srv/brotion, then
#   docker compose exec -T postgres pg_restore -U affine -d affine --clean --if-exists < db.dump
set -euo pipefail
cd /srv/brotion
umask 077
mkdir -p backups
T=$(mktemp -d); trap 'rm -rf "${T:?}"' EXIT
docker compose exec -T postgres pg_dump -U affine -d affine -Fc > "$T/db.dump"
docker compose exec -T postgres pg_restore --list < "$T/db.dump" | grep -q 'TABLE DATA'   # a broken file stops here
F="backups/brotion-$(date +%F).tar.gz"
# Another service beside the board: more/backup.sh makes its copy and prints the files. Its error does not stop this backup
MORE=""; if [ -x more/backup.sh ]; then MORE=$(more/backup.sh) || { MORE=""; echo "WARNING: the service in more/ has no backup" >&2; }; fi
# shellcheck disable=SC2086
tar czf "$F.part" -C "$T" db.dump -C /srv/brotion config compose.yml data/storage $MORE
mv "$F.part" "$F"
find backups -name 'brotion-*.tar.gz' -mtime +14 -delete
ls -la "$F"
