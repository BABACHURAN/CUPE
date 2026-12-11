#!/usr/bin/env bash
set -eo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ARCHIVE=$(realpath "${1:?Pass upstream source archive}")
export EMSDK=${EMSDK:-/opt/emsdk}
printf '%s  %s\n' 6baf910928f404167ba49be6340195dec340795724722b331f5a2143f5aa0d01 "$ARCHIVE" | sha256sum -c -
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
tar -xzf "$ARCHIVE" -C "$WORK"
cd "$WORK/mupdf-1.26.12-source"
patch --batch --fuzz=0 -p1 < "$HERE/cupe-engine.patch"
patch --batch --fuzz=0 -p1 < "$HERE/wasm-bridge.patch"
cp "$HERE/cupe-stream-output.h" platform/wasm/lib/
cd platform/wasm
# Cap only the WASM linear heap; excludes JS, disk cache and native browser allocations.
sed -i '/-sALLOW_MEMORY_GROWTH=1/a\	-sMAXIMUM_MEMORY=536870912 \\' tools/build.sh
grep -F -- '-sMAXIMUM_MEMORY=536870912' tools/build.sh
npm install --no-audit --no-fund
bash -e tools/build.sh
for asset in mupdf.js mupdf-wasm.js mupdf-wasm.wasm; do test -s "dist/$asset"; done
mkdir -p "$HERE/lab/engine"
cp dist/mupdf.js dist/mupdf-wasm.js dist/mupdf-wasm.wasm "$HERE/lab/engine/"
cp "$HERE/worker.mjs" "$HERE/index.html" "$HERE/lab/"
cp ../../COPYING "$HERE/lab/LICENSE"
printf '%s\n' 'CUPE experimental engine based on MuPDF 1.26.12 (Artifex Software, Inc.), AGPL-3.0-or-later. Source archive, modifications, build scripts and upstream/third-party notices are included with the research distribution. Do not deploy publicly before license compliance review.' > "$HERE/lab/NOTICE.txt"
echo 'Build completed; acceptance tests required.'
