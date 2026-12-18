Admins keep the information up to date from chat, in a short and fixed form. Jarvis stores it in its database, repeats it as it was written and adds nothing to it. [How it works](How-it-works) explains how the answers are found.

## Keys and numbers

The information is kept as entries. An entry is one thing to know, such as a meeting or a deadline, and is stored under a key, such as `atlas/meeting` or `atlas/report-2`: first the subject, then what it is about. A key is created the first time an admin uses it. Upper case and diacritics do not matter, and a space becomes a dash, so `Atlas/Report 2` is the same key as `atlas/report-2`.

An entry has a number, such as `#12`, and keeps all its versions. A subject can have more names: with `alias atlas` and `to: new office`, both work everywhere.

## Adding and changing

Send the statements on the lines under the command, in any chat Jarvis is in:

```
jarvis announce
add atlas/meeting
when: fri 20.11 14:00-16:00
where: Room 2
text: Bring the printed reports.
```

Jarvis shows what it understood. Nothing is saved until the same person answers `jarvis yes` in the same chat, within 15 minutes. `jarvis no` drops it. The Romanian `da` and `nu` work too. If one line is wrong, nothing is saved and the answer names the line.

One message can hold several statements, with an empty line between them.

| Statement | What it does |
| --- | --- |
| `add <key>` | Adds an entry. It needs `when`, `text` or `url`. |
| `update <target>` | Changes the fields you write and keeps the others. |
| `move <target>` | Changes `when` or `where`. |
| `fix <target>` | Like `update`, for a mistake. The history shows it as a correction. |
| `cancel <target>` | Marks the entry as cancelled. Answers still show it, marked as cancelled. |
| `retire <target>` | Removes the entry from the answers. |
| `alias <key>` | With `to:`, gives a subject more names, separated by commas. |
| `link <key>` | With `to:`, connects a subject to others. |

A target is a key, when the key has one entry, or a number such as `#12`.

| Field | Example |
| --- | --- |
| `kind` | `event`, `deadline`, `rule`, `link` or `info`. Without it, an entry with a time is an event. |
| `when` | See [Times](#times). Repeat the line for several times. |
| `where` | `Room 2`, `online` |
| `for` | `101, 102/1`. Groups are numbers. Without it the entry is for everyone. |
| `certainty` | `tentative` marks the answers as not confirmed. |
| `until` | `22.01`, the last day the entry is shown. |
| `points` | `10` |
| `text`, `note` | Free text. It can go on over the next lines; an empty line ends it. |
| `url` | `Calendar = https://example.org/x`. Repeat the line for several links. |
| `was` | What you believe is stored now. If it is something else, the change is refused. |

### Times

- A day, with or without the weekday and the hours: `19.11`, `fri 20.11 14:00`, `20 november 14-16`. The names of days and months can be in English or in Romanian. A weekday that does not match the date is an error. Without a year, Jarvis takes the date between 90 days ago and 275 days from now.
- Numbered weeks: `week 7`, `week 13-14`.
- Every week: `every fri 16:00-18:00`.
- `tbd`, when the date is not known yet.

A time can end with the groups it is for: `(101, 102/1)`.

### Numbered weeks

Jarvis counts the weeks from a Monday you choose and skips the breaks. It needs the first Monday, the number of weeks and the breaks.

```
jarvis announce weeks 05.10.2026 14 21.12-03.01
```

`jarvis announce weeks` alone shows the dates of each week.

## Seeing and undoing

- `jarvis announce list` shows the newest entries with their numbers, `jarvis announce list atlas` those of one subject, and `jarvis announce list #12` every version of one entry.
- `jarvis announce undo` takes back the last saved message, whoever sent it. Sent again, it takes back the one before.
- `jarvis reset all` deletes all the information. Only the owner can send it.
