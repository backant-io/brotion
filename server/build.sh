#!/bin/bash
# Build our own server image from the source in our archive.
#   server/build.sh [ARCHIVE] [WORK]        OFFLINE=1: the build gets no network at all
# Needs: Linux x86_64 with Docker, about 12 GB of memory. Makes the image brotion-server:VERSION-SERVER
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd) A=${1:-$HOME/affine-archive} WORK=${2:-$HOME/server-build}
V=$(cat "$REPO/VERSION") TAG="$V-$(cat "$REPO/server/RELEASE")"
[ -d "$A/affine.git" ] || git clone -q --mirror https://github.com/toeverything/AFFiNE.git "$A/affine.git"
git -C "$A/affine.git" rev-parse -q --verify "v$V^{commit}" > /dev/null || git -C "$A/affine.git" fetch -q origin "refs/tags/v$V:refs/tags/v$V"
if [ -z "${OFFLINE:-}" ]; then
  RUST=$(git -C "$A/affine.git" show "v$V:rust-toolchain.toml" | sed -n 's/^channel *= *"\(.*\)"/\1/p')
  for t in tools base; do docker build -q -f "$REPO/server/builder.Dockerfile" --target $t --build-arg RUST="$RUST" -t "brotion-$t:$V" "$REPO/server"; done
fi
mkdir -p "$WORK" "$A/home" "$A/cargo"
# Code of other people runs in there. It can write only into the two caches, never into the source, the files and the images
docker run --rm -u "$(id -u):$(id -g)" ${OFFLINE:+--network none} -e OFFLINE="${OFFLINE:-}" -v "$A:/archive:ro" -v "$A/home:/archive/home" -v "$A/cargo:/archive/cargo" -v "$REPO:/repo:ro" -v "$WORK:/work" "brotion-tools:$V" bash /repo/server/inside.sh
docker build -q --build-arg BASE="brotion-base:$V" -f "$REPO/server/Dockerfile" -t "brotion-server:$TAG" "$WORK"
echo "brotion-server:$TAG"
