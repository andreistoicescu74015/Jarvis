This page is for the admins of Jarvis. You are one when its owner has added you, and the owner is one too: `jarvis whoami`, sent in a private chat, then shows `(admin)` or `(owner)`, in Romanian `(proprietar)`. `jarvis help save` explains the same in short, and `jarvis ajutor save` does so in Romanian.

## Your first save

Write to Jarvis in a private chat. After `jarvis save`, in the same message, say what is new as you would tell a colleague, in English or in Romanian. After a few seconds Jarvis shows what it understood, and it saves that only when you agree:

```
You:    jarvis save New: a customer visit on 27 January, 11:00-13:00, in Room 2.
Jarvis: New: Customer visit
        When: Wednesday, 27 January 2027, 11:00-13:00
        Where: Room 2
        Customer visit is a new name: nothing else is saved under it.

        Nothing is saved yet. Send jarvis yes to save it (within 15 minutes), or jarvis no
        and what is wrong.

You:    jarvis yes
Jarvis: Saved. I added Customer visit: Wednesday, 27 January 2027, 11:00-13:00, Room 2.
        I write to nobody about it. If a group has to know, ask me there: jarvis customer
        visit.
        jarvis undo takes back the last save, whoever made it.

You:    jarvis when is the customer visit?
Jarvis: Customer visit
        When: Wednesday, 27 January 2027, 11:00-13:00
        Where: Room 2
        updated on 22 December
```

