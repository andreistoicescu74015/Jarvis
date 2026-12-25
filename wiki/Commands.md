A command is a message such as `jarvis list`. To ask something you need none: [write it in your own words](Using-Jarvis).

`jarvis help` shows how to ask. In a private chat it also shows an admin the commands. `jarvis help save` explains one of them. `jarvis ajutor` and `jarvis ajutor save` do the same in Romanian.

The commands have English names, and three of them also a Romanian one: `ajutor`, `da` and `nu`. A word such as `list` is a command only when the words after it fit. `jarvis list of deadlines` is a question. When an admin uses other words for a command, such as `jarvis show everything`, Jarvis does nothing and names the command. But `jarvis menu` shows the help at once, and `jarvis cancel` drops a change that waits for your `yes`.

## Who can do what

| Role | Can | Who gets it |
| --- | --- | --- |
| everybody | ask, and use the [commands for everybody](#for-everybody) | whoever writes to Jarvis |
| admin | also save, change and take back information, in every chat | the people whom the owner adds with `jarvis admin add` |
| owner | also choose the admins, delete everything, and stop, restart or unlink the bot | one person: the one in [`JARVIS_OWNER`](Running-Jarvis#the-owner), or else the first to send `jarvis admin claim` in a private chat |

The roles are the same in every chat. An admin of a WhatsApp group is not an admin of Jarvis.

The first message of a new admin ties the role to their WhatsApp account: they keep it with a new phone number, and the next holder of the old number does not get it. Until then the role of somebody added by number goes with the number, so ask a new admin to write to Jarvis once. The owner is known by the number itself, so set the new one [in the settings](Running-Jarvis#the-owner) before you give up the old one.

## For everybody

| Command | What it does |
| --- | --- |
| `jarvis help`, `jarvis ajutor` | Says what Jarvis is and how to ask, and names what it knows about: the newest first, at most 20. |
| `jarvis whoami` | Shows whether you are the owner or an admin, and your id. In a private chat the id is your phone number, when WhatsApp shows it. |
| `jarvis ping` | Answers `pong`, which shows that Jarvis is on. |

## For admins

| Command | What it does |
| --- | --- |
| `jarvis save ...` | Takes a change in [plain words](Recording-information) or in the [fixed form](Fixed-form), and shows what it would save. |
| `jarvis yes`, `jarvis da` | Saves the change that Jarvis has just shown you. |
| `jarvis no`, `jarvis nu` | Drops it. After a change in plain words you can add [what is wrong](Recording-information#check-what-it-shows), and Jarvis shows the change again, corrected. |
| `jarvis undo` | Takes back the last save at once, whoever made it, and shows how things are now. Sent again, it takes back the one before. While a change of yours waits for `yes` or `no` in the same chat, it takes nothing back. |
| `jarvis list` | Shows the 20 newest entries, each with its number. `jarvis list atlas` shows all those of one name. |
| `jarvis list #12` | Shows how one entry has changed, and in a private chat who changed it. |
| `jarvis weeks` | Shows the dates of the [numbered weeks](Recording-information#numbered-weeks), or sets them. `jarvis weeks 13` shows one of them. |
| `jarvis status` | Shows how much is saved, what is switched on and which version runs. |
| `jarvis admin` | Shows who the owner and the admins are, in a private chat. |
| `jarvis whoami +40 712 345 678` | Shows the id of somebody else, and in a private chat their role. |

## For the owner

| Command | What it does |
| --- | --- |
| `jarvis status` | In a private chat, starts with [what needs attention](#what-the-owner-sees) and what the others have saved. |
| `jarvis status changes` | In a private chat, shows what the others changed in the last 14 days, with the old and the new values. |
| `jarvis admin add +40 712 345 678` | Makes somebody an admin. Jarvis does not tell them, so ask them to send it `jarvis help` in a private chat: when the number was right, the answer shows what an admin can do. When it does not although the number is right, WhatsApp hides the number from the bot: remove the number with `jarvis admin remove`, then add them with a mention, in a group. |
| `jarvis admin remove +40 712 345 678` | Takes the role away. |
| `jarvis restart` | Restarts the bot. |
| `jarvis shutdown now` | Stops the bot until somebody [starts it again](Running-Jarvis#the-container-has-stopped). On a server set up by the [installer](Deploying), a restart of the server starts it too. |
| `jarvis logout now` | Unlinks the bot from WhatsApp and restarts it. It answers nobody until somebody scans the new QR code in the log. |
| `jarvis reset all` | Deletes everything that is saved, then restarts. The link to WhatsApp (the session), the roles, and the ids and phone numbers of people stay. What was saved before the last [daily copy](Running-Jarvis#daily-copies) can be [brought back](Running-Jarvis#go-back-to-the-copy-of-a-day) for 14 days. |

In place of a number you can mention the person. Do so for somebody with a WhatsApp username, because WhatsApp can hide their number from the bot. Name one person in a message, and write a number with its country code. Until an admin has written to Jarvis with the number they have now, it may not know that a number and a mention are the same person, so remove them the way you added them, in both ways if you used both, and check with `jarvis admin` in a private chat.

## What the owner sees

Jarvis does not write to the owner by itself. When the owner sends `jarvis status` in a private chat, the answer starts with what needs attention:

- an admin who was added at least 14 days ago and has never written to Jarvis, because the number may be wrong
- something that takes place in the next three days and is not confirmed
- no [daily copy](Running-Jarvis#daily-copies) from today or yesterday
- [plain words](Running-Jarvis#plain-words-for-admins) that do not work, with the reason

Then comes who else has saved something in the last 14 days, with the five newest saves. `jarvis status changes` shows each change with the old and the new values, the newest first, as many as fit in one message. The owner's own changes are in neither.

When nothing needs attention and nobody else has saved anything in these 14 days, the answer starts with "All is well." When the bot is off, you get no answer: [a monitor](Deploying#get-told-when-it-is-down) can tell you that.

For the owner, `jarvis admin` in a private chat also shows since when each one is an admin and the day of their last save.
