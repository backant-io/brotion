#!/bin/bash
# Put new web files on the server and restart the app, because it keeps the start page in memory.
#   ./deploy/web.sh BUILD_HOST SERVER_HOST AREA     (AREA is an Incus container with /srv/brotion)
set -euo pipefail
B=${1:?build host} S=${2:?server host} A=${3:?area}
ssh "$B" 'cd ~/github/AFFiNE/packages/frontend && rm -rf ~/static && mkdir ~/static && cp -r apps/web/dist/. ~/static/ && cp -r admin/dist ~/static/admin && cp -r apps/mobile/dist ~/static/mobile && find ~/static -name "*.map" -delete && tar cf - -C ~ static' |
  ssh "$S" "incus exec $A -- sh -c 'cd /srv/brotion && rm -rf static.new && mkdir static.new && tar xf - -C static.new --strip-components=1 && test -s static.new/selfhost.html && mkdir -p static && rsync -a --delete --exclude /download static.new/ static/ && rm -rf static.new && docker compose restart app 2>&1 | tail -1'"
ssh "$S" "incus exec $A -- sh -c 'for i in 1 2 3 4 5 6 7 8 9 10; do sleep 2; curl -fs localhost:3010/info && exit 0; done; exit 1'"
