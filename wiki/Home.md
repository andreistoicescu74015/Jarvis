Jarvis is a WhatsApp bot that runs on its own WhatsApp account through [Baileys](https://github.com/WhiskeySockets/Baileys). It keeps its data in SQLite, through the `node:sqlite` module built into Node.js 24, and runs as a Docker Compose service. It acts only on messages addressed to it, in private chats and in groups.

It is in development as the administrative assistant of one university student series: administrators record the organizational information, and anyone in the series asks Jarvis about it.

## Pages

- [Running Jarvis](Running-Jarvis): settings, first pairing, health check, restarts, troubleshooting, backup and restore.
- [Commands](Commands): the two roles, what each can do, and how a group is activated.
- [Knowledge base](Knowledge-base): how to ask about announcements, and how admins record them.
- [WhatsApp adapter](WhatsApp-adapter): how a message enters and leaves the bot.
- [WhatsApp text formatting](WhatsApp-text-formatting): the formatting WhatsApp renders and how replies produce it.
- [Baileys notes](Baileys-notes): identities, the Baileys behavior Jarvis depends on, and the stored WhatsApp session.
- [Architecture decisions](Architecture-decisions): ADR-0001 to ADR-0005, which the code comments cite.

These pages are published from the `wiki/` folder of the repository. Change them there, in a pull request; an edit made in the browser is overwritten by the next publication.
