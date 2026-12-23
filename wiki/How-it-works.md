Jarvis is a program that is logged in to WhatsApp as a linked device, the way WhatsApp Web is. It receives the messages of its account and answers the ones that start with its name. What the admins save is in a database on the same machine.

## From a message to an answer

1. A message arrives. Jarvis reads only messages that start with its name, in groups and in private chats. A greeting may stand before the name.
2. If it is a command, Jarvis checks that the sender may use it, and runs it.
3. Otherwise it is a question, and Jarvis looks for the answer in its database.
4. If nothing fits, Jarvis says so.

Before it answers, Jarvis waits a moment, marks the message as read and shows that it is typing. Answers leave one at a time, with a pause between them. It answers at most ten messages a minute from one person and thirty in one chat, so that nobody can keep it busy for everybody else.

After a short interruption, such as an update, Jarvis answers what was sent in the last five minutes. Older messages get no answer.

The answer is in the language of the message, English or Romanian. When a message shows none, such as `jarvis list`, Jarvis uses the language that the same person wrote in last.

## How it finds an answer

An entry is one thing to know, such as a meeting, a deadline or a link. Jarvis compares the words of the question with the entries, and looks for:

- a name, such as Orion, or another name that an admin gave it
- the kind of thing, such as a meeting or a report. A verb can say it too, as in "when do we move".
- the number of a group
- a place, written the way it is saved
- a day, a week or a month, such as "tomorrow", "21 December", "on Thursdays", "week 13" or "in January"

The usual words of a school and an office mean the same in both languages: "ședință" finds a meeting, and "physics" finds `Fizică`. In a word of six letters or more, one letter may be missing, typed twice or out of order: "meting" is read as "meeting".

A message can hold several questions, and Jarvis answers the first four. When a sentence ends in a question mark, Jarvis takes the question from there and leaves out what is told around it.

The answer shows the entries that fit, as they were written, with the day of their last change. It says which are not confirmed, cancelled or past. To "what is new?" it lists the entries that were saved last and are not over, each on one line. When Jarvis knows nothing about the thing you asked about, it says so first, and then shows what it knows about the same subject. It cannot always tell that a detail is missing, so read whether the answer has what you asked for.

When it does not find something that is saved, ask with its name, or ask an admin to give it another name.

No language model takes part in an answer, so Jarvis cannot make one up.

## One set of data

All chats share the same information and the same roles. What an admin saves in a private chat is the answer in every group.

## Changes

An admin writes a change in the [fixed form](Fixed-form) or in [plain words](Recording-information). Plain words go to GitHub Copilot, a language model, which turns them into the fixed form. Jarvis checks both in the same way and shows the result. Only the admin can save it, so the model never changes anything by itself.

Each change makes a new version of an entry, and the earlier ones stay in its history. The owner can look up [who changed what](Commands#what-the-owner-sees).

## What is stored, and where

Everything is in two files on the machine that Jarvis runs on:

- The first has the information, the roles, and the WhatsApp ids and phone numbers of the people who have written to Jarvis. The [daily copies](Running-Jarvis#daily-copies) next to it have the same.
- The second has the link to WhatsApp, with the ids and phone numbers of people in the chats and groups of the account.

Jarvis does not store the questions it gets. They stay in the WhatsApp chats of its account, where whoever has the phone of the bot can read them.

[SECURITY.md](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md) lists exactly what is stored, who could read it, and what is sent to GitHub Copilot.
