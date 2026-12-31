#!/bin/bash
# Runs in the container brotion-tools. /archive: our archive, /repo: this repo, /work: a folder for the build
set -euo pipefail
V=$(cat /repo/VERSION)
export HOME=/archive/home CARGO_HOME=/archive/cargo CARGO_TARGET_DIR=/work/target HUSKY=0 SENTRYCLI_SKIP_DOWNLOAD=1 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
export CC="clang -D_BSD_SOURCE" TARGET_CC="clang -D_BSD_SOURCE" CHECKPOINT_DISABLE=1 YARN_ENABLE_TELEMETRY=0
# As in the tests of AFFiNE. Its release setting needs more than ten minutes on one core for the last step
export CARGO_PROFILE_RELEASE_LTO=thin CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16
[ -z "${OFFLINE:-}" ] || export CARGO_NET_OFFLINE=true YARN_ENABLE_NETWORK=0
mkdir -p "$HOME" "$CARGO_HOME"; cd /work; rm -rf src app
git -c safe.directory='*' -c advice.detachedHead=false clone -q --shared --branch "v$V" /archive/affine.git src
cd src
python3 /repo/server/patch.py .
yarn workspaces focus @affine/server-native @affine/server @types/affine__env
yarn workspace @affine/server-native build
N=packages/backend/native; mv $N/server-native.node $N/server-native.x64.node
# The bundler wants the files of all processors. These two are empty, and docker-clean.mjs takes them out
: > $N/server-native.arm64.node; : > $N/server-native.armv7.node
# Our build must give the free limits, else each member has 0 seats and 0 bytes
node -e 'const g = require("./packages/backend/native/server-native.x64.node").resolveEntitlementV1({ deploymentType: "selfhosted", targetType: "workspace", now: new Date().toISOString() }); console.log("limits", JSON.stringify(g.quota)); if (!g.valid || !(g.quota.seatLimit > 0) || !(g.quota.storageQuota > 0)) { console.error("STOP: no free limits", JSON.stringify(g)); process.exit(1); }'
yarn workspace @affine/server build
[ -s packages/backend/server/dist/main.js ] || { echo "STOP: the server was not built" >&2; exit 1; }   # yarn says 0 also after an error
yarn workspaces focus @affine/server --production
yarn workspace @affine/server prisma generate
S=packages/backend/server; mv node_modules $S/node_modules
cp LICENSE $S/LICENSE.affine
APP_ROOT=$PWD/$S AFFINE_DOCKER_CLEAN=1 TARGETARCH=amd64 node $S/scripts/docker-clean.mjs
mv $S /work/app
