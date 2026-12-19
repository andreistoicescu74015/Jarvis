#!/usr/bin/env sh
# Copy the data of Jarvis (the WhatsApp session and the database) into a tar.gz, and print its name. Stop the
# bot first: a copy made during a write can be corrupt. The archive is on the same disk as the data, so copy
# it to another machine.
#
# Usage: scripts/backup.sh [folder], in the folder of docker-compose.yml. The default folder is ./backups.
set -eu

# Git Bash on Windows would rewrite the container paths below into Windows ones.
export MSYS_NO_PATHCONV=1

out="${1:-backups}/jarvis-$(date +%Y%m%d-%H%M%S).tar.gz"
mkdir -p "${1:-backups}"
umask 077 # the archive holds the WhatsApp session
trap 'rm -f "$out.part"' EXIT
# The image of the bot has tar, so nothing else is downloaded. The heartbeat is deleted, not copied: the next
# start has to write its own before the bot counts as connected.
docker compose run --rm -T --no-deps --user 0 --entrypoint sh jarvis \
  -c 'rm -f /app/data/health && tar czf - -C /app/data .' >"$out.part"
mv "$out.part" "$out"
echo "$out"
