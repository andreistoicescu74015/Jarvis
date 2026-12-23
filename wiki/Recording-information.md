Admins keep the information up to date from chat, in plain words or in a short and fixed form. Jarvis stores it in its database, repeats it as it was saved and adds nothing to it. [How it works](How-it-works) explains how the answers are found.

Anyone who can write to Jarvis can ask about everything that is saved. `jarvis help` shows the names of the subjects to all of them. Do not save what should not reach all of them, such as a password or a private phone number.

`jarvis undo` and `retire` take something out of the answers, but the admins can still read it in the history. The only command that deletes it is `jarvis reset all`, which deletes everything, so change a password that was saved.

Jarvis tells nobody that something was saved or changed. When a group has to know, ask about it there, such as `jarvis orion meeting`, and everybody sees the new answer.

Jarvis reads only the text of a message: not what is in a photo, a file or a voice message, nor the message you reply to. For a document, save a link to it. To correct a message, send it again instead of editing it.

## What an entry is

Everything is saved as entries. An entry is one thing that people ask about by its name, such as the Atlas meeting, report 1 or the parking. It holds what is true about it now: when, where, for whom, until which day, whether it is certain, and a text for the rest.

An entry has a number, such as `#12`, which never changes. Moving, correcting or cancelling it makes a new version of it, and the earlier ones stay in its history.

A question finds an entry by the words of its name, by a group or by a day. What stands only in its text helps less. So choose the name well: use the words people will ask with.

### One entry or two

Use one entry when all of it would be moved, changed or cancelled together, and two when one part could be without the other.

| What there is to save | Entries |
| --- | --- |
| A laboratory, on Thursday for group 101 and on Friday for group 102, in the same room | One, with two times |
| An exam, in Room 1 for group 101 and in Room 2 for group 102 | Two, because an entry has one place |
| A workshop, and the last day to register for it | Two, an event and a deadline, with the name of the workshop in both, such as `photography/workshop` and `photography/workshop registration` |
| Report 1 and report 2 | Two |
| A weekly meeting that starts later on 14 January | One. What is different that day is a note of the meeting |
| A library with opening hours, and a day on which it is closed | Two, so that a question about that day finds it |

## In plain words

Write what is new or what changed after `jarvis save`, in English or in Romanian. Start with the name, then say what happens, when and where. The rest goes in a sentence after that:

- `jarvis save The Atlas meeting moves to Friday 15 January, 14:00-16:00, in Room 2. Bring the plan.`
- `jarvis save Nou: prezentarea firmei e joi, 21 ianuarie, 10:00-12:00, în Amfiteatrul B. Veniți cu cinci minute mai devreme.`

