Jarvis is a program that is logged in to WhatsApp as a linked device, the way WhatsApp Web is. It receives the messages of its account, answers the ones meant for it, and stores what the admins record in a database on the same machine.

## From a message to an answer

1. A message arrives. Jarvis reads only the messages that start with its name, in groups and in private chats.
2. If the message is a command, Jarvis checks that the sender may use it and runs it.
3. Otherwise Jarvis treats it as a question and looks in its database.
4. If nothing fits, it says so.

Jarvis waits a moment, marks the message as read and shows that it is typing before it answers. Answers leave one at a time, with a pause between them.

After a short interruption, such as an update, Jarvis answers what was sent in the last five minutes. Older messages stay without an answer. It answers at most ten messages a minute from one person and thirty in one chat, so that nobody can keep it busy for everybody else.

## How it finds an answer

The information is kept as entries. An entry is one thing to know, such as a meeting, a deadline or a link.

Jarvis compares the words of the question with the entries. It looks for:

- a subject, by its name or one of its other names
- the kind of thing, such as a meeting or a report, also when a verb says it, as in "when do we move"
- a group number, or a place written the way it is saved
- a day, a week or a month, such as "tomorrow", "21 December", "the 21st", "Thursday", "on Thursdays", "week 13" or "in January"

The usual words of a school and an office mean the same in both languages: "ședință" finds a meeting, and "physics" finds `fizica`. In a word of six letters or more, Jarvis also understands one letter that is missing, typed twice or out of order: it reads "meting" as "meeting".

A message can hold several questions, and Jarvis answers the first four. When a sentence ends in a question mark, Jarvis takes the question from there, with what goes on after it, such as "and the picnic", and leaves out what is told around it.

It then shows the entries that fit, as they were written, with the day each one was saved. It marks the ones that are not confirmed, were cancelled or are in the past. When it knows nothing about the thing you asked about, or the entry does not say how much, it says so before it shows anything else about the subject. It does not always say that the day, the place or the person is missing, so look for it in the answer.

If it does not find something that is saved, ask with the name of the subject, or ask an admin to add another name for it.

No language model takes part in answering, so Jarvis cannot make an answer up.

## One set of data

All chats share the same information and the same roles. What an admin saves in a private chat is the answer in every group.

## Changes

An admin writes a change as a few short lines, or in plain words that GitHub Copilot, a language model, turns into the same lines. Jarvis checks both the same way, so the model can only propose. [Recording information](Recording-information) explains the rest.

The owner can look up [who changed what](Using-Jarvis#what-the-owner-sees).

## What is stored, and where

Everything is in two files on the machine Jarvis runs on. One has the information, the roles, and the WhatsApp ids and phone numbers of the people who have written to Jarvis; next to it are [daily copies](Running-Jarvis#daily-copies) of it. The other has the WhatsApp session. Jarvis does not store the questions it gets; they stay in the WhatsApp chats of its account, where whoever has the phone of the bot can read them.

[SECURITY.md](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md) lists exactly what is stored, who could read it, and what is sent to GitHub Copilot.
