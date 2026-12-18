In a group, start the message with `jarvis` or mention the bot. In a private chat, just write. The examples below have the name in front; in a private chat you can leave it out.

## Asking

Ask in plain words, in English or in Romanian. The answer comes in the language of the question; the texts stay as the admins wrote them.

- `jarvis when is the atlas meeting?`
- `jarvis where is the meeting?`
- `jarvis what is on tomorrow`, `jarvis what is on in week 13`
- `jarvis what deadlines are there`
- `jarvis link to the invoice form`
- `jarvis când e ședința?`

How Jarvis chooses what to show:

- With a group number in the question, such as 102, it leaves out what is meant for other groups.
- It shows past announcements, marked as past, only when there is nothing newer.
- It shows at most five announcements. A text longer than 300 characters is cut when there is more than one.
- A name that is also a common Romanian word, such as LA, has to be written in capitals.

## Roles

- The owner can run every command, and is the only one who can run those in [For the owner](#for-the-owner). There is one owner.
- An admin records and changes the information.
- Everyone else can ask questions and run the commands in [For everyone](#for-everyone).

The roles belong to Jarvis and are the same in every chat. An admin of a WhatsApp group is not an admin of Jarvis. [Running Jarvis](Running-Jarvis#the-owner) explains how the owner is set.

## For everyone

| Command | What it does |
| --- | --- |
| `jarvis help` | Lists the commands you can run. |
| `jarvis man <command>` | Explains one command. |
| `jarvis whoami` | Shows your id and your role. |
| `jarvis ping` | Answers `pong`. |

## For admins

| Command | What it does |
| --- | --- |
| `jarvis announce ...` | Records, changes, lists and undoes [announcements](Announcements). |
| `jarvis yes`, `jarvis no` | Saves or drops the announcement Jarvis has just shown you. |
| `jarvis schedule ...` | Posts a message later in the same chat, once or repeatedly. `jarvis man schedule` lists the forms. |
| `jarvis status` | Counts the announcements, the scheduled messages and the admins. |
| `jarvis admin` | Lists the owner and the admins. |
| `jarvis whoami <person>` | Shows the id Jarvis uses for somebody else. |
| `jarvis ai` | Shows whether an AI provider is configured and what it has used. |

A scheduled message is posted in the chat it was written in. When the bot is removed from a group, the messages scheduled there are cancelled.

## For the owner

| Command | What it does |
| --- | --- |
| `jarvis admin add <person>`, `jarvis admin remove <person>` | Adds or removes an admin. |
| `jarvis whoami forget <person>` | Deletes the stored pair of ids of a person whose number changed hands. |
| `jarvis reset all` | Deletes everything except the WhatsApp session, the owner and the admins, then restarts. |
| `jarvis restart` | Restarts the bot. |
| `jarvis shutdown` | Stops the bot until somebody starts it on the server. |
| `jarvis logout` | Unlinks the WhatsApp device, then restarts and prints a new QR code. |

A person is a mention or a phone number with its country code, such as `+40 712 345 678`. `jarvis whoami` takes the number without spaces.
