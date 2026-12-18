Jarvis is a program that is logged in to WhatsApp as a linked device, the way WhatsApp Web is. It receives the messages of its account, answers the ones meant for it, and stores what the admins record in a database on the same machine.

## From a message to an answer

1. A message arrives. In a private chat every message is for Jarvis. In a group it reads only the messages that start with `jarvis` or mention it.
2. If the message is a command, Jarvis checks that the sender may use it and runs it.
3. Otherwise Jarvis treats it as a question and looks in the announcements.
4. If nothing fits, it says so. In a private chat, short messages such as "ok" get no answer.

Jarvis waits a moment, marks the message as read and shows that it is typing before it answers. Answers leave one at a time, with a pause between them.

A message sent while Jarvis is disconnected is not answered later.

## How it finds an answer

Jarvis compares the words of the question with what is recorded. It looks for:

- a subject, by its name or one of its other names
- the kind of thing, such as a meeting or a report
- a group number
- a day or a week, such as "tomorrow", "Thursday" or "week 13"

It then shows the announcements that fit, as they were written, with the day each one was announced. It marks the ones that are not confirmed, were cancelled or are in the past. When it knows nothing about the thing you asked, it says so before it shows anything else about the subject.

No language model takes part in this. The same question always gets the same answer, and Jarvis cannot make one up.

## One set of data

All chats share the same announcements, the same list of scheduled messages and the same roles. What an admin records in a private chat is the answer in every group.

Anyone who can write to Jarvis can ask about everything that is recorded. Do not record what should not reach all of them.

## Changes

An admin writes a change as a few short lines. Jarvis shows what it understood, with the old and the new values, and saves it only after the same person confirms. Every version stays in the database with its author, and the last change can be undone.

## What is stored, and where

Two files on the machine Jarvis runs on:

- `jarvis.db`: the announcements, the scheduled messages, the owner and the admins, and the pairs of WhatsApp ids of the people Jarvis has seen. WhatsApp knows a person by a phone number and by a second id, and Jarvis needs both to recognize the same person.
- `wa-auth.db`: the WhatsApp session. Whoever has this file can connect as Jarvis's account.

Jarvis does not store the questions it gets. The files are not encrypted.

Nothing leaves the machine except the messages to WhatsApp. An optional AI provider can be configured to turn plain sentences into commands. It then receives the text of messages for Jarvis that are neither a command nor answered by the announcements. Without a provider this does not happen. [SECURITY.md](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md) has the details.

## Limits

- Jarvis is not an official WhatsApp client. WhatsApp can ban accounts that use one, so run it on a separate account.
- It understands questions by the words in them. If it does not find something that is recorded, ask with the name of the subject, or ask an admin to add another name for it.
