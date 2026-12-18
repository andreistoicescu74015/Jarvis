The knowledge base holds what was announced to the series: when and where something takes place, deadlines, rules and links. Admins write it from chat. Jarvis repeats what they wrote and adds nothing to it.

## How it is organized

Every entry is kept under a key, such as `mn/colocviu` or `tais/test-2`: first the subject, then what it is about. A key is created the first time an admin uses it. Upper case and diacritics do not matter, and a space becomes a dash, so `TAIS/Test 2` is the same key as `tais/test-2`.

An entry has a number, such as `#12`, and keeps all its versions. A subject can have more names: with `alias mn` and `to: metode numerice`, both work everywhere.

## Asking

Anyone can ask, in plain Romanian, in a private chat with the bot or in any group it is in:

- `jarvis când e colocviul la mn?`
- `jarvis testul 2 la tais`
- `jarvis când am test la poo? sunt la 322`
- `jarvis ce avem săptămâna 13`, `jarvis ce avem mâine`
- `jarvis ce deadline-uri am`
- `jarvis linkul de la drive`

No language model is involved. Jarvis looks for a subject, a kind of activity, a group and a day or a week in the question, and shows the entries that fit, each with the day it was announced. For a question that names none of these it searches the texts of the entries.

- With a group in the question, it leaves out the times and the entries meant for other groups.
- It shows past entries, marked `(a trecut)`, only when there is nothing newer.
- It shows at most five entries. A text longer than 300 characters is cut when there is more than one entry.
- When it has nothing about the thing you asked, it says so before it shows what else it knows about the subject.
- A subject that is also a common word, such as CEL, has to be written in capitals.

## Writing an announcement

Send the statements on the lines under the command, in a private chat with the bot or in any group it is in:

```
jarvis anunt
add tais/test-2
when: vin 20.11 14:00-16:00 (321, 323)
when: vin 20.11 16:00 (322)
where: A02
points: 25
text: Sunt permise patru foi cu notițe.
```

Jarvis shows what it understood. Nothing is saved until the same person answers `jarvis da` in the same chat, within 15 minutes. `jarvis nu` drops it. If one line is wrong, nothing is saved and the answer names the line.

One message can hold several statements, with an empty line between them.

| Statement | What it does |
| --- | --- |
| `add <key>` | Adds an entry. It needs `when`, `text` or `url`. |
| `update <target>` | Changes the fields you write and keeps the others. |
| `move <target>` | Changes `when` or `where`. |
| `fix <target>` | Like `update`, for a mistake. The history shows it as a correction. |
| `cancel <target>` | Marks the entry as cancelled. Answers still show it, with `ANULAT`. |
| `retire <target>` | Removes the entry from the answers. |
| `alias <key>` | With `to:`, gives a subject more names, separated by commas. |
| `link <key>` | With `to:`, connects a subject to others. |

A target is a key, when the key has one entry, or a number such as `#12`.

| Field | Example |
| --- | --- |
| `kind` | `event`, `deadline`, `rule`, `link`, `grades` or `info`. Without it, an entry with a time is an event. |
| `when` | See [Times](#times). Repeat the line for several times. |
| `where` | `A02`, `la curs`, `online` |
| `for` | `321, 322/1`. Without it the entry is for everyone. |
| `certainty` | `tentative` adds `neconfirmat` to the answers. |
| `until` | `22.01`, the last day the entry is shown. |
| `points` | `10` |
| `text`, `note` | Free text. It can go on over the next lines; an empty line ends it. |
| `url` | `Calendar = https://example.org/x`. Repeat the line for several links. |
| `was` | What you believe is stored now. If it is something else, the change is refused. |

### Times

- A day, with or without the weekday and the hours: `19.11`, `vin 20.11 14:00`, `20 noiembrie 14-16`. A weekday that does not match the date is an error. Without a year, Jarvis takes the date between 90 days ago and 275 days from now.
- Teaching weeks: `week 7`, `week 13-14`.
- Every week: `every fri 16:00-18:00`.
- `tbd`, when the date is not known yet.

A time can end with the groups it is for: `(321, 322/1)`.

### Teaching weeks

The number of a week skips the holidays, so Jarvis needs the calendar: the first Monday, the number of teaching weeks and the holidays.

```
jarvis anunt saptamani 28.09.2026 14 21.12-10.01
```

`jarvis anunt saptamani` alone shows the dates of each week.

## Seeing and undoing

- `jarvis anunt lista` shows the newest entries with their numbers, `jarvis anunt lista mn` those of one subject, and `jarvis anunt lista #12` every version of one entry.
- `jarvis anunt undo` takes back the last saved message, whoever sent it. Sent again, it takes back the one before.
- `jarvis reset all` deletes the whole knowledge base.
