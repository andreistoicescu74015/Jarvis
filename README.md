# Jarvis

A WhatsApp assistant for administrative work. Admins record announcements from chat: dates, places,
deadlines, rules, links. Anyone can then ask about them, in private or in a group, and gets the answer as
it was recorded.

- Answers come from the recorded announcements, without a language model, so Jarvis cannot make one up.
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
[how to record announcements](https://github.com/andreistoicescu74015/Jarvis/wiki/Announcements) and
[how to run it](https://github.com/andreistoicescu74015/Jarvis/wiki/Running-Jarvis).

## Quick start

You need Docker with Compose and a separate WhatsApp account. Jarvis is an unofficial client built on
[Baileys](https://github.com/WhiskeySockets/Baileys), and WhatsApp can ban accounts that use one.

```bash
cp .env.example .env            # set JARVIS_OWNER to your phone number
docker compose up -d --build
docker compose logs -f          # scan the QR code with the WhatsApp account of the bot
```

On a server, [an installer](https://github.com/andreistoicescu74015/Jarvis/wiki/Running-Jarvis#on-a-server-that-updates-itself)
sets this up and keeps it up to date with `main`.

## Development

```bash
npm ci
npm run cli     # talk to the bot in the terminal, without WhatsApp
npm test
npm run lint
```

[CONTRIBUTING.md](CONTRIBUTING.md) describes the workflow, and [SECURITY.md](SECURITY.md) what is stored and
how to report a vulnerability.

## License

[MIT](LICENSE)
