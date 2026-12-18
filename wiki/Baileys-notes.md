These notes describe Baileys 7.2.4, the exact version `package.json` pins. Check them again when you upgrade, because another version can behave differently.

## Two ids for one person

WhatsApp knows a person by two ids:

- the phone number id (PN), which ends in `@s.whatsapp.net`
- the LID, which ends in `@lid`, is unique for each person and does not contain the phone number

A group id ends in `@g.us`. A user id can carry a device number, as in `<user>:5@lid`; `jidNormalizedUser` removes it.

A message can name its sender by either id, so comparing the text of two ids is not enough to tell whether they belong to one person. `areJidsSameUser` from Baileys does not help: it compares the part before the `@` and knows nothing about the pairs.

WhatsApp gives the LID for a phone number but not the reverse ([Baileys migration guide](https://baileys.wiki/migration/v7)). The phone number behind a LID is known only after a message has carried both.

### How Jarvis learns the pairs

A message key holds the sender's second id next to the first: `participantAlt` in a group, `remoteJidAlt` in a private chat. `identity-store.js` saves the pair in `jarvis.db`, in both directions, and `same(a, b)` then matches a person across the two ids.

It learns from every live message the account receives, also from messages that are not addressed to the bot. `jarvis.db` therefore holds the phone numbers of people who only wrote in a group the bot is in.

A pair that contradicts a stored one is not accepted at once. It replaces the stored pair after three sightings that span at least 24 hours, with no more than seven days between one and the next. A single wrong message therefore changes nothing, and a person who moved to a new number is matched again after a day or more.

## Live and offline messages

Baileys delivers messages in the `messages.upsert` event with a `type`. Messages that WhatsApp held while the socket was disconnected have the type `append`, and messages that arrive live have `notify`. The [adapter](WhatsApp-adapter#messages-sent-while-the-bot-was-offline) uses only `notify`.

## Read receipts and presence

`readMessages` looks at the account's privacy setting. When read receipts are not set to `all`, Baileys sends the receipt type `read-self` instead of `read`. The adapter wants `read`, so it checks the setting at each connection and changes it to `all`. Baileys keeps a copy of the settings that the change does not refresh, so the adapter then fetches them again.

`sendPresenceUpdate('available')` does nothing for an account without a profile name; Baileys logs a warning and returns. This is why the adapter names an unnamed account first. While the account is not reported as online, Baileys confirms incoming messages with the receipt type `inactive`.

## Participants in group events

The `group-participants.update` event lists participants as objects with `id`, `phoneNumber` and `lid`, not as strings. In group metadata, `participants` has the same shape.

## Status codes

Baileys puts the reason for a closed connection in `lastDisconnect.error.output.statusCode`. The [adapter page](WhatsApp-adapter#connection) lists what Jarvis does for each code. Code 500 is named `badSession`, but Baileys documents it as an internal server error, after which WhatsApp Web connects again with the same credentials. Jarvis stops on it.

A socket is finished once it has closed. Jarvis creates a new one each time and does not use the reconnect logic that Baileys offers with `autoConnect: false`.

## The stored session

Baileys needs the credentials and the encryption keys of the linked device at every start. `auth-store.js` keeps them in `wa-auth.db`, separate from the data in `jarvis.db`, so you can delete either one and keep the other.

The database has the same key-value table as `jarvis.db`. The credentials are one entry named `creds`, and each key is an entry named `<type>-<id>`. Values are JSON written with Baileys' `BufferJSON`, which keeps binary data intact. Reads go through `makeCacheableSignalKeyStore`, a cache of five minutes.

Baileys adds key types over time, and the store accepts any of them without a change. Version 7.2.0 added `message-secret`, one record for each message that carries a secret, with no age limit. `wa-auth.db` therefore grows with the traffic of all the chats the account is in. Baileys deletes these records when a message is revoked or its chat is cleared, and for the second case it needs the `listIds` function of the store.

When WhatsApp logs the device out, the store deletes every entry.

## Log output

`socket-logger.js` passes on only the warnings and errors of Baileys. It lowers known harmless ones to `debug`, such as `stream errored out`, which Baileys logs whenever the server closes the stream with an error. The adapter logs the outcome itself.
