This page is for the admins of Jarvis. You are one when its owner has added you: `jarvis whoami`, sent in a private chat, then shows `(admin)`. In Romanian, `jarvis ajutor save` explains the same in short.

## Your first save

Write to Jarvis in a private chat. After `jarvis save`, say what is new as you would tell a colleague, in English or in Romanian. It shows what it understood, and saves it only when you agree:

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

From now on everybody who asks gets this answer, in every chat. A change goes the same way, and shows the old value beside the new one:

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

- `jarvis no` drops what you were shown, and helps you to correct it.
- `jarvis undo` takes back the last save, whoever made it.
- Jarvis tells nobody that something has changed. When a group has to know, ask about it there, and everybody sees the new answer.

If Jarvis says that it cannot read plain words, its owner has not [switched them on](Running-Jarvis#plain-words-for-admins). Use the [fixed form](Fixed-form), which always works.

## Before you save

- Everybody who can write to Jarvis can ask about all that is saved, so leave out passwords and private phone numbers.
- What you take out of the answers stays in the history, where the other admins can read it. Change a password that was saved.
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

These go wrong more often:

- a day that has to be worked out, such as "next Friday": write the date
- something new that you do not call new: it can be taken for a change
- a message without a name, such as "it moves to Friday", or with half of one, such as "the exam" when there are two
- only the new start of something that has an end: the old end goes away, so write both hours
- "the course is cancelled", when you mean one week: without a date it is cancelled for good
- one more day for something weekly: a new time takes the place of the old ones, so name all the days
- a long e-mail as it came: two or three sentences are easier to check

## Check what it shows

Compare the name, every day, the hours and the place with your message, and look at what stands after "was", because that is replaced. A language model reads plain words, and it can be wrong without asking.

When something in the change does not fit your message, Jarvis asks about it first, under "Check this first". For example, the name may fit two entries, or the day may not be in your message. If what it shows is right, answer `jarvis yes`. If not, send the whole message again with the answer in it.

You have 15 minutes to answer, in the same chat. After `jarvis yes` nothing depends on the model any more: what is saved is exactly what you saw.

How often it goes wrong: 69 invented messages like those in the table were sent twice each. For 65 of them the change was right both times, for four only once. Of 108 messages written in a hurry, with typing mistakes or with both languages mixed, 88 were right both times, seven only once and 13 not at all.

## Choose a good name

An entry is one thing that people ask about, such as the Atlas meeting or the parking. A question finds it by the words of its name, so use the words that people will ask with. What stands only in the text helps less.

A short name that is also an everyday word in either language, such as LA or IT, is found only when the question has it in capitals.

Save one entry when all of it would move or be cancelled together, and two when one part could go without the other:

| What there is to save | Entries |
| --- | --- |
| a laboratory, on Thursday for group 101 and on Friday for group 102, in the same room | one, with two times |
| an exam, in Room 1 for group 101 and in Room 2 for group 102 | two, because an entry has one place |
| a workshop, and the last day to register for it | two, both with the name of the workshop |
| a weekly meeting that starts later on one day | one, with a note about that day |
| a library with its hours, and a day on which it is closed | two, so that a question about that day finds it |

## Numbered weeks

A school or a team that counts its weeks can ask about "week 7" and save something for it. Tell Jarvis the first Monday, how many weeks there are, and the breaks:

```
jarvis weeks 05.10.2026 14 21.12-03.01
```

A break is written as its first and last day, or as one day, such as `01.12`. A week that is free from Monday to Friday gets no number. What takes place every week is not shown on the days of a break. `jarvis weeks` alone shows the dates of each week, and anyone can ask `jarvis what week is it?`.

A question about the holiday gets the first and the last day of the break, so you do not have to save it.

Before you number the weeks of a new term, take what is left of the old one out of the answers: under one `jarvis save` you can write a line such as `retire #12` for each. An entry saved for a numbered week moves with the numbers, as Jarvis shows before you save, and a weekly one goes on until the day you gave it.
