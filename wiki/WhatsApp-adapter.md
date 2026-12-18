The adapter in `src/whatsapp/adapter.js` owns the Baileys socket. It turns WhatsApp messages into the plain objects the core works with and sends the core's replies. The core never touches the socket, and the adapter creates a new one at every reconnect, so no other module may keep a reference to it.

`src/whatsapp-main.js` builds the adapter and reads its settings from the environment. The names and defaults are in `.env.example`.

## From WhatsApp to the core

For each incoming message the adapter takes these steps, in this order:

1. It ignores events that are not live, the bot's own messages, and messages older than the limit in [Messages sent while the bot was offline](#messages-sent-while-the-bot-was-offline).
2. It stores the pair of ids the message carries for its sender. [Baileys notes](Baileys-notes#how-jarvis-learns-the-pairs) explains why.
3. `normalize.js` unwraps the message (disappearing, view-once, document with caption) and takes the text, or the caption of an image, a video or a document. A message with no text stops here.
4. `trigger.js` decides whether the message is addressed to the bot.
5. It drops a message it has already handled.
6. It marks the message as read and passes it to the core.

An error in one message is logged and does not affect the next one.

### Addressing

In a group, a message is for the bot when its text is the prefix alone, when it starts with the prefix followed by white space, or when it mentions the bot. The prefix is `jarvis` by default and the comparison ignores case. Nothing else counts: a reply that quotes the bot without a mention is ignored.

In a private chat every message with text is for the bot, with or without the prefix. Without it, the bot leaves short messages it does not understand unanswered, such as "ok", and ignores a sentence that repeats the one before it within a minute, because that is an automatic reply.

Status updates, broadcasts, channels and the service messages of WhatsApp are never answered.

The bot has two ids, one based on its phone number and one LID, and a mention can use either. The adapter compares against both. For a mention it removes the bot's `@` token and keeps the line breaks, so a command can be written on several lines either way.

### Repeated messages

The adapter remembers the ids of the last 1,000 addressed messages and ignores an id it has already seen, so a message that arrives twice does not run its command twice. The list is kept in memory: it survives a reconnect and is empty after a restart.

### Messages sent while the bot was offline

When the bot reconnects, WhatsApp delivers what it missed. Baileys marks those messages with the type `append`, and live ones with `notify`. The adapter handles only `notify`, so a command sent while the bot was disconnected gets no answer.

A second check covers messages that arrive as live but are old: the adapter drops a message whose timestamp is more than five minutes before the moment the bot connected. `JARVIS_OFFLINE_GRACE_MS` changes the limit. A smaller value drops more, and with `0` a message sent one second before the connection is dropped. The limit is wide because it compares WhatsApp's clock with the host's clock, and a host clock that runs ahead makes new messages look old.

## From the core to WhatsApp

Replies and scheduled messages leave through the same function, `send`.

### Read receipt and typing

Before the core sees an addressed message, the adapter waits between one and two seconds and marks it as read. This also happens when the core then decides not to answer.

Before a reply, the adapter shows "typing" in the chat, waits, and sends the message. The wait is 50 ms for each character, up to 2.5 seconds, plus a random part of up to 0.4 seconds.

In a group the reply quotes the message it answers. In a private chat it does not.

### Pacing

One limiter, in `pacing.js`, covers all chats together: two messages are planned at least 0.8 seconds apart, and replies that are ready at the same time get one slot after another. There is no limit per hour or per day.

### Failed sends

`send` returns `false` when the message did not go out: there is no connection, the socket was replaced during the wait, or Baileys reported an error. A reply is not tried again. The scheduler keeps a scheduled message that returned `false` and tries it at its next check, 30 seconds later by default.

## Connection

When the connection opens, the adapter does three things:

- It sets the profile name from `JARVIS_PROFILE_NAME` if the account has none.
- It reports the account as online.
- It reads the account's privacy setting for read receipts and turns it on if it is off. [Baileys notes](Baileys-notes#read-receipts-and-presence) explains why.

When the connection closes, `connection.js` maps the status code to an action:

| Status | Meaning in Baileys | Action |
| --- | --- | --- |
| 401 | Logged out | Delete the session and exit, so that a new QR code is shown. |
| 515 | Restart required, sent after a pairing | Connect again. |
| 440 | Another client opened the session | Stop. |
| 403 | Forbidden | Stop. |
| 500 | Internal error reported by the server | Stop. |
| any other | For example 408 or 428, a lost connection | Connect again. |

Before connecting again the adapter waits a random time, up to one second for the first attempt. That limit doubles at each attempt and stays at 30 seconds from the sixth. After ten failed attempts in a row (`JARVIS_MAX_RECONNECTS`) the process exits and Docker starts it again. [Restarts](Running-Jarvis#restarts) lists the exit codes.

## Removal from a group

When the bot is removed from a group, the adapter reads the group's members again. If the bot is no longer one of them, or the list cannot be read, the messages scheduled in that group are cancelled, because they could not be delivered and would be tried again every 30 seconds. The check is there because WhatsApp can deliver an old removal after the bot was added back.
