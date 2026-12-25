In the fixed form you write a change line by line. It works also when nobody has switched on [plain words](Recording-information), and no language model reads it, unless a mistake makes Jarvis take it for plain words. `jarvis help form` shows it in the chat, and `jarvis ajutor form` shows it in Romanian.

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

- All of it is one message. On a computer, Shift+Enter begins a new line, and Enter alone sends the message.
- The first line under `jarvis save` says what to do and with what.
- Each line under it is a field: its name, a colon and the value.
- An empty line starts the next change, so one message can hold several.

Nothing is saved until you answer `jarvis yes`, in the same chat and within 15 minutes. When one line is wrong, nothing is saved, and Jarvis says how to correct it. Then copy your message, correct it and send all of it again.

## Names and numbers

A name has a subject and, after a slash, the thing: `Atlas/invoice`. The subject alone is a name too, such as `Parking`. Write it with its capitals and diacritics the first time, because the answers show it that way. After that `atlas/invoice` means the same, and so does `Atlas: invoice`, the way the answers write it. The first spelling stays, also when you take the entry out and add it again: only `jarvis undo` takes it back, together with everything saved after it.

For something that is saved already, you can write its number instead, such as `#12`, but not with `alias` and `link`. `jarvis list atlas` shows the numbers, with the names in small letters, without diacritics and with a dash for every space, such as `atlas/report-2`. You can write a name that way too. You need the number when two entries have the same name.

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
| `link Atlas` | Connects it to another subject: `to: Orion`. When nothing is saved about one any more, its name alone, as in `jarvis atlas`, shows the other. |

`cancel` is for good. When something weekly does not take place on one day, write a note instead:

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

A new value takes the place of the old one. This goes for `when`, `url` and `note` too: a new `when` replaces all the old times, so repeat those that stay. A new `when` for something cancelled brings it back, and removes the note that said why it was cancelled.

Only `jarvis undo` takes back an `alias` or a `link`, together with everything saved after it.

## The fields

| Field | Example | What it is |
| --- | --- | --- |
| `when` | `20.01 12:00` | [The time](#times), or the last moment of a deadline. Each separate day has its own `when` line. |
| `where` | `Room 2` | The place. An entry has one. |
| `for` | `101, 102/1` | The numbers of the classes or teams it is meant for. `102/1` is a part of 102. Without this field it is for everybody. People without a number go in the name, such as `team leaders/meeting`. |
| `kind` | `deadline` | Write `deadline` for a last day, because questions about deadlines show only these. The others are `event`, `rule`, `link` and `info`. When you write none, Jarvis takes `event` for something with a time, `link` for an address alone, and `info` for the rest. |
| `certainty` | `tentative` | The answers say NOT CONFIRMED, until you write `certainty: confirmed`. |
| `until` | `22.01` | The last day on which it is shown. |
| `points` | `10` | How many points a project or an exam is worth. |
| `text` | `Bring the plan.` | Everything else that people have to know. |
| `note` | `Not on 15 January.` | A remark, such as one day that is left out. The answers show it under the time. |
| `url` | `Calendar = https://example.org/x` | A name and an address. Repeat the line for several links. |
| `was` | `Room 2` | The time, with its hours, or the place that you think is saved now. If something else is saved, Jarvis refuses the change. |

The names of the fields are in English. The values can be in Romanian too, such as `when: în fiecare vineri 14:00` or `certainty: neconfirmat`.

A `text` or a `note` can go on over the next lines, up to an empty one. A line in it that starts with a field, such as `when:`, or with a word such as `add` needs a space in front.

`-` takes a field away in `update` and `fix`, such as `until: -`. It works for all but `when`, `kind` and `certainty`, as long as a time, a text or a link is left.

When you update, move or fix an entry, an `until` that has passed is removed, and so is one that comes before the new time.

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

- Two separate days need two `when` lines. For every two weeks or every month, write a line for each date.
- The names of days and months can be in English or in Romanian. A weekday that does not fit the date is refused.
- An hour and a group can have the usual words around them, such as `20.01 from 14:00 to 16:00` or `20.01 la 14 (grupele 101 și 102)`.
- Without a year, it is the date between 90 days ago and 275 days from now.
- Something weekly has no first day. It is shown until the day in `until`, or for good without one. When it starts later, say so in a note.
- When something ends after midnight, write only the start in `when`, and the end in `text`.
