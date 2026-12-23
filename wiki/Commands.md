A command is a message such as `jarvis list`. To ask something you need none: [write it in your own words](Using-Jarvis).

`jarvis help` shows how to ask. An admin also sees the commands there. `jarvis help save` explains one of them. `jarvis ajutor` and `jarvis ajutor save` do the same in Romanian.

A word such as `list` is a command only when the words after it fit. `jarvis list of deadlines` is a question.

## Who can do what

| Role | Can | Who gets it |
| --- | --- | --- |
| everybody | ask, and use the [commands for everybody](#for-everybody) | whoever writes to Jarvis |
| admin | also save, change and take back information, in every chat | the people whom the owner adds with `jarvis admin add` |
| owner | also choose the admins, delete everything, and stop, restart or unlink the bot | one person, set by [`JARVIS_OWNER`](Running-Jarvis#the-owner) |

The roles are the same in every chat. An admin of a WhatsApp group is not an admin of Jarvis.

An admin who gets a new phone number keeps the role, if they had written to Jarvis since they got it. The next holder of the old number does not get it. The owner is known by the number itself, so set the new one [in the settings](Running-Jarvis#the-owner) before you give up the old one.

## For everybody

| Command | What it does |
| --- | --- |
| `jarvis help`, `jarvis ajutor` | Says what Jarvis is and how to ask, and names what it knows about: the newest first, at most 20. |
| `jarvis whoami` | Shows your id, and whether you are the owner or an admin. In a private chat the id is your phone number, when WhatsApp shows it. |
| `jarvis ping` | Answers `pong`, which shows that Jarvis is on. |

## For admins

| Command | What it does |
| --- | --- |
| `jarvis save ...` | Shows what would be [saved](Recording-information), in plain words or in the [fixed form](Fixed-form). |
| `jarvis yes`, `jarvis da` | Saves the change that Jarvis has just shown you. |
| `jarvis no`, `jarvis nu` | Drops it, and shows how to correct it. |
| `jarvis undo` | Takes back the last save at once, whoever made it, and shows how things are now. Sent again, it takes back the one before. |
| `jarvis list` | Shows the 20 newest entries, each with its number. `jarvis list atlas` shows those of one name. |
| `jarvis list #12` | Shows how one entry has changed, and in a private chat who changed it. |
| `jarvis weeks` | Shows the dates of the [numbered weeks](Recording-information#numbered-weeks), or sets them. |
| `jarvis status` | Shows how much is saved, what is switched on and which version runs. |
| `jarvis admin` | Shows who the owner and the admins are, in a private chat. |
| `jarvis whoami +40 712 345 678` | Shows who somebody else is to Jarvis. |

## For the owner

| Command | What it does |
| --- | --- |
| `jarvis status` | In a private chat, starts with [what needs attention](#what-the-owner-sees) and what the others have saved. |
| `jarvis status changes` | Shows what the others changed in the last 14 days, with the old and the new values. |
| `jarvis admin add +40 712 345 678` | Makes somebody an admin. Jarvis does not tell them, so ask them to send it `jarvis help`: when the number was right, the answer shows what an admin can do. |
| `jarvis admin remove +40 712 345 678` | Takes the role away. |
| `jarvis restart` | Restarts the bot. |
| `jarvis shutdown now` | Stops the bot until somebody starts it at the server. On a server set up by the [installer](Deploying), a restart of the server starts it too. |
| `jarvis logout now` | Unlinks the bot from WhatsApp and restarts it. It answers nobody until somebody scans the new QR code in the log. |
| `jarvis reset all` | Deletes everything that is saved, then restarts. The link to WhatsApp, the roles, and the ids and phone numbers of people stay. What was saved before the last [daily copy](Running-Jarvis#daily-copies) can be [brought back](Running-Jarvis#go-back-to-the-copy-of-a-day) for 14 days. |

In place of a number you can mention the person. Do so for somebody with a WhatsApp username, because WhatsApp can hide their number from the bot. Name one person in a message, and write a number with its country code.

## What the owner sees

Jarvis does not write to the owner by itself. When the owner sends `jarvis status` in a private chat, the answer starts with what needs attention:

- an admin who was added at least 14 days ago and has not written to Jarvis since, because the number may be wrong
- something that takes place in the next three days and is not confirmed
- no [daily copy](Running-Jarvis#daily-copies) from today or yesterday
- [plain words](Running-Jarvis#plain-words-for-admins) that do not work, with the reason

Then comes who else has saved something in the last 14 days, with the five newest saves. `jarvis status changes` shows all of them with the old and the new values, as many as fit in one message. The owner's own changes are in neither.

When there is nothing to look at, the answer starts with "All is well." A bot that is off cannot say so, and [a monitor](Deploying#get-told-when-it-is-down) can.

For the owner, `jarvis admin` in a private chat also shows since when each one is an admin and the day of their last save.
