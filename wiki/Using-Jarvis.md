Jarvis is a WhatsApp account that answers questions. It is a bot, and it knows what its admins have saved: dates, places, deadlines, rules and links. To ask it something you need nothing but WhatsApp.

## What you can ask

Start the message with `jarvis`. Then ask as you would ask a person, in English or in Romanian. Copy one of these and put your own names and days in it:

| About | In English | In Romanian |
| --- | --- | --- |
| one thing | `jarvis when is the physics exam?` | `jarvis când e examenul la fizică?` |
| what is saved about one name | `jarvis what do you know about Orion?` | `jarvis ce știi despre Orion?` |
| a day | `jarvis what is on tomorrow?` | `jarvis ce avem mâine?` |
| a week | `jarvis what is on 11-17 January?` | `jarvis ce avem 11-17 ianuarie?` |
| deadlines | `jarvis what deadlines are there?` | `jarvis ce termene sunt?` |
| what has changed | `jarvis what is new?` | `jarvis ce e nou?` |
| a link | `jarvis link to the expense form` | `jarvis linkul pentru formularul de decont` |
| your group on one day | `jarvis what does group 102 have on 15 January?` | `jarvis ce are grupa 102 pe 15 ianuarie?` |
| the timetable of a group | `jarvis what is the timetable for group 102?` | `jarvis care e orarul grupei 102?` |
| a week by its number | `jarvis what is on in week 13?` | `jarvis ce avem în săptămâna 13?` |
| the number of this week | `jarvis what week is it?` | `jarvis ce săptămână e?` |

A group in these questions is a numbered class or team, not a WhatsApp group. When its number is in the question, Jarvis leaves out what is meant for other groups.

- Begin with `jarvis` in a private chat too, or Jarvis does not answer. Only a greeting may stand before it, such as Hi, Good morning, Salut or Bună ziua: `Hi Jarvis, when is the physics exam?` In a group you can also type `@` and choose its account instead of the name.
- Say in every question what it is about. Jarvis does not remember the one before.
- `jarvis help` names what it knows about. `jarvis ajutor` does the same in Romanian.

## Who sees what you ask

In a group, everybody in it. To ask alone, open the private chat of Jarvis from the list of members of the group: only you see that chat, and whoever has the phone of the bot. Jarvis does not store questions, but it keeps the WhatsApp id and the phone number of everybody who has written to it. [How it works](How-it-works#what-is-stored-and-where) says what else it stores.

## Read the answer

Jarvis answers in the language of your question. When that is only a word or a name, such as `jarvis deadlines`, it uses the language you wrote in last. It does not translate what its admins wrote, so an English answer can have Romanian names in it:

```
You:    jarvis when is the physics exam?
Jarvis: Fizică: examen
        When: Monday, 25 January 2027, 09:00
        Where: Sala 310
        For: groups 101, 102
        updated on 22 December

You:    jarvis unde e ședința Atlas?
Jarvis: Atlas: ședință
        Când: în fiecare vineri, 10:00-11:30, următoarea dată pe 8 ianuarie 2027
        Unde: Sala 2
        Se discută stadiul lucrărilor.
        actualizat pe 22 decembrie

You:    jarvis where is the algebra exam?
Jarvis: The place is not saved. What I know about Algebră:

        Algebră: examen - NOT CONFIRMED
        When: week 14 (18-24 January 2027)
        updated on 22 December
```

| It says | In Romanian | It means |
| --- | --- | --- |
| updated on 22 December | actualizat pe 22 decembrie | An admin saved or changed it that day. |
| NOT CONFIRMED | NECONFIRMAT | It can still change, so ask again before the day. Without these words it is settled, unless its date is not set yet. |
| CANCELLED | ANULAT | It does not take place. |
| past | a trecut | It is over. Jarvis shows it when everything that fits your question is over, or when you ask about that time. |
| Nothing is saved about ... | Nu am nimic salvat despre ... | No admin has saved it under that name. What stands after it is the nearest that Jarvis has, such as the exams in other subjects. |

A line such as "The place is not saved" (in Romanian "Locul nu e salvat") is about that one detail. Jarvis cannot always tell that something is missing, so read whether the answer has what you asked for.

For each question Jarvis shows at most five things, or ten when you ask about days, a timetable, or what is new, cancelled or not confirmed. A line after them says when there are more. When it shows several, a long text is cut: ask about that one thing to read all of it.

## What it does not do

- It does not write when something changes. Ask what is new, or ask again before the day.
- It sends no reminders. Set one on your phone.
- It does not see photos, files, voice messages, or the message you reply to.
- It does not see that you have edited a message. Send it again.

## When something is wrong or missing

Tell one of the admins of Jarvis: only they can change what it knows. They are not always the admins of the WhatsApp group, and Jarvis does not say who they are, so ask in the group.

## When it does not answer

1. Check that the message starts with `jarvis`, and that there is no typing mistake in this word.
2. Send it again after a minute. Jarvis answers at most ten messages a minute from one person and thirty in one chat. When it has been off, it does not answer what was sent more than five minutes before it came back.
3. If it is still silent, tell an admin. It may be off.
