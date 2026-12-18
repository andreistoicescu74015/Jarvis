#!/usr/bin/env bash
# Moves Jarvis to the newest image CI has published, and back to the old one if the new one does not work.
# jarvis-update.timer runs it; it can also be run by hand.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

exec 9>.lock
flock -n 9 || exit 0

export COMPOSE_PROGRESS=quiet # the journal keeps what this script says
KEEP_BACKUPS=10
WAIT_S=${WAIT_S:-240} # the health check needs up to 90 s after a start, and WhatsApp some time to connect
OLD=jarvis:previous   # a tag of our own: Docker may not find an image again once the pull has moved its tag

image=$(docker compose config --images)
container() { docker compose ps -aq jarvis; }
id() { docker image inspect -f '{{.Id}}' "$1"; }
health() { docker inspect -f '{{.State.Health.Status}}' "$(container)"; }
start() { docker compose up -d --no-build; }
commit() { docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$1" | cut -c1-7; }

# A container that was stopped on purpose (`jarvis shutdown`) stays stopped.
if [ -z "$(container)" ] || [ "$(docker inspect -f '{{.State.Running}}' "$(container)")" != true ]; then
  echo "jarvis is stopped"
  exit 0
fi

running=$(docker inspect -f '{{.Image}}' "$(container)")
# The tag names another image when an earlier run was cut off after its pull; that run has tagged the old one.
[ "$(id "$image")" != "$running" ] || docker tag "$image" "$OLD"
docker compose pull -q
new=$(id "$image")
if [ "$new" = "$running" ]; then
  # Once each run, so that the journal shows the state of the bot to somebody who may not use Docker.
  echo "running $(commit "$running"), $(health); no newer image"
  exit 0
fi
if [ "$new" = "$(cat .rejected 2>/dev/null)" ]; then
  echo "running $(commit "$running"), $(health); the newer $(commit "$new") did not work"
  docker tag "$OLD" "$image" # the pull has moved the tag, and a reboot would start what it names
  exit 0
fi

was=$(health)
echo "updating from $(commit "$running") ($was) to $(commit "$new")"

# The bot is stopped while its data is copied: a copy made during a write can be corrupt.
mkdir -p backups
backup="backups/$(date +%Y%m%d-%H%M%S).tar.gz"
docker compose stop
if ! docker run --rm --user 0 --volumes-from "$(container)" --entrypoint tar "$OLD" czf - -C /app/data . >"$backup.part"; then
  echo "the backup failed; staying on the old image" >&2
  rm -f "$backup.part"
  docker tag "$OLD" "$image"
  start
  exit 1
fi
mv "$backup.part" "$backup"
chmod 600 "$backup"
find backups -name '*.tar.gz' | sort -r | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm --

start || true # a container that cannot even start is caught below
# A bot that was not connected before, because it waits for its first pairing, cannot show that the new
# image works.
if [ "$was" != healthy ]; then
  echo "updated; not checked, because the old container was $was"
  exit 0
fi
for ((i = 0; i < WAIT_S; i += 5)); do
  if [ "$(health)" = healthy ]; then
    echo "updated and healthy"
    exit 0
  fi
  sleep 5
done

# Back to the old image, with the data as it was: an older version may not read a newer database.
echo "the new image is $(health) after $WAIT_S s; going back" >&2
docker compose logs --tail 50 >&2
echo "$new" >.rejected
docker compose stop
docker run --rm -i --user 0 --volumes-from "$(container)" --entrypoint sh "$OLD" \
  -c 'find /app/data -mindepth 1 -delete && tar xzf - -C /app/data' <"$backup"
docker tag "$OLD" "$image"
start
exit 1
