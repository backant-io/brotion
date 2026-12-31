#!/bin/bash
# Build the branded web files and the Mac app (Apple chip) on Linux.
#   ./build.sh AFFINE_FOLDER https://board.example.com
# Needs: Node.js 22 with corepack, git, curl, unzip, python3 with fontTools and brotli, about 12 GB of memory.
#   ARCHIVE=FOLDER takes the source and the Mac file from our archive (server/archive.sh). OFFLINE=1 needs it, and then no network.
set -euo pipefail
AF=${1:?folder for the AFFiNE checkout} SERVER=${2:?public address of your server}
HERE=$(cd "$(dirname "$0")" && pwd) V=$(cat "$HERE/VERSION") OUT="$HERE/dist"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 BUILD_TYPE=stable NODE_ENV=production PUBLIC_PATH=/ NODE_OPTIONS=--max-old-space-size=12000

[ -z "${OFFLINE:-}" ] || export YARN_ENABLE_NETWORK=0 npm_config_offline=true
[ -z "${ARCHIVE:-}" ] || export npm_config_cache="$ARCHIVE/npm" ELECTRON_FORGE_ELECTRON_ZIP_DIR="$ARCHIVE/files"
SRC=https://github.com/toeverything/AFFiNE.git; [ -z "${ARCHIVE:-}" ] || SRC="$ARCHIVE/affine.git"
[ -d "$AF/.git" ] || git -c advice.detachedHead=false clone -q -b "v$V" "$SRC" "$AF"
cd "$AF"
if [ "$(git describe --tags --exact-match 2>/dev/null)" != "v$V" ]; then git fetch -q --depth 1 origin tag "v$V"; git checkout -qf "v$V"; fi
git checkout -qf . && git clean -fdq packages blocksuite tools
[ -n "${OFFLINE:-}" ] || corepack enable
# The Mac app step of the last build leaves second copies of libraries here. With two copies of jotai the page stays empty
find packages blocksuite tools -name node_modules -type d -prune -exec rm -rf {} +; rm -f node_modules/.yarn-state.yml
NODE_ENV=development yarn install
python3 "$HERE/patch/apply.py" . --server "$SERVER"

# The Mac part in Rust comes from the official release of the same version. Linux cannot build it.
NATIVE=packages/frontend/native/affine.darwin-arm64.node
T=$(mktemp -d); trap 'rm -rf "${T:?}"' EXIT
Z="affine-$V-stable-macos-arm64.zip"
if [ -n "${ARCHIVE:-}" ]; then cp "$ARCHIVE/files/$Z" "$T/a.zip"; else curl -fsSL -o "$T/a.zip" "https://github.com/toeverything/AFFiNE/releases/download/v$V/$Z"; fi
# The packer does not check an Electron file from a folder, so we do it: the sum is from the release page of Electron
if [ -n "${ARCHIVE:-}" ]; then E=$(node -p 'require("electron/package.json").version'); echo "$(cat "$HERE/patch/electron-darwin-arm64.zip.sha256")  $ARCHIVE/files/electron-v$E-darwin-arm64.zip" | sha256sum -c -; fi
# Stop when the file is not the one that we checked (its Apple signature was valid)
echo "$(cat "$HERE/patch/affine-macos-arm64.zip.sha256")  $T/a.zip" | sha256sum -c -
unzip -p "$T/a.zip" 'AFFiNE.app/Contents/Resources/app.asar.unpacked/dist/affine.darwin-arm64.node' > "$NATIVE"

# Two at a time: each build needs much memory
yarn affine @affine/web build & a=$!; yarn affine @affine/electron-renderer build & b=$!; wait $a; wait $b
yarn affine @affine/admin build & a=$!; yarn affine @affine/mobile build & b=$!; wait $a; wait $b
yarn affine @affine/electron build

mkdir -p "$OUT"; rm -rf "${OUT:?}/static" "${OUT:?}"/*.app
cd packages/frontend
cp -r apps/web/dist "$OUT/static"; cp -r admin/dist "$OUT/static/admin"; cp -r apps/mobile/dist "$OUT/static/mobile"
find "$OUT/static" -name '*.map' -delete

cd apps/electron; rm -rf resources/web-static out
cp -r ../electron-renderer/dist resources/web-static; find resources/web-static -name '*.map' -delete
# The packer calls codesign of macOS. The real signature comes later from mac-sign.sh
mkdir "$T/bin"; printf '#!/bin/sh\nexit 0\n' > "$T/bin/codesign"; chmod +x "$T/bin/codesign"
cd "$AF"
# The app needs its own node_modules, as in the official build. Without this step it does not start.
[ -L packages/frontend/apps/electron/node_modules ] && rm packages/frontend/apps/electron/node_modules
YARN_NM_HOISTING_LIMITS=workspaces YARN_NM_MODE=classic YARN_ENABLE_SCRIPTS=false NODE_ENV=development \
  yarn workspaces focus @affine/electron @affine/monorepo @affine/nbstore @toeverything/infra
PATH="$T/bin:$PATH" SKIP_WEB_BUILD=1 SKIP_GENERATE_ASSETS=1 AFFINE_UNSIGNED_PACKAGE=1 SKIP_BUNDLE=1 HOIST_NODE_MODULES=1 \
  yarn affine @affine/electron package --platform=darwin --arch=arm64
for m in electron-updater link-preview-js async-call-rpc set-cookie-parser; do
  head -c 4000000 packages/frontend/apps/electron/out/stable/*-darwin-arm64/*.app/Contents/Resources/app.asar | grep -ca "\"$m\":{\"files\"" >/dev/null ||
    { echo "STOP: the library $m is not in the app" >&2; exit 1; }
done
cp -a packages/frontend/apps/electron/out/stable/*-darwin-arm64/*.app "$OUT/"
ls "$OUT"
