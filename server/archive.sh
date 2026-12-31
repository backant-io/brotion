#!/bin/bash
# Keep everything that a build and a server need, so that we do not need AFFiNE, npm, crates.io or Docker Hub any more.
#   server/archive.sh [ARCHIVE]           new source each week, and all files for the version in VERSION
# Nothing that is in the archive gets overwritten or deleted: when AFFiNE deletes or changes its history, ours stays.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd) A=${1:-$HOME/affine-archive} V=$(cat "$(dirname "$0")/../VERSION") N=https://github.com/toeverything/AFFiNE
mkdir -p "$A/files" "$A/images" "$A/home" "$A/npm"
[ -d "$A/affine.git" ] || git clone -q --mirror $N.git "$A/affine.git"
git -C "$A/affine.git" config gc.pruneExpire never
# No "+": a changed tag or a rewritten branch is refused and ours stays
git -C "$A/affine.git" fetch -q --no-tags --no-prune --refmap= origin 'refs/heads/canary:refs/heads/canary' 'refs/tags/*:refs/tags/*' || echo "WARNING: AFFiNE is not there, or it changed its history. The archive keeps what it has." >&2
echo "newest version in the archive: $(git -C "$A/affine.git" tag -l 'v[0-9]*.[0-9]*.[0-9]' --sort=-v:refname | grep -v -- - | head -1), we run v$V"
Z=affine-$V-stable-macos-arm64.zip
[ -s "$A/files/$Z" ] || { curl -fsSL --retry 3 -o "$A/files/$Z.part" "$N/releases/download/v$V/$Z"; echo "$(cat "$REPO/patch/affine-macos-arm64.zip.sha256")  $A/files/$Z.part" | sha256sum -c -; mv "$A/files/$Z.part" "$A/files/$Z"; }
E=$(git -C "$A/affine.git" show "v$V:yarn.lock" | sed -n '/^"electron@npm:/,/^$/s/^  version: //p' | head -1) EF=electron-v$E-darwin-arm64.zip EU=https://github.com/electron/electron/releases/download/v$E
[ -s "$A/files/$EF" ] || { curl -fsSL --retry 3 -o "$A/files/$EF.part" "$EU/$EF"; curl -fsSL "$EU/SHASUMS256.txt" | sed -n "s/ \*\{0,1\}$EF\$//p" | tr -d ' ' | { read -r h; echo "$h  $A/files/$EF.part" | sha256sum -c -; }; mv "$A/files/$EF.part" "$A/files/$EF"; }
(cd "$REPO" && find . -name package-lock.json -not -path "*/node_modules/*") | while read -r l; do (T=$(mktemp -d); cp "$REPO/$(dirname "$l")"/package*.json "$T/"; cd "$T" && npm ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund --cache "$A/npm" > /dev/null; rm -rf "${T:?}"); done
# The images that run on the server, and the two that build ours
I=images/$V.tar.gz
if [ ! -s "$A/$I" ]; then
  R="ghcr.io/toeverything/affine:$V $(sed -n 's/^ *image: *//p' "$REPO/deploy/compose.yml" | grep -v 'affine\|brotion-' | sort -u | tr '\n' ' ')"
  for i in $R; do docker image inspect "$i" > /dev/null 2>&1 || docker pull -q "$i"; done
  # shellcheck disable=SC2086
  docker save $R "brotion-tools:$V" "brotion-base:$V" | gzip -1 > "$A/$I.part"; mv "$A/$I.part" "$A/$I"
fi
du -sh "$A"
