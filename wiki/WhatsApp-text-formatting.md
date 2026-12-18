WhatsApp messages are plain text. Formatting is made of marker characters in the text, which the WhatsApp app turns into styles when it shows the message. The help article [How to format your messages](https://faq.whatsapp.com/539178204879377) lists them.

Commands do not write these markers. They call the helpers in `src/core/format.js`:

| Style | WhatsApp syntax | Helper |
| --- | --- | --- |
| Bold | `*text*` | `b(text)` |
| Italic | `_text_` | `i(text)` |
| Strikethrough | `~text~` | `strike(text)` |
| Monospace | three backticks on both sides | `mono(text)` |
| Inline code | one backtick on both sides | `code(text)` |
| Bulleted list | `- text` at the start of a line | `bullet(lines)` |
| Numbered list | `1. text` at the start of a line | `number(lines)` |
| Quote | `> text` at the start of a line | `quote(text)` |

WhatsApp also accepts `* text` for a bulleted list. Replies show commands and ids as inline code.

## From helper to marker

The first five helpers wrap the text in control characters, one kind for each style, which do not occur in normal text. The list and quote helpers write their line starts directly.

`src/whatsapp/render.js` calls `toWhatsApp` on every outgoing message, which replaces each control character with the marker from the table. The command-line version of the bot, `npm run cli`, calls `toPlain` instead, which removes them. A command therefore returns one string that suits both.

Replies contain text and, optionally, mentions. The bot does not send buttons, lists to choose from or media.

## Text that comes from users

The help article gives no way to escape a marker, so a `*` in a group name could turn part of a reply bold. Pass every piece of user text through `esc` before it goes into a reply:

```js
import { b, esc } from '../core/format.js';

const line = `${b(esc(group.name))} is active`;
```

`esc` removes the control characters and puts a zero-width space after each `*`, `_`, `~` and backtick. Two limits follow from that:

- It does not touch the markers that work at the start of a line. A user's line that starts with `> `, `- ` or `1. ` is still shown as a quote or a list.
- It changes links. The address `https://example.org/my_file` gets an invisible character after the `_`, and a copy of it is no longer the same address.

## Long lists

`page(items)` returns the first 20 items and how many were left out, so that a list of hundreds of entries still makes a reply that can be read on a phone. With `tail: true` it returns the last 20.
