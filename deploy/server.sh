#!/bin/bash
# Put an own server image (server/build.sh) on the server. Tries it first with a copy of the newest backup.
#   ./deploy/server.sh BUILD_HOST SERVER_HOST AREA         the last image goes back in when the new one does not answer
set -euo pipefail
B=${1:?build host} S=${2:?server host} A=${3:?area} HERE=$(cd "$(dirname "$0")/.." && pwd)
IMG="brotion-server:$(cat "$HERE/VERSION")-$(cat "$HERE/server/RELEASE")"
srv() { ssh "$S" "incus exec $A -- sh -c 'cd /srv/brotion && $1'"; }
srv "docker image inspect $IMG > /dev/null 2>&1" || ssh "$B" "docker save $IMG | gzip -1" | ssh "$S" "incus exec $A -- sh -c 'gunzip | docker load'"
ssh "$S" "incus exec $A -- tee /srv/brotion/try.sh > /dev/null" < "$HERE/server/try.sh"
srv "bash try.sh $IMG" || { srv "bash try.sh stop"; echo "STOP: the image does not work with our data. Nothing changed" >&2; exit 1; }
[ "${TRY:-}" = 1 ] && { echo "try it on 127.0.0.1:3910, then: try.sh stop"; exit 0; }
srv "bash try.sh stop"
srv "systemctl start brotion-backup.service"
OLD=$(srv "sed -n \"s/^  image: //p\" compose.yml | head -1")
srv "cp -p compose.yml backups/compose-before-server.yml && sed -i \"s#^  image: .*#  image: $IMG#\" compose.yml && docker compose up -d app migration 2>&1 | tail -1"
srv "for i in \$(seq 30); do curl -fs localhost:3010/info && exit 0; sleep 2; done; exit 1" ||
  { srv "sed -i \"s#^  image: .*#  image: $OLD#\" compose.yml && docker compose up -d app migration"; echo "STOP: no answer. The image $OLD runs again" >&2; exit 1; }
