#!/bin/bash
# Sign the packed app, put it into a disk image and let Apple check it. Run on a Mac.
#   ./mac-sign.sh PATH/TO/Brotion.app "Developer ID Application: NAME (TEAM)" NOTARY_PROFILE OUT_FOLDER
# NOTARY_PROFILE is the name that you gave to: xcrun notarytool store-credentials
set -euo pipefail
APP=${1:?app} ID=${2:?identity} PROFILE=${3:?notary profile} OUT=${4:?folder}
NAME=$(basename "$APP" .app); T=$(mktemp -d); trap 'rm -rf "${T:?}"' EXIT
cat > "$T/e.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>com.apple.security.cs.allow-jit</key><true/>
<key>com.apple.security.device.audio-input</key><true/>
</dict></plist>
P
s() { codesign --force --options runtime --timestamp --sign "$ID" "$@" 2>&1 | grep -v 'replacing existing signature' || true; }
# From the inside to the outside: libraries, small tools, frameworks, helper apps, app
find "$APP/Contents" -type f \( -name '*.dylib' -o -name '*.node' -o -name 'ShipIt' -o -name 'chrome_crashpad_handler' \) -print0 | while IFS= read -r -d '' f; do s "$f"; done
for f in "$APP"/Contents/Frameworks/*.framework; do s "$f"; done
for f in "$APP"/Contents/Frameworks/*.app; do s --entitlements "$T/e.plist" "$f"; done
s --entitlements "$T/e.plist" "$APP"
codesign --verify --deep --strict "$APP"
mkdir -p "$T/dmg" "$OUT"; ditto "$APP" "$T/dmg/$NAME.app"; ln -s /Applications "$T/dmg/Applications"
DMG="$OUT/$NAME-arm64.dmg"
hdiutil create -quiet -ov -volname "$NAME" -srcfolder "$T/dmg" -format ULMO "$DMG"
codesign --sign "$ID" --timestamp "$DMG"
xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait | tail -4
xcrun stapler staple -q "$DMG"
spctl -a -t open --context context:primary-signature -vv "$DMG"
