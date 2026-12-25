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
Everyone else can ask questions and use `jarvis help`, `jarvis whoami` and `jarvis ping`. Being an admin of a
WhatsApp group grants nothing.

On a server set up by the installer, whoever can merge into `main` of this repository controls the bot too,
because the server installs what is merged there.

While Jarvis has no owner, the first person to send it `jarvis admin claim` in a private chat becomes the
owner. Set `JARVIS_OWNER` before you pair the account to close that window. The owner is recognized by a phone
number, the one in that setting or the one that sent the claim, as long as WhatsApp shows it. So set `JARVIS_OWNER`
to the new number before you give the old one up. When WhatsApp hides the number, an id that ends in `@lid` takes its
place, and stands for the WhatsApp account. An admin who was added by phone number is recognized by it until the first
message they send with the role, and from then on by their WhatsApp account, which a new holder of the number does not
have.

## Who can read the information

Anyone who can send Jarvis a message, in private or in a group it is in, gets answers from the same
information. Do not save anything that should not reach all of them.

Jarvis also stores who saved each change. An admin sees it for one entry with `jarvis list #12`, and the owner for
what the other admins saved in the last 14 days with
[`jarvis status changes`](https://github.com/andreistoicescu74015/Jarvis/wiki/Commands#what-the-owner-sees).
Both show people only in a private chat, and so does `jarvis admin`.

## What leaves the server

Jarvis is an unofficial WhatsApp client built on Baileys. It runs as a linked device of a WhatsApp
account and connects to WhatsApp's servers.

With `COPILOT_GITHUB_TOKEN` set, it also connects to GitHub Copilot, when an admin writes a change in plain
words after `jarvis save`. A change in the fixed form goes there only when a mistake makes it look like plain
words. Each time it sends:

- the text of that message
- of at most 200 entries (when there are more, the oldest that are over are left out first): the number of the entry
  (such as `#12`), the name, the kind, the times, the classes or teams a time is for (such as 102), and whether the
  entry is cancelled
- the other names that entries can be asked by, and the numbered weeks

The model needs these to tell what the message is about.

When Jarvis has shown such a change, or asked something about it, it waits at most 15 minutes for the answer of that
admin in the same chat. Words that correct the change or answer the question are sent too, together with the earlier
messages about it and what Jarvis made of them. An ordinary message to Jarvis can be taken for such an answer, but not a
command, and not a question that has a question mark.

Apart from what these messages say, it does not send questions, phone numbers, the texts, places and links of
entries, or who asked or saved something. The name or the number of a person is sent when it is part of the name of an
entry. GitHub handles what it gets under its own terms, and on a personal plan may train models on it unless the owner
of the token turns that off in the Copilot settings. Copilot has no tools and no access to the server, and its answer
can only become a change that the admin has to confirm, or a question to that admin.

When the owner sends `jarvis status` in a private chat, Jarvis asks GitHub how much the account of the token has left
this month, and sends nothing but the token. Without the token Jarvis connects to nothing but WhatsApp.

The scripts of a server ask GitHub for new versions. With `JARVIS_PING_URL` set, they also open that address
every five minutes while the bot is connected, and send nothing in the request.

## What is stored, and how

By default Jarvis keeps its state in the `data/` directory, which is the `jarvis-data` volume under
Docker:

- `wa-auth.db` is the WhatsApp session: the keys of the linked device, and the phone numbers and ids of people in
  the chats, groups and contacts of the account, also of some who never wrote to Jarvis. It holds no messages. Whoever
  copies it can connect as the bot's number, receive its messages and send messages as it, until the linked
  device is removed in WhatsApp on the phone.
- `jarvis.db` holds the information with its earlier versions; for each change its text, who saved it, in which
  chat and when; the owner; the admins, since when, and whether they have ever written; the WhatsApp ids and phone
  numbers of the people who have written to Jarvis; and the ids of the messages it handled recently. `jarvis reset
  all` deletes the information and its changes, and keeps the rest. No command deletes what is kept about one person.
- `data/backups/jarvis-<day>.db` is a daily copy of `jarvis.db`, made by the bot, and holds all that `jarvis.db` held
  at that moment. It is deleted when there are 14 newer ones, so after 14 days in which the bot ran. Until then it
  still has what was deleted since, also by `jarvis reset all`, and the people who are no longer admins.

None of these files is encrypted. Jarvis opens them by itself after every restart, so a key would have to be on the
same machine, and whoever can open the files there could open the key too. Anyone who can read the volume, a copy of
it, or an archive made by `scripts/backup.sh`, such as those a server keeps in `/opt/jarvis/backups`, can read all of
them. An archive has the daily copies too, and keeps them for as long as the archive exists. Restrict access to the
host and to the backups, and encrypt a backup before you copy it to another machine, for example with
[age](https://github.com/FiloSottile/age).

The settings live in `.env`. Never commit `.env` or `data/`; both are gitignored, and only `.env.example`,
with no real values, is in the repository.

## When the machine is lost, sold or repaired

Whoever gets the disk can read the files above and `.env`, unless the disk itself is encrypted.

1. On the phone of the bot, open Linked devices in WhatsApp and log Jarvis out. The session in the files, and in every
   copy of them, no longer works.
2. If `COPILOT_GITHUB_TOKEN` is set, revoke that token in the
   [settings of your GitHub account](https://github.com/settings/personal-access-tokens).
3. If you still have the machine, wipe its disk before it leaves you.
