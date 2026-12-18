# Jarvis

A deterministic WhatsApp bot, built **core-first**: a small, strong runtime exposes
capabilities ("directives") and commands are thin consumers of them.

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the branch / commit / PR flow.

## Stack

- Node.js 24+ (ESM)
- WhatsApp via Baileys (v7)
- Storage via the built-in `node:sqlite`
- Deployed as a Docker container

## Status

Jarvis connects to a dedicated WhatsApp account, answers `jarvis <command>` and @mentions, posts
scheduled messages, and runs unattended in Docker. It is the administrative assistant of a
university student series: admins record the announcements, and anyone asks about them.

## Commands

In a group, start the message with `jarvis` or @mention the bot. In a private chat you can leave the name
out. `jarvis help` lists what you can run; `jarvis man <command>` explains one in detail.

Jarvis answers in every chat it is in, and all chats share one set of data: an announcement recorded
in one is the answer in all of them.

**Admins** use every command, in every chat. The **owner** does too, and is the only one who adds or
removes admins. **Everyone else** can ask questions and use the read-only commands. Being an admin of a
WhatsApp group grants nothing.

**Everyone**

- `jarvis când e testul la mn?` - ask about an announcement, in plain Romanian.
- `jarvis ping` - check the bot is alive.
- `jarvis help` / `jarvis man <command>` - list the commands / explain one.
- `jarvis whoami` - show who you are and the id Jarvis knows you by.

**Admins**

- `jarvis anunt` with statements on the lines below, then `jarvis da` or `jarvis nu` - record or change an announcement. The syntax is in the [wiki](https://github.com/andreistoicescu74015/Jarvis/wiki/Knowledge-base).
- `jarvis admin | admin add <@user|number> | admin remove <@user|number>` - see the admins; only the owner adds or removes them.
- `jarvis schedule <call mom tomorrow 9am> | in <2h> <msg> | at <date> <time> <msg> | every <1d> <msg> | list | cancel <id|all> | disable|enable <id|all>` - post a message later; a one-off can be phrased in plain English or Romanian (`suna-l pe tata maine la 9`).
- `jarvis status` - how many announcements, scheduled messages and admins there are.
- `jarvis whoami <@user|number> | whoami forget <@user|number>` - look a person up, or drop a stale identity mapping.
- `jarvis ai` - whether an AI provider is configured, and what it has used.
- `jarvis reset all` - delete every announcement and scheduled message (the WhatsApp login, the owner and the admins are kept).
- `jarvis shutdown` / `jarvis restart` / `jarvis logout` - lifecycle (details under [Admin commands](#admin-commands-in-chat)).

### The owner

Set `JARVIS_OWNER` to your phone number (see `.env.example`). Without it, the first person to send
`jarvis admin claim` in a private chat becomes the owner, so claim it right after pairing.

### Natural language

A mistyped command gets a `Did you mean ...?` suggestion, and `jarvis schedule` reads a time written in
plain English or Romanian. Both work without an AI provider.

With an AI provider configured, an addressed message that is not an exact command is mapped to one or
more commands, each subject to the same permission check as if it had been typed. Jarvis echoes what it
understood (`Understood: jarvis ...`) and runs it. It never runs `admin add`, `admin remove`, `anunt`,
`da`, `reset`, `shutdown`, `restart`, `logout` or `schedule clear` from a guess: it asks you to type them. `JARVIS_AI_DAILY_TOKEN_CAP` limits the tokens spent in a day.

The default provider, GitHub Models, was retired on 30 July 2026. Until `JARVIS_AI_BASE_URL` points to
another OpenAI-compatible endpoint, only exact commands work.

## Develop

```bash
npm run cli   # drive the bot from the terminal (no WhatsApp)
npm test      # node:test suite
```

## Run on WhatsApp

```bash
npm start     # connect to WhatsApp; scan the QR shown on first run to pair
```

## Run with Docker

First run - build, start, and pair (the QR is printed in the terminal; scan it with the dedicated
WhatsApp account):

```bash
cp .env.example .env        # set JARVIS_OWNER; the rest is optional
docker compose up --build
```

The WhatsApp session and the databases persist in the `jarvis-data` volume, so later starts
reconnect without a new QR.

### Everyday commands

```bash
docker compose up -d --build   # start in the background (rebuilds if the code changed)
docker compose logs -f         # follow logs (and watch the QR on first pairing)
docker compose restart         # restart the container
docker compose stop            # stop, keep the container and data
docker compose down            # stop and remove the container (the data volume is kept)
```

### Admin commands (in chat)

Sent by an admin as `jarvis <cmd>`; they rely on the `restart: on-failure` policy:

- `jarvis shutdown` - stop the bot (exits cleanly, stays down).
- `jarvis restart` - bounce the bot (exits non-zero, the container comes back).
- `jarvis logout` - forget the session and re-pair (wipes creds, the container comes back with a new QR).

### Survive a reboot

`restart: on-failure` keeps `jarvis shutdown` working (a clean exit stays down), but it does **not**
bring the container back after a host reboot (e.g. a Windows update). To restore it on boot while
keeping that policy, register `scripts/start.ps1` (it waits for Docker, then `docker compose up -d`)
as a startup task - once, in an elevated PowerShell, adjusting the path:

```powershell
schtasks /Create /SC ONLOGON /TN Jarvis /TR "powershell -NoProfile -ExecutionPolicy Bypass -File \"D:\GitHub\Jarvis\scripts\start.ps1\""
```

(Also enable Docker Desktop's "start when you log in".) If you would rather not run a task, set the
service's `restart` to `unless-stopped` in `docker-compose.yml` - it survives reboots natively, but then
`jarvis shutdown` no longer stays down; stop the bot with `docker compose stop` instead.

### Health

The container reports a **healthcheck**: while connected, the bot stamps a heartbeat that the check
reads, so `docker ps` shows `healthy` / `unhealthy` (unhealthy means the bot is wedged or has been
disconnected too long). Plain Compose does not auto-restart on unhealthy - the connection layer already
exits on unrecoverable states (so `on-failure` recovers those) - but you can pair an autohealer or an
orchestrator that acts on health.

### Storage & reset

All state - the WhatsApp creds plus the SQLite databases - lives in the `jarvis-data` Docker volume
and survives `docker compose down`.

```bash
docker compose down -v                       # forced reset: wipe everything, new QR next start
docker volume inspect jarvis_jarvis-data     # find where the volume lives on disk
```

To re-pair while keeping your data, stop the bot and remove just the auth database:

```bash
docker compose down
docker run --rm -v jarvis_jarvis-data:/data busybox rm -f /data/wa-auth.db
docker compose up -d
```

### Backup & restore

The volume lives on one disk, so it is **not a backup** by itself - losing the disk loses the pairing
(a manual re-scan) and everything else Jarvis stores. Back it up to a timestamped
archive and copy it **off this machine** (ideally on a schedule - cron or Windows Task Scheduler):

```bash
scripts/backup.sh                  # writes ./backups/jarvis-<timestamp>.tar.gz (then copy it off-machine)
scripts/restore.sh backups/jarvis-20260620-153000.tar.gz   # stop the bot first: docker compose down
```

Both run a throwaway `busybox` container against the volume, so they need only Docker. If your compose
project name is not `jarvis`, set `JARVIS_VOLUME` (see `docker volume ls`). Container logs are capped
(`max-size` / `max-file` in `docker-compose.yml`) so they cannot fill the disk.
