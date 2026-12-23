Jarvis is a bot: a WhatsApp account that answers questions. It knows what its admins have saved, such as dates, places, deadlines, rules and links. To ask it something you need nothing but WhatsApp.

## Ask a question

Start the message with `jarvis`. Then ask as you would ask a person, in English or in Romanian. The answer comes in the same language:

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

You:    jarvis what happens on 13 January?
Jarvis: For Wednesday, 13 January 2027:

        Orion: meeting
        When: Wednesday, 13 January 2027, 14:00-15:00
        Where: Room 5
        updated on 22 December

        Engleză: curs
        When: every Wednesday, 16:00-18:00
        Where: online
        updated on 22 December
```

- The name comes first in a private chat too. Without it Jarvis stays silent. A greeting may stand before it, as in `Hi Jarvis, when is the physics exam?`, and you can mention its account instead.
- Say in every question what it is about, because Jarvis does not remember the one before.
- `jarvis help` names what it knows about. `jarvis ajutor` does the same in Romanian.

## What you can ask

| About | In English | In Romanian |
| --- | --- | --- |
| one thing | `jarvis what do you know about Orion?` | `jarvis ce știi despre Orion?` |
| a day | `jarvis what is on tomorrow?` | `jarvis ce avem mâine?` |
| a week | `jarvis what is on in week 13?` | `jarvis ce avem săptămâna viitoare?` |
| last days | `jarvis what deadlines are there?` | `jarvis ce termene sunt?` |
| the newest changes | `jarvis what is new?` | `jarvis ce e nou?` |
| a link | `jarvis link to the expense form` | `jarvis linkul pentru formularul de decont` |
| your own group | `jarvis what does group 102 have on Friday?` | `jarvis ce are grupa 102 vineri?` |
| what it has every week | `jarvis what is the timetable for group 102?` | `jarvis care e orarul grupei 102?` |
| the number of the week | `jarvis what week is it?` | `jarvis ce săptămână e?` |

A group here is a numbered class or team, not a WhatsApp group. When its number is in the question, Jarvis leaves out what is meant for other groups.

## Read the answer

| It says | It means |
| --- | --- |
| updated on 22 December | An admin saved or changed it that day. |
| not confirmed | It is not certain yet. Ask again before the day. |
| CANCELLED | It does not take place. |
| past | It is over, and nothing newer is saved about it. |
| Nothing is saved about ... | No admin has saved it. If something follows, it is what Jarvis knows about the same thing. |

Jarvis shows at most five things, or ten when you ask about days. The last line says when there are more. When it shows several, a long text is cut: ask about that one thing to read all of it.

## What it does not do

- It does not write when something changes. Ask what is new, or ask again before the day.
- It sends no reminders. Set one on your phone.
- It does not see photos, files, voice messages, or the message you reply to.
- It does not notice when you edit a message. Send it again.

## When something is wrong or missing

Tell one of the admins of Jarvis: only they can change what it knows. The owner of Jarvis chooses them, and they are not always the admins of the WhatsApp group, so ask in the group who they are.

## When it does not answer

1. Check that the message starts with `jarvis`.
2. Send it again after a minute. Jarvis answers at most ten messages a minute from one person and thirty in one chat, and none that it received more than five minutes late.
3. If it is still silent, tell an admin. It may be off.

## Who sees what you ask

In a group, everybody in it. In a private chat, you and whoever has the phone of the bot. Jarvis does not store questions, but it keeps the WhatsApp id and the phone number of everybody who has written to it. [How it works](How-it-works#what-is-stored-and-where) says what else it stores.
