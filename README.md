# Jarvis

Jarvis is a WhatsApp bot that remembers dates, places, deadlines, rules and links for a group of people. A few
admins tell it what is new. Everybody else asks it, in the group or in a private chat:

```
You:    jarvis when is the Orion workshop?
Jarvis: Orion: workshop
        When: Tuesday, 19 January 2027, 10:00-16:00
        Where: Room 5
        updated on 22 December

You:    jarvis unde e ședința Atlas?
Jarvis: Atlas: ședință
        Când: în fiecare vineri, 10:00-11:30, următoarea dată pe 8 ianuarie 2027
        Unde: Sala 2
        Se discută stadiul lucrărilor.
        actualizat pe 22 decembrie
```

- Answers come from what the admins have saved, without a language model, so Jarvis cannot make one up.
- An admin writes a change in a short fixed form, or in plain English or Romanian if you connect GitHub Copilot.
  Jarvis shows what it understood and saves it only when the admin agrees. The last save can be taken back.
- It answers in English and in Romanian. It never writes first, so it sends no reminders.
- Everybody who can write to it can ask about all that is saved, so it is no place for secrets.
- It is free and runs on your own computer or server. What the admins save is kept there, and GitHub Copilot gets
  [parts of it](SECURITY.md#what-leaves-the-server) only if you connect it.

If your group already has a Jarvis, read [how to ask it](https://github.com/andreistoicescu74015/Jarvis/wiki/Using-Jarvis)
or, as an admin, [how to save something](https://github.com/andreistoicescu74015/Jarvis/wiki/Recording-information).
To have one for your group, start here.

## Get the code

You need [Git](https://git-scm.com/downloads). On Windows, type the commands of this page in Git Bash, which comes with it.

```bash
git clone https://github.com/andreistoicescu74015/Jarvis.git
cd Jarvis
```

## Try it in the terminal

You need [Node.js](https://nodejs.org) 24 or newer, and no WhatsApp account:

```bash
npm ci
npm run cli
```

Then type these lines, one at a time. The first makes you the owner, and `\n` stands for a line break:

```
jarvis admin claim
jarvis save\nadd Atlas/meeting\nwhen: every fri 10:00
jarvis yes
jarvis when is the Atlas meeting?
```

What you save stays in `data/jarvis.db`.

## Run it on WhatsApp

You need:

- a computer or a server that stays on, because Jarvis answers only while it runs
- [Docker](https://docs.docker.com/get-started/get-docker/) with Compose
- a second WhatsApp account for the bot, with a phone number of its own. Jarvis is an unofficial client built on
  [Baileys](https://github.com/WhiskeySockets/Baileys), and WhatsApp can ban accounts that use one.

In the folder `Jarvis`:

```bash
cp .env.example .env            # then write your own number in it, not that of the bot: JARVIS_OWNER=40712345678
docker compose up -d --build
docker compose logs -f          # scan the QR code with the phone of the bot, under Linked devices
```

[Running Jarvis](https://github.com/andreistoicescu74015/Jarvis/wiki/Running-Jarvis) explains each step and what to do
after it. On a server, [an installer](https://github.com/andreistoicescu74015/Jarvis/wiki/Deploying) sets everything up
and keeps it up to date.

## More

The [wiki](https://github.com/andreistoicescu74015/Jarvis/wiki) has all the pages, such as
[the commands](https://github.com/andreistoicescu74015/Jarvis/wiki/Commands) and
[how it works](https://github.com/andreistoicescu74015/Jarvis/wiki/How-it-works).
To ask a question or report a bug, [open an issue](https://github.com/andreistoicescu74015/Jarvis/issues/new/choose).
[CONTRIBUTING.md](CONTRIBUTING.md) describes how to change the code, and [SECURITY.md](SECURITY.md) what is
stored and how to report a vulnerability. The license is [MIT](LICENSE).
