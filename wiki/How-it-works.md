Jarvis is a program that is logged in to WhatsApp as a linked device, the way WhatsApp Web is. It receives the messages of its account and answers the ones that start with its name. What the admins save is in a database on the same machine.

## From a message to an answer

1. A message arrives. Jarvis reads only messages that start with its name, in groups and in private chats. A greeting may stand before the name.
2. If it is a command, Jarvis checks that the sender may use it, and runs it.
3. If it asks for something that Jarvis does not do, such as a reminder, Jarvis says so and what you can do instead.
4. Otherwise it is a question, and Jarvis looks for the answer in its database. If nothing fits, it says so.

Before it answers, Jarvis waits a moment, marks the message as read and shows that it is typing. Answers leave one at a time, with a pause between them. It answers at most ten messages a minute from one person and thirty in one chat, so that nobody can keep it busy for everybody else.

After a short interruption, such as an update, Jarvis answers what was sent in the last five minutes. Older messages get no answer.

The answer is in the language of the message, English or Romanian. When a message shows none, such as `jarvis atlas`, Jarvis uses the language that the same person wrote in last. It keeps that only in memory. While it knows none, because the person is new or Jarvis has restarted, it goes by the usual words in the message, such as "meeting" or "ședință". Without such a word it answers a question in Romanian and a command in English, and says in both languages what it does not do or did not understand.

## How it finds an answer

An entry is one thing to know, such as a meeting, a deadline or a link. Jarvis compares the words of the question with the entries, and looks for:

- a name, such as Orion, or another name that an admin gave it
- the kind of thing, such as a meeting or a report. A verb can say it too, as in "when do we move".
- the number of a group
- a place, written the way it is saved
- a day, a week or a month, such as "tomorrow", "21 December", "on Thursdays", "week 13" or "in January"

The usual words of a school and an office mean the same in both languages: "ședință" finds a meeting, and "physics" finds `Fizică`. In a name or a usual word of six letters or more, one letter may be missing, typed twice or out of order, but not the first, and a missing last letter is not always noticed: "meting" is read as "meeting". A place has to be written without a mistake.

A message can hold several questions when each names what it is about, and Jarvis answers the first four. A question that names nothing, such as "what is on tomorrow?" or "what deadlines are there?", is read together with the one next to it, so send it in a message of its own. When a sentence ends in a question mark, Jarvis takes the question from there. From what is told around it, it uses only the number of a group and what the question leaves open, such as which workshop in "The Orion workshop was moved. When is it?"

The answer shows the entries that fit, with their text as it was written and the day of their last change. [Using Jarvis](Using-Jarvis#read-the-answer) says how many it shows at once, when it cuts a long text, and what it shows when nothing is saved about the thing you asked about. To "what is new?" it lists the entries that were saved last and are not over, each on one line. When the last change replaced the time, the place or "not confirmed", the line also has what was there before, but not after a correction or an `undo`.

When it does not find something that is saved, ask with its name, or ask an admin to give it another name.

No language model takes part in an answer, so Jarvis cannot make one up.

## One set of data

All chats share the same information and the same roles. What an admin saves in a private chat is the answer in every group.

## Changes

An admin writes a change in the [fixed form](Fixed-form) or in [plain words](Recording-information). Plain words work when the owner has [connected GitHub Copilot](Running-Jarvis#plain-words-for-admins): they go to this language model, which turns them into the fixed form. Jarvis checks both in the same way and shows the result. Only the admin can save it, so the model never changes anything by itself.

Each change makes a new version of an entry, and the earlier ones stay in its history. In a private chat an admin can see [who changed an entry](Commands#for-admins), and the owner [who changed what in the last 14 days](Commands#what-the-owner-sees).

## What is stored, and where

The data is in two files on the machine that Jarvis runs on:

- The first has the information, the roles, and the WhatsApp ids and phone numbers of the people who have written to Jarvis. The [daily copies](Running-Jarvis#daily-copies) next to it have the same.
- The second has the link to WhatsApp, with the ids and phone numbers of people in the chats, groups and contacts of the account.

A [backup](Running-Jarvis#backup-and-restore) has both files and the daily copies. A server makes one before each update.

Jarvis does not store the questions it gets. They stay in the WhatsApp chats of its account, where whoever has the phone of the bot can read them.

[SECURITY.md](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md) lists exactly what is stored, who could read it, and what is sent to GitHub Copilot.
