Jarvis runs as one Docker Compose service named `jarvis`. You need Docker with Compose, a clone of the repository, and a phone with the WhatsApp account the bot will use.

Use a separate WhatsApp account. Jarvis connects as an unofficial app, and WhatsApp says that linking one can get the account banned, temporarily or permanently ([About linked devices](https://faq.whatsapp.com/378279804439436)).

## On a server that updates itself

On an Ubuntu machine, the installer sets up Docker, asks for the phone number of the owner, and starts Jarvis:

```sh
curl -fsSLO https://raw.githubusercontent.com/andreistoicescu74015/Jarvis/main/deploy/install.sh
sudo bash install.sh
```

Then show the log and scan the QR code, as in [First pairing](#first-pairing):

```sh
sudo docker compose -f /opt/jarvis/docker-compose.yml logs -f
```

Everything is in `/opt/jarvis`: the settings in `.env`, the Compose file, and the scripts. Run the installer again to update these files; it keeps the settings and the data.

### From your own computer

A clone of the repository on your computer can do all this over SSH. It needs Node.js and a login on the server with an SSH key. Name the server in a file `.env.server`, which Git ignores:

```
JARVIS_SERVER=user@server.local
```

| Command | What it does |
| --- | --- |
| `npm run server install` | Runs the installer above. |
| `npm run server log` | Follows the log, which also shows the QR code. |
| `npm run server status` | Shows the state after each of the last checks for a new image. `healthy` means connected to WhatsApp. |
| `npm run server update` | Looks for a new image now. |
| `npm run server set <name>` | Asks for the value of one [setting](#settings), then restarts the bot with it. |
| `npm run server backup` | Copies the data of the server to `backups/` on your computer. The bot stops for a few seconds. |
| `npm run server restore <file>` | Replaces the data on the server with a backup. |
| `npm run server connect` | Opens a shell on the server. |

All except `status` and `connect` ask for your `sudo` password, so run them in a terminal.

### How it updates

When a change reaches `main` and all checks pass, GitHub builds an image and publishes it as `ghcr.io/andreistoicescu74015/jarvis:main`. The server looks for a new image every five minutes. It asks GitHub; GitHub cannot reach the server, so no port has to be open.

When there is a new image, `/opt/jarvis/update.sh` stops the bot, copies the data to `/opt/jarvis/backups` and starts the new image. If the bot was connected before and the new image does not connect within four minutes, the script goes back to the old image and the old data, and does not try that image again. The last ten copies are kept.

```sh
systemctl list-timers jarvis-update.timer       # when it looks next
journalctl -u jarvis-update.service -e          # what it did
sudo systemctl disable --now jarvis-update.timer   # stop updating
```

A bot stopped with `jarvis shutdown` is not updated and stays stopped until the machine restarts or somebody starts it.

Every image is signed with where it was built. To check one, with the GitHub CLI:

```sh
gh attestation verify oci://ghcr.io/andreistoicescu74015/jarvis:main --repo andreistoicescu74015/Jarvis
```

The rest of this page describes running it by hand from a clone of the repository. On a server, run the `docker compose` commands in `/opt/jarvis` with `sudo`, and use `--no-build` with `up`.

## Settings

Copy the example file, then edit `.env`:

```sh
cp .env.example .env
```

`.env.example` documents every variable, and each has a default. Check these before the first start:

| Variable | Default | Meaning |
| --- | --- | --- |
| `JARVIS_OWNER` | empty | The phone number of the [owner](Using-Jarvis#roles), with its country code. |
| `TZ` | `Europe/Bucharest` | The time zone that decides which day is today, also used in the log. |
| `COPILOT_GITHUB_TOKEN` | empty | Turns on [plain language for admins](#plain-language-for-admins). |
| `JARVIS_PREFIX` | `jarvis` | The word that addresses the bot. |
| `JARVIS_PROFILE_NAME` | `Jarvis` | The profile name Jarvis gives the account when it has none. |
| `LOG_LEVEL` | `info` | The lowest level logged: `debug`, `info`, `warn` or `error`. |

To go back to a default, delete the line or leave the value empty. Only `JARVIS_PROFILE_NAME` means something when it is empty: Jarvis then never changes the profile name.

`docker compose up -d` applies a change in `.env` by recreating the container. `docker compose restart` does not.

### Plain language for admins

With a GitHub token, admins can [write changes in plain words](Recording-information#in-plain-words), and GitHub Copilot turns them into the fixed form. It needs a GitHub account with Copilot; the free plan is enough. To make a token:

1. Open [New fine-grained personal access token](https://github.com/settings/personal-access-tokens/new).
2. Choose your own account as the resource owner, and public repositories.
3. Under Permissions, on the Account tab, add Copilot Requests.
4. Generate the token and set it as `COPILOT_GITHUB_TOKEN` in `.env`. For a server, run `npm run server set COPILOT_GITHUB_TOKEN` and paste it there.

On a personal plan, GitHub may train its models on what it receives. To stop that, set "Allow GitHub to use my data for AI model training" to Disabled in your [Copilot settings](https://github.com/settings/copilot). [SECURITY.md](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md#what-leaves-the-server) lists what Jarvis sends.

When the token expires, the fixed form still works and the log has a line with `copilot: no answer`.

## First pairing

1. Build the image and start the bot with `docker compose up -d --build`.
2. Follow the log with `docker compose logs -f` until it prints a QR code.
3. On the phone, open Linked devices in WhatsApp, tap Link a device and scan the code.
4. Wait for `wa: connected` in the log, then leave the log with Ctrl+C. The bot keeps running.

The first code is replaced after 60 seconds and each later one after 20 seconds. The log prints every new code, so scan the last one.

The session is stored in the `jarvis-data` volume, so later starts need no code. Open WhatsApp on the phone at least every 14 days, which is [what WhatsApp requires](https://faq.whatsapp.com/1317564962315842) to keep linked devices connected.

## The owner

Set `JARVIS_OWNER` before the first pairing. If it is empty, the first person who sends `jarvis admin claim` to the bot in a private chat becomes the owner. The owner then adds the admins with `jarvis admin add`.

Then add the bot's account to a group from WhatsApp. It answers there at once; nothing has to be turned on.

## Everyday commands

```sh
docker compose ps -a            # state, health and last exit code
docker compose logs -f          # follow the log
docker compose up -d --build    # start, or update after git pull
docker compose restart          # restart the container
docker compose stop             # stop, keep the container
docker compose down             # stop and remove the container, keep the data
```

`docker compose down -v` also deletes the volume, which holds the WhatsApp session and all the data.

Docker keeps at most three log files of 10 MB each.

## Health check

While it is connected to WhatsApp, the bot writes the current time to `data/health` every 20 seconds. Every 30 seconds Docker runs `src/health-check.js`, which fails when that time is missing or older than two minutes. After three failures in a row `docker compose ps` shows the container as `unhealthy`.

A container that waits for its first pairing also becomes `unhealthy`, because only the first 90 seconds are exempt. It becomes `healthy` after the scan.

Docker does not restart an unhealthy container. The bot handles lost connections itself, as the next section describes.

## Restarts

The service uses `restart: on-failure`: Docker starts the container again only when the process ends with a non-zero exit code.

| What happened | Exit code | Result |
| --- | --- | --- |
| `docker compose stop` or `down`, or `jarvis shutdown` | 0 | Stays down. |
| `jarvis restart` or `jarvis reset all` | 1 | Restarts. |
| `jarvis logout` | 1 | Deletes the session, restarts and prints a new QR code. |
| The connection was lost and ten reconnects failed | 1 | Restarts. |
| The device was unlinked on the phone, or WhatsApp rejected the pairing | 1 | Deletes the session, restarts and prints a new QR code. |
| An unexpected error | 1 | Restarts. |
| The process went over the 512 MB memory limit | 137 | Restarts. |
| Another client took over the session, or the account was refused | 0 | Stays down. See [The container has stopped](#the-container-has-stopped). |

Keep this policy. With `always` or `unless-stopped`, Docker also restarts the container after the exits in the last row, and the bot would reconnect over and over to a session it has lost.

Docker does not start an `on-failure` container when the host or the Docker daemon restarts. Have the host run `docker compose up -d` at startup.

## Troubleshooting

### The container has stopped

`docker compose ps -a` shows the exit code. After exit code 0, `docker compose logs` has a line with `wa: fatal disconnect` and a reason, unless somebody stopped the bot:

- `replaced`: another client opened the same session, for example a second bot that runs on a copy of the volume. Stop that client, then run `docker compose up -d`.
- `forbidden`: WhatsApp refused the account with status 403. Check the account on the phone before you start the bot again.

### WhatsApp rejects the pairing

The log says `pairing rejected by WhatsApp` and the bot restarts with a new code. Remove old entries from Linked devices on the phone, then scan once.

### The bot does not answer

- The message has to start with `jarvis` or with a mention of the bot, in private chats too.
- A message sent while the bot was disconnected is never answered. Send it again.
- A reply that could not be sent leaves a line with `wa: send failed` in the log.

### Senders do not see that their message was read

- `JARVIS_READ_RECEIPTS` has to be `on`, which is the default.
- If the log has a line with `could not verify/repair read-receipts privacy`, turn on read receipts in the privacy settings of WhatsApp on the phone.
- The account needs a profile name, because Baileys does not report an unnamed account as online. Jarvis sets one, but this can fail right after pairing. In that case set the name on the phone and restart the bot.

### Pair again and keep the data

```sh
docker compose stop
docker compose run --rm jarvis sh -c "rm -f data/wa-auth.db*"
docker compose up -d
```

This deletes only the stored session. Remove the old entry from Linked devices on the phone, then follow [First pairing](#first-pairing) from step 2.

## Backup and restore

The volume holds `jarvis.db` with the data and `wa-auth.db` with the WhatsApp session. Neither is encrypted, and whoever has `wa-auth.db` can connect as the bot's account, so keep the archives private.

Stop the bot before you copy the volume. SQLite [warns](https://www.sqlite.org/howtocorrupt.html) that a copy made during a write can mix old and new content and be corrupt.

```sh
docker compose stop
scripts/backup.sh
docker compose up -d
```

The script writes `backups/jarvis-<date>-<time>.tar.gz`; pass another folder as its argument to change the place. Copy the archive to another machine.

To restore:

```sh
docker compose down
scripts/restore.sh backups/jarvis-20261218-180000.tar.gz
docker compose up -d
```

`restore.sh` replaces everything in the volume. It reads the whole archive first, so a damaged one leaves the volume as it was.

Both scripts use the volume `jarvis_jarvis-data`. The first part is the Compose project name, which comes from the folder name. If your folder is not named `Jarvis`, find the volume with `docker volume ls` and set it: `JARVIS_VOLUME=<name> scripts/backup.sh`.

To move the bot to another machine, restore the archive there. Compose warns that it did not create the volume, and uses it. Do not start both copies: the second one takes over the session and the first one stops.

On Windows, run the scripts from Git Bash and keep the archive folder on a drive, such as `/d/backups`. An archive written to `/tmp` stays inside the Docker virtual machine.
