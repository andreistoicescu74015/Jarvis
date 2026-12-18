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

## Who controls the bot

An admin can record, change and undo announcements, in every chat. The owner can do the same, and is the only
one who can add or remove admins, wipe the data, stop or restart the bot, or unlink the WhatsApp session.
Everyone else can ask questions and use the read-only commands. Being an admin of a WhatsApp group grants
nothing.

While Jarvis has no owner, the first person to send it `jarvis admin claim` in a private chat becomes the
owner. Set `JARVIS_OWNER` before you pair the account to close that window.

## Who can read the announcements

Anyone who can send Jarvis a message, in private or in a group it is in, gets answers from the same
announcements. Do not record anything that should not reach all of them.

## What leaves the server

Jarvis is an unofficial WhatsApp client built on Baileys. It runs as a linked device of a WhatsApp
account and connects to WhatsApp's servers. It connects to nothing else.

## What is stored, and how

By default Jarvis keeps its state in the `data/` directory, which is the `jarvis-data` volume under
Docker:

- `wa-auth.db` is the WhatsApp session: the keys of the linked device. Whoever copies it can connect
  as the bot's number, receive its messages and send messages as it, until the linked device is
  removed in WhatsApp on the phone.
- `jarvis.db` holds the app data: the announcements with their earlier versions and who wrote each one,
  scheduled messages, the owner and the admins, and the WhatsApp ids and phone numbers of the people Jarvis has
  seen.

Neither file is encrypted at rest today. Anyone who can read the volume, a copy of it, or an archive
made by `scripts/backup.sh` can read both. Restrict access to the host and to the backups, and keep
backups encrypted.

The settings live in `.env`. Never commit `.env` or `data/`; both are gitignored, and only `.env.example`,
with no real values, is in the repository.
