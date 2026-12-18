#!/usr/bin/env bash
# Sets up an Ubuntu machine to run Jarvis and to keep it up to date. Run it as root, in a terminal:
#
#   curl -fsSLO https://raw.githubusercontent.com/andreistoicescu74015/Jarvis/main/deploy/install.sh
#   sudo bash install.sh
#
# Running it again updates the files in /opt/jarvis and keeps the settings and the data.
set -euo pipefail

SOURCE=${JARVIS_SOURCE:-https://raw.githubusercontent.com/andreistoicescu74015/Jarvis/main}
DIR=/opt/jarvis

[ "$(id -u)" = 0 ] || { echo "run this with sudo" >&2; exit 1; }

# Asked first, so that the rest runs unattended.
owner=
if [ ! -f "$DIR/.env" ]; then
  read -r -p "Phone number of the owner, with country code (40712345678): " owner </dev/tty
  owner=${owner//[^0-9]/}
  [ "${#owner}" -ge 8 ] || { echo "that is not a phone number with its country code" >&2; exit 1; }
fi

if ! command -v docker >/dev/null; then
  echo "Installing Docker from its own apt repository..."
  apt-get update -qq
  apt-get install -y -qq ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  cat >/etc/apt/sources.list.d/docker.sources <<REPO
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
REPO
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

install -m 0755 -d "$DIR"
curl -fsSL "$SOURCE/docker-compose.yml" -o "$DIR/docker-compose.yml"
curl -fsSL "$SOURCE/deploy/update.sh" -o "$DIR/update.sh"
curl -fsSL "$SOURCE/scripts/backup.sh" -o "$DIR/backup.sh"
curl -fsSL "$SOURCE/scripts/restore.sh" -o "$DIR/restore.sh"
chmod 755 "$DIR"/*.sh
for unit in jarvis.service jarvis-update.service jarvis-update.timer; do
  curl -fsSL "$SOURCE/deploy/$unit" -o "/etc/systemd/system/$unit"
done

if [ ! -f "$DIR/.env" ]; then
  install -m 0600 /dev/null "$DIR/.env"
  curl -fsSL "$SOURCE/.env.example" | sed "s/^JARVIS_OWNER=.*/JARVIS_OWNER=$owner/" >"$DIR/.env"
  printf '\n# The image to run; docker-compose.yml reads this.\nJARVIS_IMAGE=ghcr.io/andreistoicescu74015/jarvis:main\n' >>"$DIR/.env"
fi

cd "$DIR"
docker compose pull
systemctl daemon-reload
systemctl enable jarvis.service jarvis-update.timer
systemctl start jarvis.service jarvis-update.timer # on its own: `enable --now` hides a start that failed

cat <<DONE

Jarvis is running. On the first start it prints a QR code; scan it with the WhatsApp account of the bot:

  sudo docker compose -f $DIR/docker-compose.yml logs -f

Settings are in $DIR/.env. After a change: cd $DIR && sudo docker compose up -d --no-build
DONE
