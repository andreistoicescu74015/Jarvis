# Jarvis

A WhatsApp assistant for administrative work. It remembers dates, places, deadlines, rules and links. Admins
keep this information up to date from chat, and anyone can ask about it, in private or in a group.

- Answers come from what the admins recorded, without a language model, so Jarvis cannot make one up.
- Admins write changes in a short fixed form, or in plain English or Romanian if you connect GitHub Copilot.
  Jarvis saves a change only after the admin has seen and confirmed it, and the last one can be undone.
- Questions can be in English or in Romanian, and get the answer in the same language.
- All chats share one set of data, kept on your own machine.
- One owner chooses the admins and controls the bot. Everyone else can ask.

```
jarvis when is the atlas meeting?
jarvis what is on tomorrow?
jarvis unde e formularul pentru facturi?
```

The [wiki](https://github.com/andreistoicescu74015/Jarvis/wiki) explains
[how it works](https://github.com/andreistoicescu74015/Jarvis/wiki/How-it-works),
[how to use it](https://github.com/andreistoicescu74015/Jarvis/wiki/Using-Jarvis) and
[how to record information](https://github.com/andreistoicescu74015/Jarvis/wiki/Recording-information).

## Try it in the terminal

You need Node.js 24 or newer, and no WhatsApp account:

```bash
git clone https://github.com/andreistoicescu74015/Jarvis.git
cd Jarvis
npm ci
npm run cli
```

Send these one at a time. The first makes you the owner, and `\n` stands for a line break:

```
jarvis admin claim
jarvis save\nadd atlas/meeting\nwhen: every fri 10:00
jarvis yes
jarvis when is the atlas meeting?
```

What you save stays in `data/jarvis.db`.

## Run it on WhatsApp

You need Docker with Compose and a separate WhatsApp account. Jarvis is an unofficial client built on
[Baileys](https://github.com/WhiskeySockets/Baileys), and WhatsApp can ban accounts that use one.

```bash
cp .env.example .env            # set JARVIS_OWNER, such as 40712345678
docker compose up -d --build
docker compose logs -f          # scan the QR code with the WhatsApp account of the bot
```

[Running Jarvis](https://github.com/andreistoicescu74015/Jarvis/wiki/Running-Jarvis) lists the settings. On a
server, [an installer](https://github.com/andreistoicescu74015/Jarvis/wiki/Deploying) sets this up and keeps it
up to date with `main`.

## More

To ask a question or report a bug, [open an issue](https://github.com/andreistoicescu74015/Jarvis/issues/new/choose).
[CONTRIBUTING.md](CONTRIBUTING.md) describes how to change the code, and [SECURITY.md](SECURITY.md) what is
stored and how to report a vulnerability. The license is [MIT](LICENSE).
