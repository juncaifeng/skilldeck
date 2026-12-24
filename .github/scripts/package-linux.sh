#!/usr/bin/env bash
set -euo pipefail

LABEL="${1:-dev}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

mkdir -p dist
STAGE="dist/_linux-stage-${LABEL}"
rm -rf "$STAGE"
mkdir -p "$STAGE/skilldeck-linux-x64" "$STAGE/cli-only"

cp target/release/skills "$STAGE/skilldeck-linux-x64/skills"
cp target/release/skilldeck-server "$STAGE/skilldeck-linux-x64/skilldeck-server"
cp README.md LICENSE "$STAGE/skilldeck-linux-x64/"

cp target/release/skills "$STAGE/cli-only/skills"
cp README.md LICENSE "$STAGE/cli-only/"

tar -C "$STAGE" -czf "dist/skilldeck-linux-x64-${LABEL}.tar.gz" skilldeck-linux-x64
tar -C "$STAGE/cli-only" -czf "dist/skilldeck-cli-linux-x64-${LABEL}.tar.gz" skills README.md LICENSE

(cd dist && sha256sum "skilldeck-linux-x64-${LABEL}.tar.gz" > "skilldeck-linux-x64-${LABEL}.tar.gz.sha256")
(cd dist && sha256sum "skilldeck-cli-linux-x64-${LABEL}.tar.gz" > "skilldeck-cli-linux-x64-${LABEL}.tar.gz.sha256")

ls -lh dist/*.tar.gz*