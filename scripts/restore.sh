#!/usr/bin/env sh
# Restore the Jarvis data volume from an archive made by backup.sh. This REPLACES the volume's
# contents, so stop the bot first: `docker compose down`.
#
# Usage:   scripts/restore.sh <archive.tar.gz>
# Volume:  override with JARVIS_VOLUME=... if your compose project name is not "jarvis".
set -eu

# Git Bash on Windows would rewrite the container paths below into Windows ones.
export MSYS_NO_PATHCONV=1

ARCHIVE="${1:?usage: scripts/restore.sh <archive.tar.gz>}"
[ -f "$ARCHIVE" ] || { echo "no such file: $ARCHIVE" >&2; exit 1; }
VOLUME="${JARVIS_VOLUME:-jarvis_jarvis-data}"
ARCHIVE_DIR="$(cd "$(dirname "$ARCHIVE")" && pwd)"
ARCHIVE_NAME="$(basename "$ARCHIVE")"

docker volume create "$VOLUME" >/dev/null
# Read the whole archive first: a damaged one must fail before the volume is emptied.
docker run --rm \
  -v "$VOLUME":/data \
  -v "$ARCHIVE_DIR":/backup:ro \
  -e ARCHIVE="/backup/$ARCHIVE_NAME" \
  busybox sh -c 'tar tzf "$ARCHIVE" >/dev/null && find /data -mindepth 1 -delete && tar xzf "$ARCHIVE" -C /data'

echo "Restored $ARCHIVE_NAME -> $VOLUME. Start the bot with: docker compose up -d"