After a few seconds Jarvis shows what it understood. Read it, then answer `jarvis yes` to save it or `jarvis no` to drop it. If it asks something and what it shows is right, `jarvis yes` saves it; otherwise send the message again with the answer. Under the preview it repeats the change in the [fixed form](#the-fixed-form), so that you can correct one line and send it back.

This works only if the owner has [set it up](Running-Jarvis#plain-language-for-admins), which `jarvis status` shows; the fixed form always works.

### What to write

These ways of saying it are understood best.

| To | In English | In Romanian |
| --- | --- | --- |
| add something that takes place once | New: a customer visit on 27 January, 11:00-13:00, in Room 2. | Nou: prezentarea firmei e joi, 21 ianuarie, 10:00-12:00, în Amfiteatrul B. |
| add something weekly | New: yoga every Thursday, 17:30-18:30, in the small hall. | Nou: repetiția corului, în fiecare miercuri, 18:00-20:00, în Sala 3. |
| add something that lasts several days | New: the exam session, 18 January to 5 February. | Nou: conferința Meridian, 3-5 februarie, 9:00-17:00, la Hotel Central. |
| add a deadline | New: the photo contest, deadline 22 January at 12:00. | Nou: eseul la filosofie, termen 18 ianuarie, ora 23:59. |
| add a rule or a fact | New, about the kitchen: everybody washes their own cup. | Nou, despre imprimantă: hârtia se ia de la recepție. |
| move | The Orion workshop moves to Thursday 21 January, same hours. | Ședința Atlas se mută: de acum e în fiecare joi, 10:00-11:30. |
| change the place | The Orion meeting is now in Room 8. | Examenul la fizică e acum în Sala 315. |
| change one week | Only on 15 January, the Atlas meeting starts at 12:00. | Doar pe 12 ianuarie, cursul de algebră nu se ține. |
| add a detail | Safety training, also: keep your badge with you. | La proiectul de programare, în plus: trimiteți și codul sursă. |
| replace a detail | Programming project: the teams no longer have three people, from now on they have up to four. | Parcare: garajul nu se mai închide la 22:00, ci la 23:00. |
| say whether it is certain | The Orion budget is confirmed. Atlas report 2 is not certain yet. | Bugetul Orion e confirmat. Atelierul Orion nu e sigur încă. |
| cancel | The safety training is cancelled, we try again in February. | Examenul la algebră se anulează. Nota se dă din temele de peste an. |
| take out of the answers | Remove the entry about parking, it is no longer true. | Șterge formularul de decont, nu mai e valabil. |
| give another name | Orion is also called export project. | Algebra se mai numește și matematică. |
| point at an entry by its number | #19 is now in Room 8. | #4 se mută pe 5 februarie, la 17:00. |

For two things, write two whole sentences, each with its own name.

A new detail, group or link is added to what the entry has. "No longer", "from now on" and "only" say that the old one is not true any more. A new time takes the place of all the old ones, unless it is for one group. When yoga gets one more day in the week, name all its days.

### What to avoid

- A message without a name, such as "it moves to Friday", or with half of one, such as "the exam" when there are two.
- A day that has to be worked out, such as "next Friday" or "a week from Thursday". Write the date.
- Something new that is not called new. It can be taken for a change of what is saved.
- Only the new start of something that has an end. The old end is dropped, so write both hours.
- "The course is cancelled" for one week. Without a date it means for good.
- A long e-mail as it came. Two or three sentences are easier to check.

### How sure you can be

A language model reads the message, so the same words do not always give the same result. Of 69 invented messages written as above and sent twice, 65 came out right both times and four only once. Of 108 written freely, in a hurry, with typing mistakes or with both languages mixed, 88 came out right both times, seven only once and 13 not at all. Most of the wrong ones came without a question, so read the preview.

Jarvis itself checks the result, always in the same way, and asks when:

- the message could mean another entry too, or names another one than the one that was found
- the message does not name the entry that was found, and that has a usual name, such as "meeting" or "report"
- a new entry has the name of one that is there, or says something about the same
- the name of a new entry, or the place, is not in the message
- the message has the number of a day or a week and the change is about another one, it names one day of the week and a weekly time is on another, or it names no day at all
- one of several times would go, and the message does not speak of it
- the old text stays, and either the message says that something is no longer true, or both texts have numbers and the new one names no day
- a new text leaves out an e-mail address or a link that the old one has

The questions do not catch everything, and the hours are never compared. In the preview compare the name, the number, every day, the hours and the place with your message, and look at `was`, which shows what would be replaced. After that nothing depends on the model: `jarvis yes` saves exactly what was shown, `jarvis undo` takes it back, and questions are answered without a model.

## The fixed form

In any chat Jarvis is in, send one message with the command and, on the lines under it, the statements:

```
jarvis save
add atlas/meeting
when: every fri 14:00-16:00
where: Room 2
text: Bring the printed reports.
```

Jarvis shows what it understood. Nothing is saved until the same person answers `jarvis yes` in the same chat, within 15 minutes. `jarvis no` drops it. `jarvis da` and `jarvis nu` work too. If one line is wrong, nothing is saved and the answer names the line, counted from the first one under the command.

One message can hold several statements, with an empty line between them.

An entry is stored under a key, such as `atlas/meeting` or `atlas/report-2`: first the subject, then what it is about. A key is created the first time an admin uses it. Upper case and diacritics do not matter, and a space becomes a dash, so `Atlas/Report 2` is the same key as `atlas/report-2`. Answers show the name the way it was written the first time, such as "Atlas: Report 2", so write it with its capitals and diacritics. A subject can have more names: with `alias atlas` and `to: new office`, both work everywhere.

| Statement | What it does |
| --- | --- |
| `add <key>` | Adds an entry. It needs `when`, `text` or `url`. |
| `update <target>` | Changes the fields you write and keeps the others. A new `when` or `url` replaces all the old ones, so repeat those that stay. |
| `move <target>` | Changes `when` or `where`. A new `when` replaces all the old ones, also when `was` names only one. |
| `fix <target>` | Like `update`, for a mistake. The history shows it as a correction. |
| `cancel <target>` | Marks the entry as cancelled; the reason goes in `note`. Answers still show it, marked as cancelled, until it gets a new `when`, which also removes its note. |
| `retire <target>` | Removes the entry from the answers. |
| `alias <key>` | With `to:`, gives a subject more names, separated by commas. |
| `link <key>` | With `to:`, connects a subject to others that are already saved. When nothing is left to show about it, Jarvis shows theirs. |

A target is a key, when the key has one entry, or a number such as `#12`, which `jarvis list` shows. What `alias` and `link` add has no number: only `jarvis undo` takes it back, together with everything saved after it.

| Field | Example |
| --- | --- |
| `kind` | `event`, `deadline`, `rule`, `link` or `info`. Without it, an entry with a time is an event. Write `deadline` for a last day: questions about deadlines show only these. |
| `when` | See [Times](#times). Repeat the line for several times. |
| `where` | `Room 2`, `online` |
| `for` | `101, 102/1`. A group here is a numbered team or class, and has nothing to do with WhatsApp groups; `102/1` is a part of group 102. Without it the entry is for everyone. People who have no number go in the key, such as `team leaders/meeting`. |
| `certainty` | `tentative` marks the answers as not confirmed, and `confirmed` takes the mark off. |
| `until` | `22.01`, the last day the entry is shown. An `update`, `move` or `fix` after that day removes the field, and so does a `when` that can be later. |
| `points` | `10` |
| `text`, `note` | Free text. It can go on over the next lines. An empty line ends it, and so does a line that starts with the name of a statement or a field; put a space in front of such a line to keep it in the text. |
| `url` | `Calendar = https://example.org/x`. Repeat the line for several links. |
| `was` | The time or the place you believe is stored now. If it is something else, the change is refused. |

In `update` and `fix`, `-` removes a field, such as `until: -`. It works for `where`, `for`, `until`, `points`, `text`, `note` and `url`.

### Times

- A day, with or without the weekday and the hours: `19.11`, `19.11.2026`, `20.11 14:00`, `20 november 14-16`, `fri 20.11.2026 14:00`. The names of days and months can be in English or in Romanian. A weekday that does not match the date is an error. Without a year, Jarvis takes the date between 90 days ago and 275 days from now.
- Several days in a row: `3-5 feb`, `28 dec - 3 jan`, `03.02 - 05.02 09:00-17:00`. The hours are those of each day.
- Numbered weeks: `week 7`, `week 13-14`.
- Every week: `every fri 16:00-18:00`. It is shown from the day it is saved until the day in `until`, or for good without one. When it starts later, or one week is different, write it in a note, such as `note: not on 12 January`. The answers show the note until somebody changes it.
- `tbd`, when the date is not known yet.

A time can end with the groups it is for: `(101, 102/1)`.

Every two weeks and every month have no form of their own: give the dates, one `when` for each, because a weekly entry is also shown in the weeks without it. An end after midnight goes in the text.

### Numbered weeks

Jarvis counts the weeks from a Monday you choose and skips those whose days from Monday to Friday are all free. It needs the first Monday, the number of weeks and the breaks, if there are any. A break can be one day, such as `01.12`.

```
jarvis weeks 05.10.2026 14 21.12-03.01
```

Like any change, it is shown first and saved after `jarvis yes`. Entries such as `when: week 7` move with the numbers, and the preview lists them. What happens every week is not shown on the days of a break. The breaks are not an entry: save the holiday as well, so that a question finds it.

Before you number the weeks of a new term, retire what is left of the old one. Its entries with a numbered week would move to the new dates, and a weekly one without `until` goes on. One message can hold a line such as `retire #12` for each.

`jarvis weeks` alone shows the dates of each week. Anyone can ask `jarvis what week is it?`.
