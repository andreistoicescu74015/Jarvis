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
  until [[ $owner =~ ^[1-9][0-9]{7,14}$ ]]; do
    read -r -p "Your phone number, with the country code (40712345678, not 0712345678): " owner </dev/tty
    owner=${owner//[^0-9]/}
    owner=${owner#00}
  done
fi

if ! command -v docker >/dev/null; then
  echo "Installing Docker from its own apt repository..."
  apt-get -o DPkg::Lock::Timeout=300 update -qq
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq ca-certificates curl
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
  apt-get -o DPkg::Lock::Timeout=300 update -qq
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
if [[ $(command -v docker) == */snap/bin/* ]]; then
  echo "Docker is installed here as a snap, which cannot read $DIR. If you do not need its containers, remove it (sudo snap remove docker) and run this again." >&2
  exit 1
elif ! docker compose version >/dev/null 2>&1; then
  echo "Docker is installed here without Compose. Add it (for the Docker of Ubuntu: sudo apt install docker-compose-v2) and run this again." >&2
  exit 1
fi

# Everything is downloaded before anything is created, so a download that fails changes nothing.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for file in .env.example docker-compose.yml deploy/docker-compose.override.yml deploy/update.sh scripts/backup.sh \
  scripts/restore.sh deploy/jarvis.service deploy/jarvis-update.service deploy/jarvis-update.timer; do
  curl -fsSL "$SOURCE/$file" -o "$tmp/${file##*/}"
done
# `install` puts a new file in the place of the old one, so an update.sh that is running reads its own to the end.
install -m 0755 -d "$DIR"
install -m 0644 "$tmp"/docker-compose*.yml "$DIR"
install -m 0755 "$tmp"/*.sh "$DIR"
install -m 0644 "$tmp"/jarvis* /etc/systemd/system
if [ ! -f "$DIR/.env" ]; then
  install -m 0600 /dev/null "$DIR/.env"
  sed "s/^JARVIS_OWNER=.*/JARVIS_OWNER=$owner/" "$tmp/.env.example" >"$DIR/.env"
  printf '\n# The image to follow; update.sh reads this.\nJARVIS_IMAGE=ghcr.io/andreistoicescu74015/jarvis:main\n' >>"$DIR/.env"
fi

systemctl daemon-reload
systemctl reenable jarvis.service jarvis-update.timer # also drops what an older version of a unit was enabled for
systemctl start jarvis-update.timer
"$DIR/update.sh" start # with the lock of update.sh, and with the image it has checked

cat <<DONE

Jarvis is running. On the first start its log shows a QR code, to scan with the phone of the bot:

  npm run server log                              on your own computer
  cd $DIR && sudo docker compose logs -f   here on the server

The settings are in $DIR/.env. To change one, run npm run server set <name> on your own computer, or edit the
file here and run sudo $DIR/update.sh start
DONE
