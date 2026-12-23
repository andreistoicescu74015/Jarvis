This page is about running Jarvis by hand from a clone of the repository, and has the settings and the troubleshooting for every installation. For a server that updates itself, start with [Deploying](Deploying).

Jarvis runs as one Docker Compose service named `jarvis`. You need Docker with Compose, a clone of the repository, and a phone with the WhatsApp account the bot will use.

On a server set up by the installer, use `npm run server` instead of the `docker compose` commands below; [Deploying](Deploying#look-after-it) lists its actions.

Use a separate WhatsApp account. Jarvis connects as an unofficial app, and WhatsApp says that linking one can get the account banned, temporarily or permanently ([About linked devices](https://faq.whatsapp.com/378279804439436)).

## Settings

Copy the example file, then edit `.env`:

```sh
cp .env.example .env
```

`.env.example` explains these settings. A server has two more, `JARVIS_IMAGE` and `JARVIS_PING_URL`, which [Deploying](Deploying) explains. Check these before the first start:

| Variable | Default | Meaning |
| --- | --- | --- |
| `JARVIS_OWNER` | empty | The phone number of the [owner](Using-Jarvis#roles), with its country code, or [the id that `jarvis whoami` shows](#the-owner). |
| `TZ` | `Europe/Bucharest` | The time zone that decides which day is today, also used in the log. |
| `COPILOT_GITHUB_TOKEN` | empty | Turns on [plain language for admins](#plain-language-for-admins). |
| `JARVIS_COPILOT_MODEL` | `auto` | The model Copilot uses. `auto` lets Copilot choose, and asks it for a capable one. Copilot Free and Student accept only `auto`; with another value, plain language stops working. |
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

When the token expires, the fixed form still works. `jarvis status` then tells [the owner](Using-Jarvis#what-the-owner-sees), and the log has a line with `copilot: no answer`.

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

If `jarvis whoami`, sent in a private chat, does not answer you with `(owner)`, set `JARVIS_OWNER` to the id in the answer. When the id ends in `@lid`, WhatsApp may be hiding your number because you have a username: write it with that ending.

Jarvis remembers the owner, so emptying the setting later changes nothing. To hand the role over, set the number of the new owner. On a server, `npm run server set JARVIS_OWNER` asks for the value; elsewhere, [change `.env`](#settings).

## Everyday commands

```sh
docker compose ps -a            # state, health and last exit code
docker compose logs -f          # follow the log
docker compose up -d --build    # start, or update after git pull
docker compose restart          # restart the container
docker compose stop             # stop, keep the container
docker compose down             # stop and remove the container, keep the data
```

`docker compose down -v` also deletes the volume, which holds the WhatsApp session and all the data, with the [daily copies](#daily-copies).

Docker keeps at most three log files of 10 MB each.

## Health check

The container is `healthy` while the bot is connected to WhatsApp, and `unhealthy` after about three minutes without a connection, so also while it waits for its first pairing. Docker does not restart an unhealthy container: the bot connects again by itself, and waits longer between its attempts the longer the trouble lasts.

## Restarts

The service uses `restart: on-failure`: Docker starts the container again only when the process ends with a non-zero exit code.

| What happened | Exit code | Result |
| --- | --- | --- |
| `docker compose stop` or `down`, or `jarvis shutdown` | 0 | Stays down. |
| `jarvis restart` or `jarvis reset all` | 1 | Restarts. |
| `jarvis logout` | 1 | Deletes the session, restarts and prints a new QR code. |
| The device was unlinked on the phone, or WhatsApp rejected the pairing | 1 | Deletes the session, restarts and prints a new QR code. |
| An unexpected error | 1 | Restarts. |
| The process went over the 512 MB memory limit | 137 | Restarts. |
| Another client took over the session, or the account was refused | 0 | Stays down. See [The container has stopped](#the-container-has-stopped). |

Keep this policy. With `always` or `unless-stopped`, Docker also restarts the container after the exits in the last row, and the bot would reconnect over and over to a session it has lost.

Docker does not start an `on-failure` container when the host or the Docker daemon restarts. A server set up by the installer takes care of that; anywhere else, run `docker compose up -d` again.

## Troubleshooting

### The container has stopped

`docker compose ps -a` shows the exit code. After exit code 0, `docker compose logs` has a line with `wa: fatal disconnect` and a reason, unless somebody stopped the bot:

- `replaced`: another client opened the same session, for example a second bot that runs on a copy of the volume. Stop that client, then run `docker compose up -d`.
- `forbidden`: WhatsApp refused the account with status 403. Check the account on the phone before you start the bot again. If it is banned, [pair another account](#pair-again-and-keep-the-data).

### WhatsApp rejects the pairing

The log says `pairing rejected by WhatsApp` and the bot restarts with a new code. Remove old entries from Linked devices on the phone, then scan once. If the phone asks for a passkey, the pairing cannot finish, because Baileys does not support that step: try again in a few days, or use another account.

### The bot does not answer

- First look whether it runs and is connected: on a server with `npm run server status` ([what the state means](Deploying#what-the-state-means)), elsewhere with `docker compose ps -a`. If it is `healthy` and nobody gets an answer, restart it, because a connection can stay open without bringing messages: on a server with `npm run server stop` and then `npm run server start`, elsewhere with `docker compose restart`.
- The message has to start with `jarvis` or with a mention of the bot, in private chats too.
- A message sent more than five minutes before the bot connected again is not answered. Send it again.
- Ten messages a minute are answered for one person, and thirty for one chat. The log says when more arrive.
- A reply that could not be sent leaves a line with `wa: send failed` or `wa: a reply was not sent` in the log.
- In a group where only admins can send messages, make the bot an admin of the group. In a chat with Restricted chat turned on it gets no messages, because WhatsApp keeps them from linked devices.

### Senders do not see that their message was read

- If the log has a line with `could not verify/repair read-receipts privacy`, turn on read receipts in the privacy settings of WhatsApp on the phone.
- The account needs a profile name, because Baileys does not report an unnamed account as online. Jarvis sets one, but this can fail right after pairing. In that case set the name on the phone and restart the bot.

### Pair again and keep the data

Do this only when you have to, because WhatsApp can refuse to link the account again. Send `jarvis logout` from the phone of the owner, or remove the bot from Linked devices on its phone. The bot forgets the session and prints a new QR code in the log. The information stays.

If neither works, because WhatsApp has banned the account or you have lost its number, delete the session:

```sh
docker compose stop
docker compose run --rm --no-deps --entrypoint sh jarvis -c 'rm -f data/wa-auth.db*'
docker compose up -d
```

On a server set up by the installer, open a shell with `npm run server connect` and run:

```sh
cd /opt/jarvis
sudo ./update.sh stop
sudo docker compose run --rm --no-deps --entrypoint sh jarvis -c 'rm -f data/wa-auth.db*'
sudo ./update.sh start
```

Then scan the new code in the log with another account, and add that account to the groups.

## Backup and restore

There are two ways back to earlier data. A backup is an archive of everything in the volume, for a lost disk, a failed update or another machine: you make it, and a server makes one before each update. A [daily copy](#daily-copies) is a copy of the database alone, for a mistake: the bot makes it every day.

The volume holds `jarvis.db` with the data, `wa-auth.db` with the WhatsApp session, and the daily copies of `jarvis.db`. Keep the backups private: [SECURITY.md](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md#what-is-stored-and-how) says what somebody could do with them.

Stop the bot before you copy the volume. SQLite [warns](https://www.sqlite.org/howtocorrupt.html) that a copy made during a write can mix old and new content and be corrupt.

```sh
docker compose stop
scripts/backup.sh
docker compose up -d
```

Run it in the folder of `docker-compose.yml`. It writes `backups/jarvis-<date>-<time>.tar.gz`; pass another folder as its argument to change the place. With a few hundred entries it is about 2 MB, most of it the daily copies. An archive on the same disk is lost with that disk; [encrypt it](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md#what-is-stored-and-how) before you copy it to another machine.

To restore:

```sh
docker compose stop
scripts/restore.sh backups/jarvis-20261218-180000.tar.gz
docker compose up -d
```

`restore.sh` replaces everything in the volume, after it has copied what was there to `backups/`. This includes the daily copies: those newer than the archive are then only in the archive that `restore.sh` has just made. It reads the whole archive first, so a damaged one, or one that is not a backup of Jarvis, leaves the volume as it was. The admins are again those of the day of the archive, so look at `jarvis admin` afterwards.

To move the bot to another machine, restore the archive there. Do not start both copies: the second one takes over the session and the first one stops.

On Windows, run the scripts from Git Bash.

### Daily copies

Every day Jarvis copies `jarvis.db` to `data/backups/jarvis-<day>.db`, inside the volume, and goes on working meanwhile. It does this within an hour after midnight, or when it starts, if it was off. It keeps the last 14 copies. The folder `backups/` next to `docker-compose.yml` is another one: it has the backups.

A daily copy has everything `jarvis.db` had at that moment, but not the WhatsApp session, and it is on the same disk as the data. It does not replace a backup.

When a copy cannot be made, for example because the disk is full, the log has a line with `the daily copy failed`, and `jarvis status` tells [the owner](Using-Jarvis#what-the-owner-sees) from the next day on. Jarvis tries again every hour and keeps the older copies.

### Go back to the copy of a day

Do this after a mistake that `jarvis undo` cannot repair, such as `jarvis reset all`. For a mistake made on the 20th take the copy of the 20th. If it was made in the first hour after midnight, take the one of the 19th, because the copy of the 20th can be later than the mistake.

Everything in the database becomes what it was then: the information, and also the admins and the phone numbers Jarvis knows. The WhatsApp session stays, so no new QR code is needed. The steps list the copies, stop the bot, make a backup of the data as it is now, put the copy in its place if that worked, and start the bot. Write the day you want instead of `2026-12-20`:

```sh
docker compose run --rm --no-deps --entrypoint ls jarvis data/backups
docker compose stop
scripts/backup.sh &&
docker compose run --rm --no-deps --entrypoint sh jarvis -c 'cp data/backups/jarvis-2026-12-20.db data/jarvis.db && rm -f data/jarvis.db-wal data/jarvis.db-shm'
docker compose up -d
```

On a server set up by the installer, open a shell with `npm run server connect` and run:

```sh
cd /opt/jarvis
sudo docker compose run --rm --no-deps --entrypoint ls jarvis data/backups
sudo ./update.sh stop
sudo ./update.sh backup backups &&
sudo docker compose run --rm --no-deps --entrypoint sh jarvis -c 'cp data/backups/jarvis-2026-12-20.db data/jarvis.db && rm -f data/jarvis.db-wal data/jarvis.db-shm'
sudo ./update.sh start
```

Do not leave out the `rm`. A bot that was killed leaves its last changes in `jarvis.db-wal`, and SQLite would write them into the copy and damage it.

Then look at the result with `jarvis list` and `jarvis admin`. To take all this back, restore the backup that the steps made.
