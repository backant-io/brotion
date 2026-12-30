#!/bin/bash
# The board as an app for iPhone and iPad. Needs Xcode and xcodegen.
#   ./phone/build.sh https://board.example.com TEAM_ID sim           for the simulator: phone/build/sim
#   ./phone/build.sh https://board.example.com TEAM_ID phone         on the iPhone that is connected to this Mac
#   ./phone/build.sh https://board.example.com TEAM_ID testflight    to TestFlight. First make the app in App Store Connect with the id of brand/brand.json
set -euo pipefail
cd "$(dirname "$0")"; ROOT=$(cd .. && pwd); OUT="$PWD/build"
v() { python3 -c "import json,sys; print(json.load(open('$ROOT/brand/brand.json'))[sys.argv[1]])" "$1"; }
export BOARD_SERVER=${1:?address of the board} BOARD_TEAM=${2:?team id} BOARD_NAME=$(v name) BOARD_ID=$(v appId)
export BOARD_VERSION=1.$(cat "$ROOT/RELEASE") BOARD_BUILD=$(date +%Y%m%d%H%M)
A=App/Assets.xcassets; mkdir -p $A/AppIcon.appiconset $A/Paper.colorset; echo '{"info":{"author":"xcode","version":1}}' > $A/Contents.json
cp "$ROOT/brand/out/phone-icon.png" $A/AppIcon.appiconset/icon.png
echo '{"images":[{"filename":"icon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}' > $A/AppIcon.appiconset/Contents.json
echo '{"colors":[{"idiom":"universal","color":{"color-space":"srgb","components":{"red":"0.965","green":"0.961","blue":"0.945","alpha":"1"}}},{"idiom":"universal","appearances":[{"appearance":"luminosity","value":"dark"}],"color":{"color-space":"srgb","components":{"red":"0.098","green":"0.098","blue":"0.106","alpha":"1"}}}],"info":{"author":"xcode","version":1}}' > $A/Paper.colorset/Contents.json
xcodegen --quiet
X=(xcodebuild -project Board.xcodeproj -scheme Board -derivedDataPath "$OUT/data" -quiet)
case ${3:-sim} in
  sim) "${X[@]}" -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build; rm -rf "$OUT/sim"; mkdir -p "$OUT/sim"; cp -R "$OUT/data/Build/Products/Debug-iphonesimulator/$BOARD_NAME.app" "$OUT/sim/";;
  phone) "${X[@]}" -configuration Release -destination 'generic/platform=iOS' -allowProvisioningUpdates build
    D=$(xcrun devicectl list devices --hide-headers --columns Identifier State 2>/dev/null | awk '/connected|available/ && !/unavailable/ {print $1; exit}'); xcrun devicectl device install app --device "${D:?connect and unlock the iPhone}" "$OUT/data/Build/Products/Release-iphoneos/$BOARD_NAME.app";;
  testflight) "${X[@]}" -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO -archivePath "$OUT/Board.xcarchive" archive   # Apple signs it in the next step, so this Mac needs no key for it
    cat > "$OUT/export.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>method</key><string>app-store-connect</string><key>destination</key><string>upload</string><key>teamID</key><string>$BOARD_TEAM</string><key>testFlightInternalTestingOnly</key><true/></dict></plist>
P
    xcodebuild -exportArchive -archivePath "$OUT/Board.xcarchive" -exportOptionsPlist "$OUT/export.plist" -exportPath "$OUT/export" -allowProvisioningUpdates;;
esac
