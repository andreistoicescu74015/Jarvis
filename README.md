# Jarvis

A WhatsApp assistant for administrative work. It remembers dates, places, deadlines, rules and links. Admins
keep this information up to date from chat, and anyone can ask about it, in private or in a group.

- Answers come from what the admins recorded, without a language model, so Jarvis cannot make one up.
- Admins write in plain words, in English or in Romanian. A language model, if you set one up, turns them into a
  change, and the admin confirms it.
- Nothing is saved before the admin has seen and confirmed it, and the last change can be undone.
- Questions can be in English or in Romanian, and get the answer in the same language.
- All chats share one set of data, in one SQLite database on your own machine.
- One owner chooses the admins and controls the bot. Everyone else can ask.

```
jarvis when is the atlas meeting?
jarvis what is on tomorrow?
jarvis unde e formularul pentru facturi?
```

## Documentation

The [wiki](https://github.com/andreistoicescu74015/Jarvis/wiki) explains
[how it works](https://github.com/andreistoicescu74015/Jarvis/wiki/How-it-works),
[how to use it](https://github.com/andreistoicescu74015/Jarvis/wiki/Using-Jarvis),
[how to record information](https://github.com/andreistoicescu74015/Jarvis/wiki/Recording-information) and
[how to run it](https://github.com/andreistoicescu74015/Jarvis/wiki/Running-Jarvis).

## Quick start

You need Docker with Compose and a separate WhatsApp account. Jarvis is an unofficial client built on
[Baileys](https://github.com/WhiskeySockets/Baileys), and WhatsApp can ban accounts that use one.

```bash
cp .env.example .env            # set JARVIS_OWNER to your phone number
docker compose up -d --build
docker compose logs -f          # scan the QR code with the WhatsApp account of the bot
```

On a server, [an installer](https://github.com/andreistoicescu74015/Jarvis/wiki/Deploying)
sets this up and keeps it up to date with `main`.

## Development

You need Node.js 24 or newer. No WhatsApp account and no network are involved:

```bash
npm ci
npm test
npm run lint
npm run cli     # talk to the bot in the terminal
```

In the terminal, send `jarvis admin claim` to become the owner. `\n` stands for a line break:

```
jarvis save\nadd atlas/meeting\nwhen: every fri 10:00
jarvis yes
jarvis when is the atlas meeting?
```

`npm run cli` and `npm start` do not read `.env`; only Docker Compose does.

[CONTRIBUTING.md](CONTRIBUTING.md) describes the workflow, and [SECURITY.md](SECURITY.md) what is stored and
how to report a vulnerability.

## License

[MIT](LICENSE)
