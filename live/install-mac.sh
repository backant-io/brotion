#!/bin/bash
# Run live.mjs and talks.mjs each 10 minutes on this Mac, also after a restart. Stop it with: launchctl bootout gui/$(id -u)/brotion.live
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); L=brotion.live; P="$HOME/Library/LaunchAgents/$L.plist"; LOG="$HOME/Library/Logs/$L.log"
[ -s "$HOME/.config/brotion-live/config.json" ] || { echo "Make ~/.config/brotion-live/config.json first: see config.example.json" >&2; exit 1; }
(cd "$HERE" && [ -d node_modules ] || npm ci --omit=dev --ignore-scripts --silent --no-fund --no-audit)
cat > "$P" <<X
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$L</string>
<key>ProgramArguments</key><array><string>/bin/sh</string><string>-c</string><string>"\$0" "\$1/live.mjs"; exec "\$0" "\$1/talks.mjs"</string><string>$(command -v node)</string><string>$HERE</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>$(dirname "$(command -v gh)"):$(dirname "$(command -v node)"):/usr/bin:/bin</string></dict>
<key>StartInterval</key><integer>600</integer>
<key>RunAtLoad</key><true/>
<key>ProcessType</key><string>Background</string>
<key>StandardOutPath</key><string>$LOG</string>
<key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
X
launchctl bootout "gui/$(id -u)/$L" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$P"
echo "It runs now and each 10 minutes. Log: $LOG"
