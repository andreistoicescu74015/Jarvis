Admins keep the information up to date from chat, in plain words or in a short and fixed form. Jarvis stores it in its database, repeats it as it was saved and adds nothing to it. [How it works](How-it-works) explains how the answers are found.

Anyone who can write to Jarvis can ask about everything that is saved. Do not save what should not reach all of them.

## In plain words

Write what is new or what changed after `jarvis save`, in English or in Romanian:

- `jarvis save the atlas meeting is on Friday at 14:00 in room 2`
- `jarvis save ședința atlas se mută luni la 9`
- `jarvis save the invoices are due on 1 February`

After a few seconds Jarvis shows what it understood. Read it, above all the dates, then answer `jarvis yes` to save it or `jarvis no` to drop it. Name the subject, such as "the atlas meeting": when the message could mean another entry too, Jarvis says which. If something else is not clear, it asks, and you send the message again with the answer. Under the preview it repeats the change in the fixed form described below, so that you can correct one line and send it back.

A language model reads these messages, and it can misunderstand. Nothing is saved before you confirm. This works only if the owner has [set it up](Running-Jarvis#plain-language-for-admins); the fixed form always works.

## Keys and numbers

Each thing to know, such as a meeting or a deadline, is an entry. It is stored under a key, such as `atlas/meeting` or `atlas/report-2`: first the subject, then what it is about. A key is created the first time an admin uses it. Upper case and diacritics do not matter, and a space becomes a dash, so `Atlas/Report 2` is the same key as `atlas/report-2`. Answers show a subject and what it is about the way they were written the first time, such as "Atlas: Report 2".

An entry has a number, such as `#12`, and keeps all its versions. A subject can have more names: with `alias atlas` and `to: new office`, both work everywhere.

## The fixed form

Send the statements on the lines under the command, in any chat Jarvis is in:

```
jarvis save
add atlas/meeting
when: 20.11 14:00-16:00
where: Room 2
text: Bring the printed reports.
```

Jarvis shows what it understood. Nothing is saved until the same person answers `jarvis yes` in the same chat, within 15 minutes. `jarvis no` drops it. The Romanian `da` and `nu` work too. If one line is wrong, nothing is saved and the answer names the line, counted from the first one under the command.

One message can hold several statements, with an empty line between them.

| Statement | What it does |
| --- | --- |
| `add <key>` | Adds an entry. It needs `when`, `text` or `url`. |
| `update <target>` | Changes the fields you write and keeps the others. A new `when` or `url` replaces all the old ones, so repeat those that stay. |
| `move <target>` | Changes `when` or `where`. |
| `fix <target>` | Like `update`, for a mistake. The history shows it as a correction. |
| `cancel <target>` | Marks the entry as cancelled. Answers still show it, marked as cancelled, until it gets a new `when`. |
| `retire <target>` | Removes the entry from the answers. |
| `alias <key>` | With `to:`, gives a subject more names, separated by commas. |
| `link <key>` | With `to:`, connects a subject to others that are already saved. When nothing is left to show about it, Jarvis shows theirs. |

A target is a key, when the key has one entry, or a number such as `#12`.

| Field | Example |
| --- | --- |
| `kind` | `event`, `deadline`, `rule`, `link` or `info`. Without it, an entry with a time is an event. Write `deadline` for a last day: questions about deadlines show only these. |
| `when` | See [Times](#times). Repeat the line for several times. |
| `where` | `Room 2`, `online` |
| `for` | `101, 102/1`. A group here is a numbered team or class, and has nothing to do with WhatsApp groups; `102/1` is a part of group 102. Without it the entry is for everyone. |
| `certainty` | `tentative` marks the answers as not confirmed, and `confirmed` takes the mark off. |
| `until` | `22.01`, the last day the entry is shown. |
| `points` | `10` |
| `text`, `note` | Free text. It can go on over the next lines. An empty line ends it, and so does a line that starts with the name of a statement or a field; put a space in front of such a line to keep it in the text. |
| `url` | `Calendar = https://example.org/x`. Repeat the line for several links. |
| `was` | The time or the place you believe is stored now. If it is something else, the change is refused. |

In `update` and `fix`, `-` removes a field, such as `until: -`. It works for `where`, `for`, `until`, `points`, `text`, `note` and `url`.

### Times

- A day, with or without the weekday and the hours: `19.11`, `19.11.2026`, `20.11 14:00`, `20 november 14-16`, `fri 20.11.2026 14:00`. The names of days and months can be in English or in Romanian. A weekday that does not match the date is an error. Without a year, Jarvis takes the date between 90 days ago and 275 days from now.
- Numbered weeks: `week 7`, `week 13-14`.
- Every week: `every fri 16:00-18:00`. When one week is different, keep the entry and write it in a note, such as `note: not on 12 January`. The answers show the note.
- `tbd`, when the date is not known yet.

A time can end with the groups it is for: `(101, 102/1)`.

### Numbered weeks

Jarvis counts the weeks from a Monday you choose and skips the breaks. It needs the first Monday, the number of weeks and the breaks, if there are any.

```
jarvis weeks 05.10.2026 14 21.12-03.01
```

Like any change, it is shown first and saved after `jarvis yes`. Entries such as `when: week 7` move with the numbers, and the preview lists them. What happens every week is not shown on the days of a break.

`jarvis weeks` alone shows the dates of each week.
