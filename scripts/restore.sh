#!/usr/bin/env sh
# Replace the data of Jarvis with an archive made by backup.sh. The data it replaces is first copied to
# ./backups. Stop the bot first.
#
# Usage: scripts/restore.sh <archive.tar.gz>, in the folder of docker-compose.yml.
set -eu

# Git Bash on Windows would rewrite the container paths below into Windows ones.
export MSYS_NO_PATHCONV=1

archive="${1:?usage: scripts/restore.sh <archive.tar.gz>}"
# The whole archive is read before anything is deleted, so a damaged one, or one that is not of Jarvis, stops here.
if ! files=$(tar tzf - <"$archive") || ! echo "$files" | grep -qx ./jarvis.db; then
  echo "$archive is not a backup of Jarvis" >&2
  exit 1
fi
# Nothing is replaced without a copy of it, except by an update that goes back (GOING_BACK): its bot has to run
# again, also on a full disk.
if saved=$("$(dirname "$0")/backup.sh"); then
  echo "The data until now is in $saved"
elif [ -z "${GOING_BACK:-}" ]; then
  echo "The data until now could not be copied, so nothing was replaced" >&2
  exit 1
fi
docker compose run --rm -T --no-deps --user 0 --entrypoint sh jarvis \
  -c 'find /app/data -mindepth 1 -delete && tar xzf - -C /app/data' <"$archive"
echo "Restored $archive"
