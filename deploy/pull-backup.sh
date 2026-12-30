#!/bin/bash
# Copy the newest backup of the board from the server to this computer. Keeps 7 files.
#   ./deploy/pull-backup.sh SERVER_HOST AREA FOLDER
set -euo pipefail
S=${1:?server host} A=${2:?area} D=${3:?folder}
umask 077
mkdir -p "$D"
F=$(ssh "$S" "incus exec $A -- sh -c 'ls -1 /srv/brotion/backups/brotion-*.tar.gz | tail -1'")
N=$(basename "$F")
[ -e "$D/$N" ] && { echo "$N is already here"; exit 0; }
ssh "$S" "incus exec $A -- cat '$F'" > "$D/$N.part"
gzip -t "$D/$N.part"
mv "$D/$N.part" "$D/$N"
find "$D" -name 'brotion-*.tar.gz' -mtime +7 -delete
echo "saved $D/$N"
