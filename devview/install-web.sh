#!/bin/bash
# The developer view in the browser of this Mac: http://brotion.localhost:8791
#   ./install-web.sh     installs it, starts it (also after a restart) and pairs your browser
# Stop it with: launchctl bootout gui/$(id -u)/brotion.dev
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); TO="$HOME/.brotion-dev"; L=brotion.dev; P="$HOME/Library/LaunchAgents/$L.plist"; LOG="$HOME/Library/Logs/$L.log"
(cd "$HERE" && { [ -d node_modules/esbuild ] || npm ci --ignore-scripts --silent --no-fund --no-audit; } && node build.mjs)
mkdir -p "$TO"; chmod 700 "$TO"
for f in serve.mjs web.js app.js app.css index.html Cabin.ttf EBGaramond.ttf; do install -m 0600 "$HERE/dist/$f" "$TO/$f"; done
cat > "$TO/open.sh" <<'X'
#!/bin/bash
# Give this browser access to the terminals of this Mac. The code in the address works one time and for five minutes.
set -euo pipefail
umask 077; C=$(openssl rand -hex 32); printf %s "$C" > "$HOME/.brotion-dev/code"
open "http://brotion.localhost:8791/pair#$C"
X
chmod 700 "$TO/open.sh"
cat > "$P" <<X
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$L</string>
<key>ProgramArguments</key><array><string>$(command -v node)</string><string>$TO/serve.mjs</string></array>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>ProcessType</key><string>Interactive</string>
<key>StandardOutPath</key><string>$LOG</string>
<key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
X
launchctl bootout "gui/$(id -u)/$L" 2>/dev/null || true
for i in 1 2 3 4 5; do launchctl bootstrap "gui/$(id -u)" "$P" 2>/dev/null && break; sleep 1; done
for i in 1 2 3 4 5 6 7 8 9 10; do curl -fs -o /dev/null http://brotion.localhost:8791/app.css && break; sleep 0.5; done
[ "${1:-}" = --no-open ] || "$TO/open.sh"
echo "It runs. Another browser: $TO/open.sh"
