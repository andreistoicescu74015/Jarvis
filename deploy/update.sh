#!/usr/bin/env bash
# Everything that stops or starts Jarvis on a server goes through this script, one run at a time.
#
#   update.sh                 move to the newest image CI has published, and back if it does not connect
#   update.sh start           start the bot, also one that stopped itself
#   update.sh stop            stop it until the next start
#   update.sh backup <dir>    copy the data into <dir>
#   update.sh restore <file>  replace the data with a backup, and keep a copy of what it replaces
#
# jarvis-update.timer runs the first every five minutes. jarvis.service runs `start` whenever Docker starts.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

exec 9>.lock
if [ $# = 0 ]; then flock -n 9 || exit 0; else flock 9; fi # the timer comes back in five minutes, a person waits

export COMPOSE_PROGRESS=quiet # the journal keeps what this script says
KEEP_BACKUPS=10
WAIT_S=${WAIT_S:-240} # the health check needs up to 90 s after a start, and WhatsApp some time to connect
RUN=jarvis:current    # what docker-compose.override.yml runs. Only this script moves it: a pull never does.
OLD=jarvis:previous
SOURCE=https://github.com/andreistoicescu74015/Jarvis # the label CI puts on every image

follow=$(docker compose -f docker-compose.yml config --images) # JARVIS_IMAGE in .env
container() { docker ps -aq --filter label=com.docker.compose.project=jarvis --filter label=com.docker.compose.oneoff=False; }
running() { [ "$(docker inspect -f '{{.State.Running}}' "$(container)" 2>/dev/null)" = true ]; }
id() { docker image inspect -f '{{.Id}}' "$1" 2>/dev/null || true; }
health() { docker inspect -f '{{.State.Health.Status}}' "$(container)"; }
commit() { docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$1" | cut -c1-7; }

# A bot that this script stops is marked in .resume until it runs again. Whatever cuts a run off, the end of
# that run or the next run starts the bot.
pause() { touch .resume && docker compose stop; }
resume() { [ ! -e .resume ] || { docker compose up -d --no-build && rm .resume; }; }
trap resume EXIT

# The first run: the image that is here already, or else the one the pull brings.
[ -n "$(id $RUN)" ] || { [ -n "$(id "$follow")" ] || docker pull "$follow"; docker tag "$follow" $RUN; }

case ${1:-} in
  '') ;;
  start) touch .resume; resume; exit ;;
  stop) rm -f .resume; docker compose stop; exit ;;
  # The bot is stopped while its data is copied, because a copy made during a write can be corrupt. One that
  # was stopped already stays stopped.
  backup) ! running || pause; ./backup.sh "$2"; exit ;;
  restore) ! running || pause; ./restore.sh "$2"; exit ;;
  *) echo "update.sh does not know \"$1\"" >&2; exit 2 ;;
esac

# A bot that does not run stopped itself (`jarvis shutdown`, a session that WhatsApp ended) or was stopped
# with `stop`, and only `start` starts it.
resume
running || { echo "jarvis is stopped"; exit 0; }

# A monitor outside the house tells the owner when these calls stop, whatever the reason. An address with a
# character such as & is stored in quotes.
ping=$(sed -n 's/^JARVIS_PING_URL=//p' .env | tr -d "'")
if [ -n "$ping" ] && [ "$(health)" = healthy ]; then curl -fsS -m 10 -o /dev/null "$ping" || true; fi

docker pull -q "$follow" >/dev/null || { echo "running $(commit $RUN), $(health); could not look for a newer image"; exit 1; }
# The versions that no tag names any more are deleted: the old ones, and the ones that did not work.
docker image prune -f --filter "label=org.opencontainers.image.source=$SOURCE" >/dev/null
# So is what a copy that was cut off left behind.
docker container prune -f --filter label=com.docker.compose.project=jarvis --filter label=com.docker.compose.oneoff=True >/dev/null
rm -f backups/*.part
new=$(id "$follow")

if [ "$new" != "$(id $RUN)" ] && [ "$new" != "$(cat .rejected 2>/dev/null)" ]; then
  # Whether the new image is checked depends on what the old one was, so one that has just started gets its time.
  for ((i = 0; i < WAIT_S; i += 5)); do [ "$(health)" = starting ] || break; sleep 5; done
  was=$(health)
  echo "updating from $(commit $RUN) ($was) to $(commit "$follow")"
  # Rejected until it has connected. A run that is cut off, or that cannot copy the data, is then not
  # repeated every five minutes, and each one would stop the bot.
  echo "$new" >.rejected
  pause
  ./backup.sh backups >/dev/null || { echo "the data could not be copied, so $(commit "$follow") is not installed" >&2; exit 1; }
  find backups -name '*.tar.gz' | sort -r | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm --
  docker tag $RUN $OLD
  docker tag "$follow" $RUN
  resume
  # A bot that was not connected before, because it waits for its first pairing, cannot show that the new
  # image works.
  if [ "$was" != healthy ]; then
    rm .rejected
    echo "updated; not checked, because the old container was $was"
    exit 0
  fi
fi

# On trial: installed by this run, or by a run that was cut off before it knew.
if [ "$(id $RUN)" = "$(cat .rejected 2>/dev/null)" ]; then
  for ((i = 0; i < WAIT_S; i += 5)); do
    if [ "$(health)" = healthy ]; then
      rm .rejected
      echo "updated and healthy"
      exit 0
    fi
    sleep 5
  done
  # Back to the old image, with the data as it was: an older version may not read a newer database.
  docker compose logs --tail 50 >&2 # first, because `npm run server status` shows only the last lines
  echo "the new image is $(health) after $WAIT_S s; going back" >&2
  before=$(find backups -name '*.tar.gz' | sort | tail -1)
  pause
  docker tag $OLD $RUN
  GOING_BACK=1 ./restore.sh "$before" >/dev/null
  exit 1 # the trap starts the old image
fi

if [ "$new" = "$(id $RUN)" ]; then
  echo "running $(commit $RUN), $(health); no newer image"
else
  echo "running $(commit $RUN), $(health); the newer $(commit "$follow") did not work"
fi
