# Security policy

## Supported versions

Only the latest commit on `main` is supported. Fixes land there.

## Reporting a vulnerability

Report security problems privately through GitHub's private vulnerability reporting: open the
Security tab of this repository and click "Report a vulnerability", or go to
https://github.com/andreistoicescu74015/Jarvis/security/advisories/new. Do not open a public issue,
pull request or discussion about a security problem.

Say what an attacker can do, how to reproduce it, and which version or commit you tested. Leave out real phone
numbers, tokens and message contents.

The maintainer answers in the advisory and agrees the disclosure with you once a fix is on `main`.

## Who controls the bot

An admin can add, change and undo information, in every chat. The owner can do the same, and is the only
one who can add or remove admins, wipe the data, stop or restart the bot, or unlink the WhatsApp session.
Everyone else can ask questions and use the read-only commands. Being an admin of a WhatsApp group grants
nothing.

While Jarvis has no owner, the first person to send it `jarvis admin claim` in a private chat becomes the
owner. Set `JARVIS_OWNER` before you pair the account to close that window. The owner is recognized by the phone
number in that setting, so change the setting before you give up the number. An admin is recognized by the
WhatsApp account, which a new holder of the number does not have.

## Who can read the information

Anyone who can send Jarvis a message, in private or in a group it is in, gets answers from the same
information. Do not save anything that should not reach all of them.

## What leaves the server

Jarvis is an unofficial WhatsApp client built on Baileys. It runs as a linked device of a WhatsApp
account and connects to WhatsApp's servers.

With `COPILOT_GITHUB_TOKEN` set, it also connects to GitHub Copilot, when an admin writes a change in plain
words after `jarvis save`. It then sends:

- the text of that message
- of the newest 200 entries: the number, the key, the kind, the times, the group numbers a time is for, and
  whether the entry is cancelled
- the other names of subjects and the numbered weeks

The model needs these to tell what the message is about.

Apart from what the message itself says, it does not send questions, the texts, places and links of entries, or
anything about people. GitHub handles what it gets under its own terms, and on a personal plan may train models on
it unless the owner of the token turns that off in the Copilot settings. Copilot has no tools and no access to the
server, and its answer can only become a change that the admin has to confirm. Without the token Jarvis connects to
nothing but WhatsApp.

The scripts of a server ask GitHub for new versions. With `JARVIS_PING_URL` set, they also open that address
every five minutes while the bot is connected, and send nothing in the request.

## What is stored, and how

By default Jarvis keeps its state in the `data/` directory, which is the `jarvis-data` volume under
Docker:

- `wa-auth.db` is the WhatsApp session: the keys of the linked device, and the phone numbers and ids of people in
  the chats and groups of the account, also of some who never wrote to Jarvis. It holds no messages. Whoever
  copies it can connect as the bot's number, receive its messages and send messages as it, until the linked
  device is removed in WhatsApp on the phone.
- `jarvis.db` holds the information with its earlier versions; for each change its text, who saved it, in which
  chat and when; the owner and the admins; the WhatsApp ids and phone numbers of the people who have written to
  Jarvis; and the ids of the messages it handled recently. `jarvis reset all` deletes the information and its
  changes, and keeps the rest.

Neither file is encrypted at rest today. Anyone who can read the volume, a copy of it, an archive made by
`scripts/backup.sh`, or the copies a server keeps in `/opt/jarvis/backups` can read both. Restrict access to the
host and to the backups, and keep backups encrypted.

The settings live in `.env`. Never commit `.env` or `data/`; both are gitignored, and only `.env.example`,
with no real values, is in the repository.
