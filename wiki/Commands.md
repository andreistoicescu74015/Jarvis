In a group, start the message with `jarvis` or mention the bot. In a private chat you can leave the name out: `status` does the same as `jarvis status`. `jarvis help` lists the commands you can run and `jarvis man <command>` explains one in detail.

## Roles

- The owner can run every command, and is the only one who can add or remove admins. There is one owner.
- An admin can run every command, except for adding and removing admins.
- Everyone else can ask questions and run the commands in [For everyone](#for-everyone).

The roles belong to Jarvis and are the same in every chat. An admin of a WhatsApp group is not an admin of Jarvis.

The owner is the phone number in the `JARVIS_OWNER` setting. Without that setting, the first person who sends `jarvis admin claim` to the bot in a private chat becomes the owner. Setting `JARVIS_OWNER` later replaces that person.

## For everyone

| Command | What it does |
| --- | --- |
| `jarvis <question>` | Answers from the announcements. See [Knowledge base](Knowledge-base#asking). |
| `jarvis ping` | Answers `pong`. |
| `jarvis help` | Lists the commands you can run. |
| `jarvis man <command>` | Explains one command. |
| `jarvis whoami` | Shows your id and your role. |

## For admins

| Command | What it does |
| --- | --- |
| `jarvis anunt ...` | Records, changes, lists and undoes announcements. See [Knowledge base](Knowledge-base). |
| `jarvis da`, `jarvis nu` | Saves or drops the announcement Jarvis has just shown you. |
| `jarvis admin` | Lists the owner and the admins. |
| `jarvis admin add <person>`, `jarvis admin remove <person>` | Adds or removes an admin. Only for the owner. |
| `jarvis schedule ...` | Posts a message later, once or repeatedly. `jarvis man schedule` lists the forms. |
| `jarvis status` | Counts the announcements, the scheduled messages and the admins. |
| `jarvis whoami <person>` | Shows the id Jarvis uses for somebody else. |
| `jarvis whoami forget <person>` | Deletes the stored pair of ids of a person whose number changed hands. |
| `jarvis ai` | Shows whether an AI provider is configured and what it has used. |
| `jarvis reset all` | Deletes everything except the WhatsApp session, the owner and the admins, then restarts. |
| `jarvis restart` | Restarts the bot. |
| `jarvis shutdown` | Stops the bot until somebody starts it on the server. |
| `jarvis logout` | Unlinks the WhatsApp device, then restarts and prints a new QR code. |

A person is a mention or a phone number with its country code, such as `+40 712 345 678`. `jarvis whoami` takes the number without spaces.

## Where it answers

Jarvis answers in private and in every group it is a member of. Nothing has to be turned on. In a group it reads only the messages that call it by name.

All chats share one set of data. An announcement recorded in one chat is the answer in all of them, `jarvis schedule list` shows the same list everywhere, and an admin is an admin everywhere. Only two things belong to a chat: a scheduled message is posted in the chat it was written in, and `jarvis da` confirms what was shown in the same chat.

When the bot is removed from a group, the messages scheduled there are cancelled.
