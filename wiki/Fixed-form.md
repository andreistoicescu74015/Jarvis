In the fixed form you write a change line by line. It always works, also when nobody has switched on [plain words](Recording-information), and no language model reads it. `jarvis help form` shows it in the chat.

```
You:    jarvis save
        add Atlas/invoice
        kind: deadline
        when: 20.01 12:00
        text: Send it to the front desk.
Jarvis: New: Atlas: invoice
        Due: Wednesday, 20 January 2027, 12:00
        Text: Send it to the front desk.

        Nothing is saved yet. Send jarvis yes to save it (within 15 minutes), or jarvis no
        if it is wrong.

You:    jarvis yes
Jarvis: Saved. I added Atlas: invoice: Wednesday, 20 January 2027, 12:00.
        I write to nobody about it. If a group has to know, ask me there: jarvis atlas
        invoice.
        jarvis undo takes back the last save, whoever made it.
```

- The first line under `jarvis save` says what to do and with what.
- Each line under it is a field: its name, a colon and the value.
- An empty line starts the next change, so one message can hold several.

Nothing is saved until you answer `jarvis yes`, in the same chat and within 15 minutes. When one line is wrong, nothing is saved, and Jarvis says how to correct it.

## Names and numbers

A name has a subject and, after a slash, the thing: `Atlas/invoice`. The subject alone is a name too, such as `Parking`. Write it with its capitals and diacritics the first time, because the answers show it that way. After that `atlas/invoice` means the same, and so does `Atlas: invoice`, the way the answers write it.

For something that is saved already, you can write its number instead, such as `#12`. `jarvis list atlas` shows the numbers. You need the number when two entries have the same name.

## What to do

| First line | What it does |
| --- | --- |
| `add Atlas/invoice` | Adds something new. It needs `when`, `text` or `url`. |
| `update #12` | Changes the fields under it and keeps the others. |
| `move #12` | Changes `when` or `where`. |
| `fix #12` | Does the same as `update`. The history shows it as the correction of a mistake. |
| `cancel #12` | It does not take place any more. The answers still show it, as cancelled. Write the reason in `note`. |
| `retire #12` | Takes it out of the answers. |
| `alias Atlas` | Gives a subject more names: `to: new office, building B`. |
| `link Atlas` | Connects it to another subject: `to: Orion`. When nothing is left to show about one, Jarvis shows the other. |

`cancel` is for good. When only one day of something weekly falls out, write a note instead:

```
You:    jarvis save
        update Atlas/ședință
        note: Not on 15 January.
Jarvis: Change: Atlas: ședință (#1)
        Note: Not on 15 January.

        Nothing is saved yet. Send jarvis yes to save it (within 15 minutes), or jarvis no
        if it is wrong.
```

The answers show the note until somebody changes it.

A new `when` replaces all the old times, and a new `url` all the old links, so repeat those that stay. A new `when` for something cancelled brings it back.

Only `jarvis undo` takes back an `alias` or a `link`, together with everything saved after it.

## The fields

| Field | Example | |
| --- | --- | --- |
| `when` | `20.01 12:00` | [How to write a time](#times). Repeat the line for several times. |
| `where` | `Room 2` | |
| `for` | `101, 102/1` | The numbered classes or teams it is meant for. `102/1` is a part of 102. Without this field it is for everybody. People without a number go in the name, such as `team leaders/meeting`. |
| `kind` | `deadline` | For a last day. Questions about deadlines show only these. The others are `event`, `rule`, `link` and `info`, and Jarvis chooses between them when you write none. |
| `certainty` | `tentative` | The answers say "not confirmed", until `certainty: confirmed`. |
| `until` | `22.01` | The last day on which it is shown. |
| `points` | `10` | |
| `text`, `note` | `Bring the plan.` | It can go on over the next lines, up to an empty one. A line in it that starts with the name of a field or with a word such as `add` needs a space in front. |
| `url` | `Calendar = https://example.org/x` | A name and an address. Repeat the line for several links. |
| `was` | `Room 2` | The time or the place that you think is saved now. If something else is, the change is refused. |

`-` takes a field away in `update` and `fix`, such as `until: -`. It works for all but `when`, `kind` and `certainty`.

An `until` that has passed goes away when you update, move or fix the entry, and so does one that comes before a new time.

## Times

| To say | Write |
| --- | --- |
| a day | `20.01`, `20 january`, `wed 20.01.2027` |
| a day and an hour | `20.01 12:00`, `20.01 14:00-16:00` |
| several days in a row | `3-5 feb`, `28 dec - 3 jan`, `03.02 - 05.02 09:00-17:00` with the hours of each day |
| every week | `every fri 16:00-18:00` |
| a [numbered week](Recording-information#numbered-weeks) | `week 7`, `week 13-14` |
| that it is not known yet | `tbd` |
| a time for some groups only | `every thu 12:00-14:00 (101, 102/1)` |

- The names of days and months can be in English or in Romanian. A weekday that does not fit the date is refused.
- An hour and a group can have the usual words around them, such as `20.01 from 14:00 to 16:00` or `20.01 la 14 (grupele 101 și 102)`.
- Without a year, it is the date between 90 days ago and 275 days from now.
- Something weekly is shown from the day it is saved until the day in `until`. When it starts later, say so in a note.
- For every two weeks or every month, repeat `when` with each date.
- An end after midnight goes in the text.
