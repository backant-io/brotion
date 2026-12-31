#!/bin/bash
# Install the relay on the machine of an AI co-worker. Run as root, with the config on standard input:
#   sudo ./install.sh GROUP < config.json      (GROUP: the Unix group of the AI user, default "employee")
set -euo pipefail
G=${1:-employee}; HERE=$(cd "$(dirname "$0")" && pwd)
id board >/dev/null 2>&1 || useradd --system --home-dir /var/lib/board --shell /usr/sbin/nologin board
install -d -m 0755 /opt/board /opt/board/docs
install -d -m 0750 -o root -g board /etc/board
umask 027; cat > /etc/board/config.new
node -e 'const c = JSON.parse(require("fs").readFileSync("/etc/board/config.new", "utf8")); for (const k of ["server", "email", "password", "workspace", "edit"]) if (!c[k]) throw new Error("config: " + k + " is missing")'
chown root:board /etc/board/config.new; chmod 0640 /etc/board/config.new; mv /etc/board/config.new /etc/board/config.json
umask 022
install -m 0644 "$HERE"/{relay.mjs,calendar.mjs,package.json,package-lock.json} /opt/board/; install -m 0755 "$HERE/board.mjs" /opt/board/board.mjs
D="$HERE/../plugins/brotion/skills/dashboard"
cp -r "$D/check.cjs" "$D/templates" /opt/board/docs/; cp "$D/SKILL.md" /opt/board/docs/dashboards.md; cp "$D/../paper/SKILL.md" /opt/board/docs/papers.md
(cd /opt/board && npm ci --omit=dev --ignore-scripts --no-fund --no-audit --silent)
ln -sfn /opt/board/board.mjs /usr/local/bin/board
sed "s/SupplementaryGroups=employee/SupplementaryGroups=$G/; s/getent group employee/getent group $G/" "$HERE/board.service" > /etc/systemd/system/board.service
for u in service timer; do sed "s/^User=employee/User=$G/; s/^Group=employee/Group=$G/" "$HERE/calendar.$u" > "/etc/systemd/system/board-calendar.$u"; done
systemctl daemon-reload; systemctl enable --quiet board.service; systemctl restart board.service
if node -e 'process.exit(JSON.parse(require("fs").readFileSync("/etc/board/config.json", "utf8")).calendar ? 0 : 1)'; then systemctl enable --quiet --now board-calendar.timer; else systemctl disable --quiet --now board-calendar.timer; fi
for i in 1 2 3 4 5 6 7 8 9 10; do [ -S /run/board/board.sock ] && echo "relay is ready" && exit 0; sleep 1; done; echo "relay did not start" >&2; exit 1
