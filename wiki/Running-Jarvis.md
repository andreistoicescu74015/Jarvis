This page shows how to run Jarvis by hand, on your own computer. It also has the settings and the troubleshooting for every installation. For a server that is always on, [Deploying](Deploying) is shorter: an installer does the steps below and keeps Jarvis up to date.

## What you need

- A Windows, Mac or Linux computer that stays on and does not go to sleep, because Jarvis answers only while it runs. A Raspberry Pi with a 64-bit system will do.
- [Git](https://git-scm.com/downloads), which downloads Jarvis. On Windows, type the commands of this page in Git Bash, which comes with it.
- [Docker](https://docs.docker.com/get-started/get-docker/) with Compose: on Windows and a Mac, Docker Desktop, which has both. Docker runs Jarvis in a container, which has everything the program needs. The data is kept outside of it, in a volume. On Linux, [let your user run Docker without `sudo`](https://docs.docker.com/engine/install/linux-postinstall/).
- A second WhatsApp account for the bot, with a phone number of its own, on a phone you have at hand. Jarvis connects as an unofficial app, and WhatsApp says that linking one can get the account banned, for a while or for good ([About linked devices](https://faq.whatsapp.com/378279804439436)). So do not use your own.

## Start it

1. Get the code, if you do not have it yet:

   ```sh
   git clone https://github.com/andreistoicescu74015/Jarvis.git
   cd Jarvis
   ```

2. In the folder `Jarvis`, make a file for the settings:

   ```sh
   cp .env.example .env
   ```

   Open it with a text editor: `notepad .env` on Windows, `nano .env` elsewhere. After `JARVIS_OWNER=` write your own phone number, not the one of the bot, with its country code: `JARVIS_OWNER=40712345678`, not `0712345678`. It makes you the owner.

3. On Windows and a Mac, open Docker Desktop and wait until it has started. Then start the bot and follow its log, in which it writes what it does, until it shows a QR code:

   ```sh
   docker compose up -d --build
   docker compose logs -f
   ```

4. Make the window larger until the whole code fits in it. On the phone of the bot, open Linked devices in WhatsApp, tap Link a device and scan the code. The log shows a new code before the old one runs out, so scan the last one.

5. Wait for `wa: connected` in the log, then leave the log with Ctrl+C. The bot keeps running, and later starts need no code.

6. From your own phone, send `jarvis whoami` to the bot. The answer says `(owner)`. If it does not, see [The owner](#the-owner).

After the computer has restarted, open Docker Desktop if you use it, and run `docker compose up -d` in the folder `Jarvis`. Open WhatsApp on the phone of the bot at least every 14 days, or [WhatsApp unlinks it](https://faq.whatsapp.com/1317564962315842).

When Jarvis writes "the server" in an answer, it means the computer it runs on.

## First steps

1. Save something. [Plain words](#plain-words-for-admins) are still off, so this is in the [fixed form](Fixed-form). Copy it into one message to the bot:

   ```
   jarvis save
   add Atlas/meeting
   when: every fri 14:00-16:00
   where: Room 2
   ```

   Jarvis shows what it would save. Answer `jarvis yes`, and then ask `jarvis when is the Atlas meeting?`

2. Add the bot to a group, like any other contact. It answers there at once; nothing has to be switched on.
3. Send `jarvis help` in the group, or `jarvis ajutor` for Romanian. Everybody sees what Jarvis is and how to ask. Say it also where people look first, in the description of the group and in the About text of the bot's profile, such as "Dates and deadlines: write jarvis help".
4. Make somebody else an admin with `jarvis admin add +40 712 345 678`.
5. Let the admins write in [plain words](#plain-words-for-admins), if you want that.

## The owner

The owner is one person, who [chooses the admins and controls the bot](Commands#who-can-do-what). Set `JARVIS_OWNER` before the first start. While it is empty and there is no owner, the first person who sends `jarvis admin claim` to the bot in a private chat becomes the owner.

If `jarvis whoami`, sent in a private chat, answers you without `(owner)`, set `JARVIS_OWNER` to the id from the answer. An id that ends in `@lid` means that WhatsApp hides your number, maybe because you have a username: write it with that ending.

On a server, `npm run server set JARVIS_OWNER` asks for the new value. Elsewhere, write it in `.env` and run `docker compose up -d`, because the bot reads the file only then. Send `jarvis whoami` again to check.

Jarvis remembers the owner, so emptying the setting later changes nothing. To hand the role over, set the number of the new owner.

## Plain words for admins

Without this, admins write changes in the [fixed form](Fixed-form). With it, they can also write them [in plain words](Recording-information), which GitHub Copilot, a language model, turns into the fixed form. You need a GitHub account with Copilot, of which the free plan is enough, and a token, which is a password that GitHub makes for one program:

1. Open [New fine-grained personal access token](https://github.com/settings/personal-access-tokens/new). Give it a name, such as Jarvis, and choose when it expires, which is after 30 days unless you change it.
2. Choose your own account as the resource owner, and public repositories.
3. Under Permissions, on the Account tab, add Copilot Requests.
4. Generate the token, write it in `.env` after `COPILOT_GITHUB_TOKEN=`, and run `docker compose up -d`. For a server, run `npm run server set COPILOT_GITHUB_TOKEN` instead and paste it there.
5. Send `jarvis status`: it shows whether plain words are on. Then try one of [these sentences](Recording-information#how-to-say-it).

On a personal plan, GitHub may train its models on what it receives. To stop that, set "Allow GitHub to use my data for AI model training" to Disabled in your [Copilot settings](https://github.com/settings/copilot). [SECURITY.md](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md#what-leaves-the-server) lists what Jarvis sends.

GitHub counts the use of Copilot in credits, and every plan has some for each month. `jarvis status` shows the owner how much is left. When nothing is left, plain words stop until the next month, unless you buy more.

When the token has expired, `jarvis status` tells [the owner](Commands#what-the-owner-sees), and the log has a line with `copilot: no answer`. Make a new token with the same steps. Until then, the fixed form still works.

## Settings

The settings are in the file `.env`, in the folder `Jarvis`. On a server set up by the installer, change them with [`npm run server set`](Deploying#look-after-it). A server has two more, `JARVIS_IMAGE` and `JARVIS_PING_URL`, which [Deploying](Deploying) explains.

| Variable | Default | Meaning |
| --- | --- | --- |
| `JARVIS_OWNER` | empty | The phone number of the [owner](#the-owner) with its country code, or the id that `jarvis whoami` shows. |
| `TZ` | `Europe/Bucharest` | The time zone that decides which day is today, also used in the log. |
| `COPILOT_GITHUB_TOKEN` | empty | Switches on [plain words for admins](#plain-words-for-admins). |
| `JARVIS_COPILOT_MODEL` | `auto` | The model Copilot uses. `auto` lets Copilot choose, and asks it for a capable one. Copilot Free and Student accept only `auto`; with another value, plain words stop working. |
| `JARVIS_PROFILE_NAME` | `Jarvis` | The profile name Jarvis gives the account when it has none. |
| `LOG_LEVEL` | `info` | The lowest level logged: `debug`, `info`, `warn` or `error`. |

After a change in `.env`, run `docker compose up -d`. `docker compose restart` does not read it.

To go back to a default, delete the line or leave the value empty. Only `JARVIS_PROFILE_NAME` means something when it is empty: Jarvis then never changes the profile name.

## Everyday commands

Run these in the folder `Jarvis`. On a server set up by the installer, [`npm run server`](Deploying#look-after-it) does the same from your computer.

- `docker compose ps -a` shows the [state](#the-bot-does-not-answer) of the bot.
- `docker compose logs -f` follows the log, until you press Ctrl+C.
- `git pull` and then `docker compose up -d --build` update Jarvis. [Make a backup](#backup-and-restore) first, so that you can [go back](#go-back-to-an-earlier-version).
- `docker compose stop` stops the bot, `docker compose up -d` starts it, and `docker compose restart` does both.
- `docker compose down` stops the bot and removes the container. The data stays.

`docker compose down -v` also deletes the volume: all the data, with the [daily copies](#daily-copies), and the WhatsApp session, which links Jarvis to its account.

## Health check

The container is `healthy` while the bot is connected to WhatsApp, and `unhealthy` after about three minutes without a connection, so also while it waits for the QR code to be scanned. Docker does not restart an unhealthy container: the bot connects again by itself, and waits longer between its attempts the longer the trouble lasts.

## Restarts

A program ends with a number, its exit code. Docker starts the container again after every exit code but 0, because of `restart: on-failure` in `docker-compose.yml`.

| What happened | Exit code | Result |
| --- | --- | --- |
| `docker compose stop` or `down`, or `jarvis shutdown now` | 0 | Stays down. |
| `jarvis restart` or `jarvis reset all` | 1 | Restarts. |
| `jarvis logout now` | 1 | Deletes the session, restarts and prints a new QR code. |
| The device was unlinked on the phone, or WhatsApp rejected the pairing | 1 | Deletes the session, restarts and prints a new QR code. |
| An unexpected error | 1 | Restarts. |
| The process went over the 512 MB memory limit | 137 | Restarts. |
| Another client took over the session, or the account was refused | 0 | Stays down. See [The container has stopped](#the-container-has-stopped). |

Keep that setting. With `always` or `unless-stopped`, Docker also restarts the container after the exits in the last row, and the bot would reconnect over and over to a session it has lost.

When the computer or Docker itself restarts, the container stays down, except on a server set up by the installer.

## Troubleshooting

### The container has stopped

Look at the log, with `docker compose logs` in the folder `Jarvis`, or for a server with `npm run server log`. If the bot stopped by itself, the log has a line with `wa: fatal disconnect` and a reason:

- `replaced`: another client opened the same session, for example a second bot that runs on a copy of the volume. Stop that client first.
- `forbidden`: WhatsApp refused the account with status 403. Check the account on the phone first. If it is banned, [pair another account](#pair-again-and-keep-the-data).

Without such a line, somebody stopped the bot or the computer has restarted. To start the bot again, run `docker compose up -d`, or `npm run server start` for a server.

### WhatsApp rejects the pairing

The log says `pairing rejected by WhatsApp` and the bot restarts with a new code. Remove old entries from Linked devices on the phone, then scan once. If the phone asks for a passkey, the pairing cannot finish, because Baileys, the library that connects Jarvis to WhatsApp, does not support that step: try again in a few days, or use another account.

### The bot does not answer

When one person gets no answer:

- The message has to start with `jarvis` or with a mention of the bot, in private chats too.
- A message sent more than five minutes before the bot connected again is not answered. Send it again.
- Ten messages a minute are answered for one person, and thirty for one chat. The log says when more arrive.

When nobody gets an answer, look at the state of the bot: on a server with `npm run server status` ([what the state means](Deploying#what-the-state-means)), elsewhere with `docker compose ps -a` in the folder `Jarvis`. There, STATUS says `Up` when the bot runs, with `healthy` or `unhealthy` after it, and `Exited` when it has stopped.

- If the command cannot connect to Docker, start Docker first (on Windows and a Mac, open Docker Desktop), then run `docker compose up -d`.
- If the bot has stopped, see [The container has stopped](#the-container-has-stopped).
- If it is `unhealthy`, it has no connection to WhatsApp. Look at the log: when it shows a QR code, scan it; otherwise check the internet connection.
- If it is `healthy`, restart it, because a connection can stay open without bringing messages: on a server with `npm run server stop` and then `npm run server start`, elsewhere with `docker compose restart`.

When only some answers are missing:

- A reply that could not be sent leaves a line with `wa: send failed` or `wa: a reply was not sent` in the log.
- When Jarvis answers that something went wrong, the log has a line with `a message could not be answered`, or with the name of the command and `failed`. The reason is in the same line.
- In a group where only admins can send messages, make the bot an admin of the group. In a chat with Restricted chat turned on it gets no messages, because WhatsApp keeps them from linked devices.

### Senders do not see that their message was read

- If the log has a line with `could not verify/repair read-receipts privacy`, turn on read receipts in the privacy settings of WhatsApp on the phone.
- The account needs a profile name, because Baileys does not report an unnamed account as online. Jarvis sets one, but this can fail right after pairing. In that case set the name on the phone and restart the bot.

### Pair again and keep the data

Do this only when you have to, because WhatsApp can refuse to link the account again. Send `jarvis logout now` from the phone of the owner, or remove the bot from Linked devices on its phone. The bot forgets the session and prints a new QR code in the log. The information stays.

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

On a server set up by the installer, `npm run server` [makes and restores backups](Deploying#look-after-it).

To make a backup, run this in the folder `Jarvis`. The bot is off while the data is copied, because a copy made during a write can be [corrupt](https://www.sqlite.org/howtocorrupt.html):

```sh
docker compose stop
scripts/backup.sh
docker compose up -d
```

It writes `backups/jarvis-<date>-<time>.tar.gz`, of about 2 MB with a few hundred entries. An archive on the same disk is lost with that disk; [encrypt it](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md#what-is-stored-and-how) before you copy it to another machine.

To restore one, write its name in place of `<file>`:

```sh
docker compose stop
scripts/restore.sh backups/<file>
docker compose up -d
```

`restore.sh` replaces everything in the volume, after it has copied what was there to `backups/`. This includes the daily copies: those newer than the archive are then only in the archive that `restore.sh` has just made. It reads the whole archive first, so a damaged one, or one that is not a backup of Jarvis, leaves the volume as it was. The admins are again those of the day of the archive, so look at `jarvis admin` afterwards.

To move the bot to another machine, get the code there, copy the file `.env` to its folder, because the settings are not in the archive, and restore the archive. Do not start both copies: the second one takes over the session and the first one stops.

### Go back to an earlier version

An older version may not start on the data of a newer one, so the data goes back too, and what was saved since is lost. `git reflog` lists the versions that the folder `Jarvis` has had, the newest first. Write the one you want in place of `<commit>`, and the backup you made before the update in place of `<file>`:

```sh
docker compose stop
scripts/restore.sh backups/<file>
git checkout <commit>
docker compose up -d --build
```

Before the next update, run `git checkout main`.

### Daily copies

Every day Jarvis copies `jarvis.db` to `data/backups/jarvis-<day>.db`, inside the volume, and goes on working meanwhile. It does this within an hour after midnight, or when it starts, if it was off. It keeps the last 14 copies. The folder `backups/` in the folder `Jarvis` is another one: it has the backups.

A daily copy has everything `jarvis.db` had at that moment, but not the WhatsApp session, and it is on the same disk as the data. It does not replace a backup.

When a copy cannot be made, for example because the disk is full, the log has a line with `the daily copy failed`, and `jarvis status` tells [the owner](Commands#what-the-owner-sees) from the next day on. Jarvis tries again every hour and keeps the older copies.

### Go back to the copy of a day

Do this after a mistake that `jarvis undo` cannot repair, such as `jarvis reset all`. For a mistake made on the 20th take the copy of the 20th. If it was made in the first hour after midnight, take the one of the 19th, because the copy of the 20th can be later than the mistake.

Everything in the database becomes what it was then: the information, and also the admins and the phone numbers Jarvis knows. The WhatsApp session stays, so no new QR code is needed.

1. List the copies, in the folder `Jarvis`:

   ```sh
   docker compose run --rm --no-deps --entrypoint ls jarvis data/backups
   ```

   On a server set up by the installer, open a shell with `npm run server connect` and run this there:

   ```sh
   cd /opt/jarvis
   sudo docker compose run --rm --no-deps --entrypoint ls jarvis data/backups
   ```

2. Write the day you want in place of `<day>`, such as `2026-12-20`. The commands stop the bot, make a backup of the data as it is now, replace the data with the copy if the backup worked, and start the bot:

   ```sh
   docker compose stop
   scripts/backup.sh &&
   docker compose run --rm --no-deps --entrypoint sh jarvis -c 'cp data/backups/jarvis-<day>.db data/jarvis.db && rm -f data/jarvis.db-wal data/jarvis.db-shm'
   docker compose up -d
   ```

   In the shell of the server they are:

   ```sh
   sudo ./update.sh stop
   sudo ./update.sh backup backups &&
   sudo docker compose run --rm --no-deps --entrypoint sh jarvis -c 'cp data/backups/jarvis-<day>.db data/jarvis.db && rm -f data/jarvis.db-wal data/jarvis.db-shm'
   sudo ./update.sh start
   ```

3. Look at the result with `jarvis list` and `jarvis admin`. To take all this back, [restore the backup](#backup-and-restore) that the second step made, on a server [in its shell](Deploying#go-back-to-the-data-before-an-update).

## Remove it

1. On the phone of the bot, leave the groups, delete the chats, which hold the questions of people, and remove Jarvis from Linked devices.
2. In the folder `Jarvis`, run this. It deletes the program and everything that was saved, with the daily copies:

   ```sh
   docker compose down -v
   docker image rm jarvis
   ```

3. Delete the folder. It has your phone number and the token in `.env`, and the backups you made.
4. If you made a token for GitHub Copilot, revoke it in the [settings of your GitHub account](https://github.com/settings/personal-access-tokens).

[Deploying](Deploying#remove-it) has the steps for a server.
