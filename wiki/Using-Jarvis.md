Start the message with `jarvis`, `@jarvis` or a mention of its account, in a group and in a private chat. Jarvis ignores everything else, and does not notice when you edit a message: send it again.

A word such as `list` or `help` is a command only when the rest fits it. `jarvis list of deadlines` is a question.

## Asking

Ask in plain words, in English or in Romanian. The answer comes in the language of the question; the texts stay as the admins wrote them. A message that does not show its language, such as `jarvis atlas`, is answered in Romanian.

- `jarvis when is the atlas meeting?`
- `jarvis where is the meeting?`
- `jarvis what is on tomorrow`, `jarvis what is on 21 December`, `jarvis what is on in week 13`
- `jarvis what week is it?`, if the weeks are numbered
- `jarvis what deadlines are there`
- `jarvis link to the invoice form`
- `jarvis când e ședința?`

Every question has to say what it is about, because Jarvis does not remember the one before. It only answers: it sends no reminders and does not say when something changes, so ask again before the day.

How Jarvis chooses what to show:

- With a group number in the question, such as 102, it leaves out what is meant for other groups.
- It shows what has passed, marked as past, only when there is nothing newer or when you ask about that time.
- It shows at most five entries, or ten for a day, a week or a month. A text longer than 300 characters is cut when there is more than one.
- A name that is also a short everyday word in either language, such as LA or IT, has to be written in capitals.

## Roles

- The owner can run every command, and is the only one who can run those in [For the owner](#for-the-owner). There is one owner.
- An admin saves and changes the information.
- Everyone else can ask questions and run the commands in [For everyone](#for-everyone).

The roles belong to Jarvis and are the same in every chat. An admin of a WhatsApp group is not an admin of Jarvis.

An admin who has written to Jarvis since getting the role keeps it after changing the phone number, and whoever gets the old number does not get it. The owner is known by a phone number, or by an id when WhatsApp hides the number: set the new number in the [settings](Running-Jarvis#the-owner) before you give the old one up.

## For everyone

| Command | What it does |
| --- | --- |
| `jarvis help`, or `jarvis ajutor` | Shows how to ask and what you can send, and names the subjects that have something that is not over, the newest first, at most 20. |
| `jarvis help <command>` | Explains one command. |
| `jarvis whoami` | Shows your id, and whether you are the owner or an admin. In a private chat the id is your phone number, when WhatsApp shows it. |
| `jarvis ping` | Answers `pong`. |

## For admins

| Command | What it does |
| --- | --- |
| `jarvis save ...` | Adds or changes [information](Recording-information), in plain words or in the fixed form. |
| `jarvis yes`, `jarvis no` | Saves or drops the change Jarvis has just shown you. |
| `jarvis list`, `jarvis list <subject>` | Shows the newest entries, or those of one subject, with their numbers. Write a dash for a space: `jarvis list new-office`. |
| `jarvis list #12` | Shows every version of one entry, and in a private chat who saved it. |
| `jarvis undo` | Takes back the last saved message at once, whoever sent it. Sent again, it takes back the one before. To put one back, send the lines it shows with `jarvis save` above them, or with `jarvis` in front when they number the weeks. |
| `jarvis weeks ...` | [Numbers the weeks](Recording-information#numbered-weeks), or shows their dates. |
| `jarvis status` | Counts the entries and the admins, and shows what is switched on and which version runs. |
| `jarvis admin` | Lists the owner and the admins, in a private chat. |
| `jarvis whoami <person>` | Shows the id Jarvis uses for somebody else, with the phone number of a mention only in a private chat. |

## For the owner

| Command | What it does |
| --- | --- |
| `jarvis status`, in a private chat | Starts with [what needs attention and what the others saved](#what-the-owner-sees). |
| `jarvis status changes` | Shows what the others changed in the last 14 days, with the old and the new values. |
| `jarvis admin add <person>`, `jarvis admin remove <person>` | Adds or removes an admin. Jarvis does not tell them, so ask a new admin to send `jarvis whoami`: `(admin)` in the answer shows that the number was right. |
| `jarvis reset all` | Deletes all the information, then restarts. The WhatsApp session, the roles, and the ids and phone numbers of people stay. What was saved before the last [daily copy](Running-Jarvis#daily-copies) can be [brought back](Running-Jarvis#go-back-to-the-copy-of-a-day) for 14 days. |
| `jarvis restart` | Restarts the bot. |
| `jarvis shutdown` | Stops the bot until somebody starts it. On a server set up by the [installer](Deploying), a restart of the server starts it too. |
| `jarvis logout` | Unlinks the WhatsApp device, then restarts and prints a new QR code. |

A person is a mention or a phone number with its country code, such as `+40 712 345 678`. Name one person in a message. Use a mention for somebody with a WhatsApp username, because WhatsApp can hide their number from the bot.

## What the owner sees

Jarvis does not write to the owner by itself. When the owner sends `jarvis status` in a private chat, the answer starts with what needs attention:

- an admin who was added at least 14 days ago and has not written to Jarvis since, because the number may be wrong
- an entry of today or the next three days that is not confirmed, which means that it was saved with `certainty: tentative`
- no [daily copy](Running-Jarvis#daily-copies) from today or yesterday
- plain words that do not work, with the reason

Then comes who else saved something in the last 14 days, with the newest five saves. `jarvis status changes` shows every change with the old and the new values, the newest first, as many as fit in one message. The owner's own changes are in neither.

When there is nothing to look at, the first words are "All is well." A bot that is off or not connected cannot answer, not even to `jarvis ping`.

`jarvis admin` in a private chat also shows the owner since when each one is an admin and the day of the last save. After a change that should not have been made, `jarvis undo` takes back the last save, whoever made it, and `jarvis admin remove` takes the role away.
