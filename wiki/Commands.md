Start a message with `jarvis`, or mention the bot, in a private chat or in a group. `jarvis help` lists the commands you can run and `jarvis man <command>` explains one in detail.

## Roles

There are two roles:

- An admin can run every command, in every chat.
- Everyone else can run only the commands in [For everyone](#for-everyone).

The role belongs to Jarvis. An admin of a WhatsApp group is not an admin of Jarvis.

The `JARVIS_ADMINS` setting lists admins as phone numbers with their country code or as the ids `jarvis whoami` prints, separated by commas. These admins are fixed: nobody can remove them from chat. An admin can add others with `jarvis admin add`. Jarvis stores those in its database, where they survive a restart and `jarvis reset all`.

The last admin cannot be removed, because with no admin left anyone could claim the role.

## For everyone

| Command | What it does |
| --- | --- |
| `jarvis <question>` | Answers from the announcements. See [Knowledge base](Knowledge-base#asking). |
| `jarvis ping` | Answers `pong`. |
| `jarvis help` | Lists the commands you can run. |
| `jarvis man <command>` | Explains one command. |
| `jarvis whoami` | Shows your id and whether you are an admin. |

## For admins

| Command | What it does |
| --- | --- |
| `jarvis anunt ...` | Records, changes, lists and undoes announcements. See [Knowledge base](Knowledge-base). |
| `jarvis da`, `jarvis nu` | Saves or drops the announcement Jarvis has just shown you. |
| `jarvis admin` | Lists the admins. |
| `jarvis admin add <person>`, `jarvis admin remove <person>` | Adds or removes an admin. |
| `jarvis schedule ...` | Posts a message later, once or repeatedly. `jarvis man schedule` lists the forms. |
| `jarvis status` | Counts the announcements, the scheduled messages and the admins. |
| `jarvis whoami <person>` | Shows the id Jarvis uses for somebody else. |
| `jarvis whoami forget <person>` | Deletes the stored pair of ids of a person whose number changed hands. |
| `jarvis ai` | Shows whether an AI provider is configured and what it has used. |
| `jarvis reset all` | Deletes everything except the WhatsApp session and the admins, then restarts. |
| `jarvis restart` | Restarts the bot. |
| `jarvis shutdown` | Stops the bot until somebody starts it on the server. |
| `jarvis logout` | Unlinks the WhatsApp device, then restarts and prints a new QR code. |

A person is a mention or a phone number with its country code, such as `+40 712 345 678`. `jarvis whoami` takes the number without spaces.

## Where it answers

Jarvis answers in every chat it can read: in private and in every group it is a member of. Nothing has to be turned on.

All chats share one set of data. An announcement recorded in one chat is the answer in all of them, `jarvis schedule list` shows the same list everywhere, and an admin is an admin everywhere. Only two things belong to a chat: a scheduled message is posted in the chat it was written in, and `jarvis da` confirms what was shown in the same chat.

When the bot is removed from a group, the messages scheduled there are cancelled.
