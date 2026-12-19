Jarvis is a program that is logged in to WhatsApp as a linked device, the way WhatsApp Web is. It receives the messages of its account, answers the ones meant for it, and stores what the admins record in a database on the same machine.

## From a message to an answer

1. A message arrives. Jarvis reads only the messages that start with `jarvis` or `@jarvis`, in groups and in private chats.
2. If the message is a command, Jarvis checks that the sender may use it and runs it.
3. Otherwise Jarvis treats it as a question and looks in its database.
4. If nothing fits, it says so.

Jarvis waits a moment, marks the message as read and shows that it is typing before it answers. Answers leave one at a time, with a pause between them.

After a short interruption, such as an update, Jarvis answers what was sent in the last five minutes. Older messages stay without an answer. It answers at most ten messages a minute from one person and thirty in one chat, so that nobody can keep it busy for everybody else.

## How it finds an answer

The information is kept as entries. An entry is one thing to know, such as a meeting, a deadline or a link.

Jarvis compares the words of the question with the entries. It looks for:

- a subject, by its name or one of its other names
- the kind of thing, such as a meeting or a report; the usual ones have the same meaning in both languages, so "ședință" finds a meeting
- a group number
- a day, a week or a month, such as "tomorrow", "21 December", "Thursday", "week 13" or "in January"

It then shows the entries that fit, as they were written, with the day each one was recorded. It marks the ones that are not confirmed, were cancelled or are in the past. When it knows nothing about the thing you asked, it says so before it shows anything else about the subject.

No language model takes part in answering. The same question always gets the same answer, and Jarvis cannot make one up.

## One set of data

All chats share the same information and the same roles. What an admin records in a private chat is the answer in every group.

Anyone who can write to Jarvis can ask about everything that is recorded. Do not record what should not reach all of them.

## Changes

An admin writes a change in plain words or as a few short lines. Plain words go to GitHub Copilot, a language model, which turns them into the same short lines. Jarvis checks these the way it checks typed ones, so the model can propose a change and nothing else. Jarvis then shows what it understood, with the old and the new values, and saves it only after the same person confirms. Every version stays in the database with its author, and the last change can be undone.

## What is stored, and where

Two files on the machine Jarvis runs on:

- `jarvis.db`: the information, the owner and the admins, and the pairs of WhatsApp ids of the people who have written to Jarvis. WhatsApp knows a person by a phone number and by a second id, and Jarvis needs both to recognize the same person.
- `wa-auth.db`: the WhatsApp session. Whoever has this file can connect as Jarvis's account.

Jarvis does not store the questions it gets. The files are not encrypted.

Nothing leaves the machine except the messages to WhatsApp and, if the owner has set up GitHub Copilot, the changes that admins write in plain words. [SECURITY.md](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md) has the details.

## Limits

- Jarvis is not an official WhatsApp client. WhatsApp can ban accounts that use one, so run it on a separate account.
- It understands questions by the words in them. If it does not find something that is recorded, ask with the name of the subject, or ask an admin to add another name for it.
