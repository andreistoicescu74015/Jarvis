Each record has the context of a decision, the decision and what follows from it. Comments in `src/` cite the records by number.

## ADR-0001: Baileys as the WhatsApp library

Context: Jarvis needs a client for an ordinary WhatsApp account. The alternatives considered, `whatsapp-web.js` and `wppconnect`, control a Chrome browser through Puppeteer. Baileys speaks the protocol of WhatsApp Web over a WebSocket.

Decision: use Baileys.

Consequences:

- The image contains no browser.
- Baileys is not an official client, so WhatsApp can ban the account. Run the bot on a separate one.
- An update can change behavior that Jarvis depends on. `package.json` pins one exact version, and the workflow that merges Dependabot updates leaves Baileys to a person. [Baileys notes](Baileys-notes) lists what to check.

## ADR-0002: node:sqlite as the database

Context: the bot stores its data and its WhatsApp session on one machine, for one process. The alternative, `better-sqlite3`, is a native addon, which needs a binary for each platform.

Decision: use `node:sqlite`, the module built into Node.js, and keep all SQL in `src/store/`.

Consequences:

- The database needs no server and no extra package.
- Commands and the core use a key-value interface with namespaces and never see SQL. Another engine would change only `src/store/`.
- Node.js 24 is the minimum. Its documentation marks the module as a [release candidate](https://nodejs.org/docs/latest-v24.x/api/sqlite.html), and some Node.js 24 releases print a warning when it loads. The npm scripts and the image turn that warning off.
- Calls are synchronous, so a slow query blocks the whole bot. Keep queries short.

## ADR-0003: deterministic core, optional AI

Context: a language model can turn a free sentence into a command, but it can be wrong, slow or unavailable.

Decision: the core works without a model. A model may only propose commands, and the dispatcher puts each proposal through the same checks as typed text.

Consequences:

- Without `GITHUB_MODELS_TOKEN` no AI client exists, and the bot handles only what its own parser understands.
- A proposal never runs a command that is marked `confirm`, such as a deletion. The user has to type it.
- A failed call, a timeout after eight seconds or an unexpected answer gives no commands. It never stops the bot.
- Tests replace the network function and run offline.

The default provider, GitHub Models, was [retired](https://docs.github.com/en/github-models) on 30 July 2026, so with the default settings the AI layer returns nothing today, even with a token.

## ADR-0004: schema migrations from the first version

Context: the schema will change while databases with real data exist.

Decision: every schema change is a numbered step in `src/store/migrations.js`. SQLite's `PRAGMA user_version` records how many steps a database has had.

Consequences:

- `createStore` applies the missing steps each time it opens a database. Nobody runs migrations by hand.
- A step and its version number are written in one transaction. After a failure the database is as it was before the step.
- To change the schema, add a step at the end of the list. Editing an old step has no effect on databases that already have it.
- Steps go forward only. To undo one, restore a backup.

## ADR-0005: one descriptor for each command

Context: the same commands have to serve typed messages, the help texts and a model that calls tools.

Decision: a command is an object with a `name`, a `summary`, optional `usage`, `man`, `params` and `scope`, and a `run` function. `params` lists the arguments in order, with a type and a description.

Consequences:

- `src/core/tools.js` builds tool definitions for a model from the same objects that `help` and `man` print, so there is no second list to maintain.
- A tool call is turned back into a command line and goes through the same parser and checks as typed text.
- `params` serves only that conversion. Arguments that a user types are not checked against it; each command reads its own.
- Commands do not import each other, which `test/boundary.test.js` enforces. Shared code belongs in `src/core/`.
