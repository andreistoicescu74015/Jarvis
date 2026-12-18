# Security policy

## Supported versions

Jarvis has no releases yet. Only the latest commit on `main` is supported, and fixes land there.

## Reporting a vulnerability

Report security problems privately through GitHub's private vulnerability reporting: open the
Security tab of this repository and click "Report a vulnerability", or go to
https://github.com/andreistoicescu74015/Jarvis/security/advisories/new. Do not open a public issue,
pull request or discussion about a security problem.

Say what an attacker can do, how to reproduce it, and which commit you tested. Leave out real phone
numbers, tokens and message contents.

The maintainer answers in the advisory and agrees the disclosure with you once a fix is on `main`.

## What leaves the server

Jarvis is an unofficial WhatsApp client built on Baileys. It runs as a linked device of a WhatsApp
account and connects to WhatsApp's servers.

No LLM provider is configured by default, and without one Jarvis connects to nothing but WhatsApp.
When a provider is configured, Jarvis sends it:

- the text of a message addressed to Jarvis that is not an exact command, alias, rule keyword or
  near-miss of a command name, together with the list of commands available in that chat, so the
  model can map the text to a command or answer it
- the text of a command whose arguments Jarvis could not read, so the model can suggest the
  intended command
- for a scheduled AI job, its instruction and the output of the commands it ran, which can include
  stored notes

The provider then holds that text under its own terms. Messages that are not addressed to Jarvis
never go to the provider.

## What is stored, and how

By default Jarvis keeps its state in the `data/` directory, which is the `jarvis-data` volume under
Docker:

- `wa-auth.db` is the WhatsApp session: the keys of the linked device. Whoever copies it can connect
  as the bot's number, receive its messages and send messages as it, until the linked device is
  removed in WhatsApp on the phone.
- `jarvis.db` holds the app data: notes, schedules, access lists, and the WhatsApp ids and phone
  numbers of the people Jarvis has seen.

Neither file is encrypted at rest today. Anyone who can read the volume, a copy of it, or an archive
made by `scripts/backup.sh` can read both. Restrict access to the host and to the backups, and keep
backups encrypted.

The provider token and other settings live in `.env`. Never commit `.env` or `data/`; both are
gitignored, and only `.env.example`, with no real values, is in the repository.
