Start the message with `jarvis` or `@jarvis`, in a group and in a private chat. Jarvis ignores everything else.

A word such as `list` or `help` is a command only when the rest fits it. `jarvis list of deadlines` is a question.

## Asking

Ask in plain words, in English or in Romanian. The answer comes in the language of the question; the texts stay as the admins wrote them.

- `jarvis when is the atlas meeting?`
- `jarvis where is the meeting?`
- `jarvis what is on tomorrow`, `jarvis what is on 21 December`, `jarvis what is on in week 13`
- `jarvis what deadlines are there`
- `jarvis link to the invoice form`
- `jarvis când e ședința?`

How Jarvis chooses what to show:

- With a group number in the question, such as 102, it leaves out what is meant for other groups.
- It shows what has passed, marked as past, only when there is nothing newer.
- It shows at most five entries, or ten for a day, a week or a month. A text longer than 300 characters is cut when there is more than one.
- A name that is also a common Romanian word, such as LA, has to be written in capitals.

## Roles

- The owner can run every command, and is the only one who can run those in [For the owner](#for-the-owner). There is one owner.
- An admin records and changes the information.
- Everyone else can ask questions and run the commands in [For everyone](#for-everyone).

The roles belong to Jarvis and are the same in every chat. An admin of a WhatsApp group is not an admin of Jarvis. An admin keeps the role after changing the phone number, and the number does not bring the role to its next owner. [Running Jarvis](Running-Jarvis#the-owner) explains how the owner is set.

## For everyone

| Command | What it does |
| --- | --- |
| `jarvis help`, or `jarvis ajutor` | Shows how to ask and what you can send. |
| `jarvis help <command>` | Explains one command. |
| `jarvis whoami` | Shows your id and your role. |
| `jarvis ping` | Answers `pong`. |

## For admins

| Command | What it does |
| --- | --- |
| `jarvis save ...` | Adds or changes [information](Recording-information), in plain words or in the fixed form. |
| `jarvis yes`, `jarvis no` | Saves or drops the change Jarvis has just shown you. |
| `jarvis list`, `jarvis list <subject>` | Shows what is saved, with the number of each entry. `jarvis list #12` shows every version of one. |
| `jarvis undo` | Takes back the last save. |
| `jarvis weeks ...` | [Numbers the weeks](Recording-information#numbered-weeks), or shows their dates. |
| `jarvis status` | Counts the entries and the admins, and shows what is switched on and which version runs. |
| `jarvis admin` | Lists the owner and the admins. |
| `jarvis whoami <person>` | Shows the id Jarvis uses for somebody else. |

## For the owner

| Command | What it does |
| --- | --- |
| `jarvis admin add <person>`, `jarvis admin remove <person>` | Adds or removes an admin. |
| `jarvis reset all` | Deletes everything except the WhatsApp session, the owner and the admins, then restarts. |
| `jarvis restart` | Restarts the bot. |
| `jarvis shutdown` | Stops the bot until somebody starts it, or until the server restarts. |
| `jarvis logout` | Unlinks the WhatsApp device, then restarts and prints a new QR code. |

A person is a mention or a phone number with its country code, such as `+40 712 345 678`.