If Jarvis answers that it cannot read plain words yet, its owner has not [switched them on](Running-Jarvis#plain-words-for-admins). Then write the change in the [fixed form](Fixed-form), which always works.

From now on everybody who asks gets this answer, in every chat. To change it, say what is different. Jarvis shows the old value beside the new one:

```
You:    jarvis save The Orion workshop moves to Thursday 21 January, same hours.
Jarvis: Move: Orion: workshop (#19)
        When: Thursday, 21 January 2027, 10:00-16:00 (was: Tuesday, 19 January 2027,
        10:00-16:00)

        Nothing is saved yet. Send jarvis yes to save it (within 15 minutes), or jarvis no
        and what is wrong.

You:    jarvis yes
Jarvis: Saved. I moved Orion: workshop: Thursday, 21 January 2027, 10:00-16:00, Room 5.
        I write to nobody about it. If a group has to know, ask me there: jarvis orion
        workshop.
        jarvis undo takes back the last save, whoever made it.
```

- When something is wrong, say what after `jarvis no`, as in `jarvis no, at 10:00`. Jarvis shows the change again, corrected. `jarvis no` alone drops the change and shows its lines, so that you can correct them yourself.
- `jarvis undo` takes back the last save, whoever made it.
- Jarvis tells nobody that something has changed. When a group has to know, ask about it there, and everybody sees the new answer.

## Before you save

- Everybody who can write to Jarvis can ask about all that is saved, so leave out passwords and private phone numbers.
- What you write in plain words goes to GitHub Copilot, a language model on the internet, which turns it into the fixed form. It also gets [the names and times of what is saved](https://github.com/andreistoicescu74015/Jarvis/blob/main/SECURITY.md#what-leaves-the-server). What you write in the [fixed form](Fixed-form) is not sent to it, unless there is a mistake in it: then Jarvis can take it for plain words.
- What you take out of the answers stays in the history, which every admin can read with `jarvis list #12`. Only the owner can delete it, and only together with [everything else](Commands#for-the-owner). So if you saved a password by mistake, change it where it is used.
- Jarvis does not translate what you write: only its own words, the dates and the groups are in the language of whoever asks. If some people read only one of the two languages, write the text in both, such as "Vineri este închis. Closed on Friday."
- Jarvis reads only text. For a document, save a link to it. When a message was wrong, send it again: Jarvis does not see that you edited it.

## How to say it

Start with the name, then say what happens, when and where. For two things, write two whole sentences, each with its own name. These are understood well:

| To | In English | In Romanian |
| --- | --- | --- |
| add something | `jarvis save New: a customer visit on 27 January, 11:00-13:00, in Room 2.` | `jarvis save Nou: prezentarea firmei e joi, 21 ianuarie, 10:00-12:00, în Amfiteatrul B.` |
| add something for every week | `jarvis save New: yoga every Thursday, 17:30-18:30, in the small hall.` | `jarvis save Nou: repetiția corului, în fiecare miercuri, 18:00-20:00, în Sala 3.` |
| add several days | `jarvis save New: the exam session, 18 January to 5 February.` | `jarvis save Nou: conferința Meridian, 3-5 februarie, 9:00-17:00, la Hotel Central.` |
| add a deadline | `jarvis save New: the photo contest, deadline 22 January at 12:00.` | `jarvis save Nou: eseul la filosofie, termen 18 ianuarie, ora 23:59.` |
| add a rule | `jarvis save New, about the kitchen: everybody washes their own cup.` | `jarvis save Nou, despre imprimantă: hârtia se ia de la recepție.` |
| move | `jarvis save The Orion workshop moves to Thursday 21 January, same hours.` | `jarvis save Ședința Atlas se mută: de acum e în fiecare joi, 10:00-11:30.` |
| change the place | `jarvis save The Orion meeting is now in Room 8.` | `jarvis save Examenul la fizică e acum în Sala 315.` |
| change one day of a weekly thing | `jarvis save Only on 15 January, the Atlas meeting starts at 12:00.` | `jarvis save Doar pe 12 ianuarie, cursul de algebră nu se ține.` |
| add a detail | `jarvis save Safety training, also: keep your badge with you.` | `jarvis save La proiectul de programare, în plus: trimiteți și codul sursă.` |
| replace a detail | `jarvis save Programming project: the teams no longer have three people, from now on they have up to four.` | `jarvis save Parcare: garajul nu se mai închide la 22:00, ci la 23:00.` |
| say whether it is certain | `jarvis save The Orion budget is confirmed. Atlas report 2 is not certain yet.` | `jarvis save Bugetul Orion e confirmat. Atelierul Orion nu e sigur încă.` |
| cancel for good | `jarvis save The safety training is cancelled, we try again in February.` | `jarvis save Examenul la algebră se anulează. Nota se dă din temele de peste an.` |
| take out of the answers | `jarvis save Remove the entry about parking, it is no longer true.` | `jarvis save Șterge formularul de decont, nu mai e valabil.` |
| give another name | `jarvis save Orion is also called export project.` | `jarvis save Algebra se mai numește și matematică.` |
| name it by its number in `jarvis list` | `jarvis save #19 is now in Room 8.` | `jarvis save #4 se mută pe 5 februarie, la 17:00.` |

A new detail, group or link is added to what is saved. To replace the old one, say so with "no longer", "from now on" or "only".

These go wrong more often:

- a day without its date, such as "next Friday": write the date
- something new that you do not call new: it can be taken for a change
- a message without a name, such as "it moves to Friday", or with a name that fits two entries, such as "the exam"
- only the new start of something that has an end: the old end goes away, so write both hours
- "the course is cancelled", when you mean one week: without a date it is cancelled for good
- one more day for something weekly: a new time takes the place of the old ones, so name all the days
- something weekly without its last day: it is shown for good, so write that day too, as in `jarvis save Add yoga: Mondays 6 to 7 pm in Sala 2, until March 29th.`
- a long e-mail as it came: two or three sentences are easier to check

## Check what it shows

Compare the name, every day, the hours and the place with your message, and look at what stands after "was" (in Romanian "înainte"), because that is replaced. A language model can be wrong without asking. What is saved after `jarvis yes` is exactly what you saw.

When your message can mean two things, or does not say when something takes place, Jarvis usually asks:

- Under "I need to know this first" (in Romanian "Am nevoie să știu întâi") there is no change yet. Answer the question, with `jarvis` in front.
- Under "Check this first" (in Romanian "Verifică întâi") it also shows the change. If that is right, send `jarvis yes`. If not, say what is wrong after `jarvis no`.

You have 15 minutes to answer, in the same chat. When Jarvis restarts in between, for example for an update, send the change again.

How often it goes wrong, with invented messages sent twice each: at least once for 4 of 69 messages like those in the table, and for 20 of 108 written in a hurry, with typing mistakes or with both languages mixed.

## Choose a good name

An entry is one thing that people ask about, such as the Atlas meeting or the parking. A question finds it by the words of its name, so use the words that people will ask with. What stands only in the text helps less.

A short name that is also an everyday word in either language, such as LA or IT, is found only when the question has it in capitals.

Save one entry when all of it moves or is cancelled together, and two when one part can change alone:

| What there is to save | Entries |
| --- | --- |
| a laboratory, on Thursday for group 101 and on Friday for group 102, in the same room | one, with two times |
| an exam, in Room 1 for group 101 and in Room 2 for group 102 | two, because an entry has one place |
| a workshop, and the last day to register for it | two, both with the name of the workshop |
| a weekly meeting that starts later on one day | one, with a note about that day |
| a library with its hours, and a day on which it is closed | two, so that a question about that day finds it |

## Numbered weeks

A school or a team that counts its weeks can ask about "week 7" and save something for it. Tell Jarvis the first Monday, how many weeks get a number, and the breaks:

```
jarvis weeks 05.10.2026 14 21.12-03.01
```

A break is written as its first and last day, or as one day, such as `01.12`. A week that is free from Monday to Friday gets no number. What takes place every week is not shown on the days of a break, and a question about the holiday gets its first and last day, so you do not have to save it.

`jarvis weeks` alone shows the dates of each week, and `jarvis weeks 13` those of one. Anyone can ask `jarvis what week is it?`

Before you number the weeks of a new semester, take what is left of the old one out of the answers. One message can do it: `jarvis save`, and under it a line for each entry, such as `retire #12`. What you leave there goes on: an entry for a numbered week moves with the numbers, as Jarvis shows before you save, and a weekly one is shown until its last day, or for good when it has none.
