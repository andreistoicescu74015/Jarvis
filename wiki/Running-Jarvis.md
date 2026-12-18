Jarvis runs as one Docker Compose service named `jarvis`. You need Docker with Compose, a clone of the repository, and a phone with the WhatsApp account the bot will use.

Use a separate WhatsApp account. Jarvis connects as an unofficial app, and WhatsApp says that linking one can get the account banned, temporarily or permanently ([About linked devices](https://faq.whatsapp.com/378279804439436)).

## Settings

Copy the example file, then edit `.env`:

```sh
cp .env.example .env
```

`.env.example` documents every variable, and each has a default. Check these before the first start:

| Variable | Default | Meaning |
| --- | --- | --- |
| `JARVIS_ADMINS` | empty | The [admins](Commands#roles), as phone numbers with their country code, separated by commas. |
| `TZ` | `Europe/Bucharest` | The time zone of scheduled messages. |
| `JARVIS_PREFIX` | `jarvis` | The word that addresses the bot. |
| `JARVIS_PROFILE_NAME` | `Jarvis` | The profile name Jarvis gives the account when it has none. |
| `LOG_LEVEL` | `info` | The lowest level logged: `debug`, `info`, `warn` or `error`. |
| `GITHUB_MODELS_TOKEN` | empty | Leave it empty. GitHub [retired GitHub Models](https://docs.github.com/en/github-models), the default AI provider, on 30 July 2026. |

To go back to a default, delete the line. An empty value is not always the default: with `JARVIS_PREFIX=` the bot answers only to mentions, and with `JARVIS_DB=` or `JARVIS_AUTH_DB=` it opens a temporary database that is lost at the next restart.

`docker compose up -d` applies a change in `.env` by recreating the container. `docker compose restart` does not.

## First pairing

1. Build the image and start the bot with `docker compose up -d --build`.
2. Follow the log with `docker compose logs -f` until it prints a QR code.
3. On the phone, open Linked devices in WhatsApp, tap Link a device and scan the code.
4. Wait for `wa: connected` in the log, then leave the log with Ctrl+C. The bot keeps running.

The first code is replaced after 60 seconds and each later one after 20 seconds. The log prints every new code, so scan the last one.

The session is stored in the `jarvis-data` volume, so later starts need no code. Open WhatsApp on the phone at least every 14 days, which is [what WhatsApp requires](https://faq.whatsapp.com/1317564962315842) to keep linked devices connected.

## First admin

Set `JARVIS_ADMINS` before the first pairing. If it is empty, the first person who sends `jarvis admin claim` to the bot in a private chat becomes its admin.

Then add the bot's account to a group from WhatsApp and send `jarvis groups activate` there. [Commands](Commands#groups) describes activation.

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
| Another client took over the session, the account was refused, or the server reported an internal error | 0 | Stays down. See [The container has stopped](#the-container-has-stopped). |

Keep this policy. With `always` or `unless-stopped`, Docker also restarts the container after the exits in the last row, and the bot would reconnect over and over to a session it has lost.

Docker does not start an `on-failure` container when the host or the Docker daemon restarts. Have the host run `docker compose up -d` at startup. On Windows, `scripts/start.ps1` waits up to five minutes for Docker and then runs that command; register it in Task Scheduler with a logon trigger. Run it with PowerShell 7 (`pwsh`), because in Windows PowerShell 5.1 the script ends at the first check that finds Docker not ready.

## Troubleshooting

### The container has stopped

`docker compose ps -a` shows the exit code. After exit code 0, `docker compose logs` has a line with `wa: fatal disconnect` and a reason, unless somebody stopped the bot:

- `replaced`: another client opened the same session, for example a second bot that runs on a copy of the volume. Stop that client, then run `docker compose up -d`.
- `forbidden`: WhatsApp refused the account with status 403. Check the account on the phone before you start the bot again.
- `badSession`: the server reported an internal error with status 500. This does not mean that the stored session is broken, so run `docker compose up -d`. If the error comes back, [pair again](#pair-again-and-keep-the-data).

### WhatsApp rejects the pairing

The log says `pairing rejected by WhatsApp` and the bot restarts with a new code. Remove old entries from Linked devices on the phone, then scan once.

### The bot does not answer

- The message has to start with the prefix followed by a space, or mention the bot.
- In a group, an admin has to [activate the bot](Commands#groups) first.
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
tar tzf backups/jarvis-20261218-180000.tar.gz    # check that the archive is readable
docker compose down
scripts/restore.sh backups/jarvis-20261218-180000.tar.gz
docker compose up -d
```

`restore.sh` empties the volume before it opens the archive. If the archive cannot be read, the old content is already gone.

Both scripts use the volume `jarvis_jarvis-data`. The first part is the Compose project name, which comes from the folder name. If your folder is not named `Jarvis`, find the volume with `docker volume ls` and set it: `JARVIS_VOLUME=<name> scripts/backup.sh`.

To move the bot to another machine, restore the archive there. Compose warns that it did not create the volume, and uses it. Do not start both copies: the second one takes over the session and the first one stops.

### Git Bash on Windows

Git Bash rewrites the container paths in both scripts. `backup.sh` then fails, and `restore.sh` empties the volume and fails. Turn the rewriting off for the command:

```sh
MSYS_NO_PATHCONV=1 scripts/backup.sh
MSYS_NO_PATHCONV=1 scripts/restore.sh backups/jarvis-20261218-180000.tar.gz
```

Keep the archive folder on a drive, such as `/d/backups`. An archive written to `/tmp` this way stays inside the Docker virtual machine.
