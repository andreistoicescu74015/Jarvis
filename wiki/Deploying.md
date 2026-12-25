This page shows how to put Jarvis on a server, a machine that is always on. An installer does most of it, and afterwards the server installs every new version by itself. So whoever can change the code of Jarvis on GitHub [controls your bot too](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md#who-controls-the-bot). Without a server, or to choose each version yourself, [run Jarvis by hand](Running-Jarvis) instead.

You type the commands on your own computer, and `npm run server` runs them on the server over SSH. On Windows, type them in Git Bash, which comes with Git.

## What you need

The server:

- Ubuntu on a 64-bit Intel or AMD processor: `uname -m` answers `x86_64`. The installer does not work on a Raspberry Pi, which has another kind: [run Jarvis by hand](Running-Jarvis) there. Jarvis uses at most 512 MB of memory.
- the user that you made when you installed Ubuntu, or another one in the groups `sudo` and `adm`. A command with `sudo` in front runs as the administrator, and asks for the password of this user.
- an SSH server, through which your computer reaches it, and `curl`. Ubuntu Desktop comes without them: run `sudo apt install openssh-server curl` on it first.

A second WhatsApp account for the bot, with a phone number of its own, on a phone you have at hand. Do not use your own account, because WhatsApp [can ban accounts](Running-Jarvis#what-you-need) that use an unofficial app. Open WhatsApp on that phone at least every 14 days, or [WhatsApp unlinks the bot](https://faq.whatsapp.com/1317564962315842).

Your computer:

- [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org) 24 or newer
- SSH access to the server with a key, which the next steps make

Make the key once. Press Enter at each question, but answer `n` if it asks `Overwrite (y/n)?`, because then you have a key already:

```sh
ssh-keygen -t ed25519
```

Then copy the key to the server. In place of `user@server.local` write your own user and the name of your server: a terminal on the server shows both in front of each command, such as `ana@office`, which makes `ana@office.local`. Answer `yes` if it asks whether to go on connecting, and type the password of the user, which does not show as you type:

```sh
ssh user@server.local "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys" < ~/.ssh/id_ed25519.pub
```

If the name is not found, use the first address that `hostname -I` shows on the server, as in `ana@192.168.1.20`.

## Install

1. Get the code, if you do not have it yet, and go into its folder:

   ```sh
   git clone https://github.com/andreistoicescu74015/Jarvis.git
   cd Jarvis
   ```

2. Name the server in the file `.env.server`, again with your own user and server in place of `user@server.local`:

   ```sh
   echo "JARVIS_SERVER=user@server.local" > .env.server
   ```

3. Run the installer. It asks for the password of your user on the server, and for your own phone number, which makes you the [owner](Commands#who-can-do-what). Write the number with its country code: `40712345678`, not `0712345678`. The installer adds Docker, the program that runs Jarvis, if it is missing, and starts Jarvis.

   ```sh
   npm run server install
   ```

4. Link the bot to WhatsApp. Open its log, in which it writes what it does. It shows a QR code:

   ```sh
   npm run server log
   ```

   Make the window larger until the whole code fits in it. On the phone of the bot, open Linked devices in WhatsApp, tap Link a device and scan the last code. When the log says `wa: connected`, leave it with Ctrl+C. The bot keeps running.

5. From your own phone, send `jarvis whoami` to the bot. The answer says `(owner)`. If it does not, see [The owner](Running-Jarvis#the-owner).

6. After five minutes, check that the server sees it too. The last line says `healthy`, which means connected to WhatsApp:

   ```sh
   npm run server status
   ```

Then take the [first steps](Running-Jarvis#first-steps): save something, add the bot to a group, choose the admins, and let them write in plain words.

## Look after it

Run these on your computer, in the folder `Jarvis`. The ones marked with * ask for the password of your user on the server.

| Command | What it does |
| --- | --- |
| `npm run server status` | Shows the state after each of the last checks for a new version. |
| `npm run server log` * | Follows the log. Ctrl+C leaves it. |
| `npm run server update` * | Looks for a new version now. |
| `npm run server set <name>` * | Asks for the value of one [setting](Running-Jarvis#settings), then restarts the bot with it. An empty value goes back to the default. Do not empty `JARVIS_IMAGE`, which names the version to install. |
| `npm run server stop` *, `npm run server start` * | Stops the bot, and starts it again. A stopped bot is not updated. It starts by itself when the server or Docker restarts. |
| `npm run server backup` * | Copies the data to `backups/` on your computer. The bot stops for a few seconds. |
| `npm run server restore <file>` * | Replaces the data on the server with a backup. What it replaces is first copied to `/opt/jarvis/backups`. |
| `npm run server install` * | Updates the scripts in `/opt/jarvis`. It keeps the settings and the data, and starts the bot if it was stopped. |
| `npm run server connect` | Opens a shell on the server, for commands that run there. `exit` closes it. |

Make a backup now and then, and before you change something by hand. It holds the WhatsApp session, which links the bot to its account, so keep it private. The [daily copies](Running-Jarvis#daily-copies) that the bot makes of its database stay on the server and do not replace it.

The bot updates itself, but the scripts in `/opt/jarvis`, Ubuntu and Docker are yours to update. For the scripts, run `npm run server install` from time to time, because nothing tells you when they have changed. Ubuntu installs its security updates by itself; for the rest, run `sudo apt update && sudo apt upgrade` on the server from time to time, and `sudo reboot` when the server says `System restart required` at login. The bot starts again by itself.

### Get told when it is down

A bot that is off cannot tell you so. A monitor outside your house can, whatever the reason: a lost session, no internet, no power. Make a check at a service such as [Healthchecks](https://healthchecks.io), with a period of five minutes and a grace time of fifteen, and give its address to the server:

```sh
npm run server set JARVIS_PING_URL
```

The server opens that address every five minutes while the bot is connected to WhatsApp. The service learns the internet address of your server and whether the bot works, and nothing else.

### What the state means

| `npm run server status` says | Meaning |
| --- | --- |
| `running 1a2b3c4, healthy` | Connected to WhatsApp. `1a2b3c4` is the version, named after its last change of the code (a commit). |
| `running 1a2b3c4, starting` | Started less than three minutes ago. If the next checks say it too, the bot cannot start: look at the log. |
| `running 1a2b3c4, unhealthy` | Not connected. It waits for a QR code to be scanned, or WhatsApp or the internet is not reachable. Look at the log. |
| `jarvis is stopped` | Somebody stopped it, or it lost its session. See [The container has stopped](Running-Jarvis#the-container-has-stopped). |
| `updated and healthy` | A new version was installed and is connected. |
| `updated; not checked` | A new version was installed, but the old one was not connected, so the server could not tell whether the new one works. The next line that starts with `running` says how the bot is. |
| `the new image is ... going back` | A new version did not connect. The old one runs again, and that version is not tried twice. |
| `the newer 1a2b3c4 did not work` | The same, at each later check, until there is a newer version. To try it once more, run `sudo rm /opt/jarvis/.rejected` on the server. |
| `the data could not be copied` | The disk is probably full. The bot runs on the old version. Free some space, then remove `.rejected` as above. |
| `could not look for a newer image` | GitHub gave no answer, for example because the server has no internet, or `JARVIS_IMAGE` names a version that has no image. The state of the bot is in the same line. |

## When something goes wrong

[Troubleshooting](Running-Jarvis#troubleshooting) covers a bot that does not answer, has stopped or has to be paired again.

### Go back to an earlier version

1. Make a backup with `npm run server backup`.
2. Find the full commit of the version you want in [the list of commits](https://github.com/andreistoicescu74015/Jarvis/commits/main). Choose one with a green check mark, because a commit whose checks failed or were cut short has no image. The copy button next to a commit gives it.
3. Run `npm run server set JARVIS_IMAGE` and enter `ghcr.io/andreistoicescu74015/jarvis:sha-<commit>`.
4. Run `npm run server update`, which installs it.

Do not go back further than commit `e03b0f9`: older versions do not check the form of the database, and can misread it.

A version from before a change in that form does not start on the present data. If the bot was connected, the server then goes back by itself, and `npm run server status` says `the newer 1a2b3c4 did not work`. If it was not, that version stays, and the bot is down.

To run such a version, the data has to go back too, and what was saved since is lost. After the four steps, choose [a backup](#go-back-to-the-data-before-an-update) from the time when that version ran, and run this on the server:

```sh
cd /opt/jarvis
sudo ./update.sh stop
sudo ./update.sh restore backups/<file>
sudo docker tag ghcr.io/andreistoicescu74015/jarvis:sha-<commit> jarvis:current
sudo ./update.sh start
```

The server gets no more updates while `JARVIS_IMAGE` names one version, also when that version did not start. To follow `main` again, set it to `ghcr.io/andreistoicescu74015/jarvis:main`.

### Go back to the data before an update

Before each update the server makes a backup in `/opt/jarvis/backups`. To see these backups, open a shell with `npm run server connect` and run:

```sh
cd /opt/jarvis
sudo ls backups
```

The names have the time of the server. In the same shell, `sudo journalctl -u jarvis-update.service | grep updating` shows when each version was replaced; the backup from that moment has the last data of that version. To go back to one, write its name in place of `<file>`:

```sh
sudo ./update.sh restore backups/<file>
```

After a restore, [the admins are those of that day](Running-Jarvis#backup-and-restore) too.

After a mistake in the information, go back to [the copy of a day](Running-Jarvis#go-back-to-the-copy-of-a-day) instead: it leaves the WhatsApp session as it is.

### Move to another server

1. Run `npm run server stop`, then `npm run server backup`. The bot stays stopped, so the two never run at the same time.
2. Change `.env.server` to the new server and run `npm run server install`.
3. Run `npm run server restore backups/<file>`. The session is in the backup, so no new QR code is needed. Then set the other settings again, such as the token: a backup does not hold them.
4. Open a shell on the old server with `ssh user@old-server.local`, because `npm run server connect` now opens the new one, and run the commands of [Remove it](#remove-it) there. Leave out its other steps, because the new server uses the same WhatsApp account and token. If the old bot stays, it starts again when that server restarts, and the two fight over the session.

### Remove it

1. On the phone of the bot, leave the groups, delete the chats, which hold the questions of people, and remove Jarvis from Linked devices.
2. Open a shell on the server with `npm run server connect` and run this. It deletes all the data, the backups on the server too:

   ```sh
   sudo systemctl disable --now jarvis-update.timer jarvis.service
   cd /opt/jarvis && sudo docker compose down -v
   sudo rm -r /opt/jarvis /etc/systemd/system/jarvis.service /etc/systemd/system/jarvis-update.*
   ```

3. Delete the folder `Jarvis` on your own computer, with the backups you copied to it.
4. If you made a token for GitHub Copilot, revoke it in the [settings of your GitHub account](https://github.com/settings/personal-access-tokens).

[SECURITY.md](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md#when-the-machine-is-lost-sold-or-repaired) says what else to do before the machine leaves you, or when it is lost.

## How updates reach the server

1. A change is merged into `main` on GitHub.
2. GitHub runs the checks, builds an image (the program with everything it needs) and publishes it as `ghcr.io/andreistoicescu74015/jarvis:main`.
3. The server looks for a new image every five minutes. It asks GitHub, and GitHub never connects to the server, so you open nothing in your router.
4. When there is a new image, the server stops the bot, copies its data, and starts the new version.
5. If the bot was connected to WhatsApp before and the new version does not connect within four minutes, the server goes back to the old version and the old data.

From the merge to the new version on the server it takes up to ten minutes.

Most changes need nothing from you:

| What changed | What you do |
| --- | --- |
| The code of the bot, in `src/` | Nothing. |
| A setting, such as a token | `npm run server set <name>`. The settings of the server are only on the server, because they hold secrets. |
| `deploy/`, `docker-compose.yml`, `scripts/backup.sh` or `scripts/restore.sh` | `npm run server install`, once the change is on `main`. These files are copied to the server and are not part of the image. The settings and the data stay. |
| `scripts/server.js`, which is `npm run server` | `git pull` in the folder `Jarvis` on your computer. |
| The wiki or the README | Nothing. The wiki is published by itself. |

## What is on the server

| Place | What it is |
| --- | --- |
| `/opt/jarvis/.env` | The settings, readable only by root. |
| `/opt/jarvis/docker-compose.yml` | How the container runs. `docker-compose.override.yml` next to it names the image that `update.sh` has checked. |
| `/opt/jarvis/update.sh` | Looks for a new version; `jarvis-update.timer` runs it every five minutes. It is also what stops and starts the bot. |
| `/opt/jarvis/backups/` | The last ten backups, made before updates and restores. Each is an archive of the whole volume. |
| `jarvis_jarvis-data` | The Docker volume with the data: `jarvis.db`, `wa-auth.db`, and the [daily copies](Running-Jarvis#daily-copies) of `jarvis.db`. |
| `jarvis.service` | Starts the bot when the server or Docker starts. |

Without the code on your computer, run the same installer on the server itself:

```sh
curl -fsSLO https://raw.githubusercontent.com/andreistoicescu74015/Jarvis/main/deploy/install.sh
sudo bash install.sh
```

Every image is signed with where it was built. To check one, with the GitHub CLI:

```sh
gh attestation verify oci://ghcr.io/andreistoicescu74015/jarvis:main --repo andreistoicescu74015/Jarvis
```
