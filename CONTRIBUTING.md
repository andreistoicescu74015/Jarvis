# Contributing

Jarvis has one long-lived branch, `main`. Every change reaches it through a pull request, and the
pull request merges only when CI passes.

## How the code is laid out

| Folder | What it does |
| --- | --- |
| `src/core/` | What every message goes through, in `dispatch.js`: is it for the bot, who sent it, which command or question it is. It also asks the language model about plain words. |
| `src/commands/` | One file for each command. A command never imports another. |
| `src/kb/` | The information: the fixed form (`syntax.js`, `when.js`), changes (`edit.js`), plain words (`draft.js`, which also tells the fixed form from a sentence), and questions (`asked.js` reads one, `answer.js` answers it). The texts are in `draft.js` (the questions about a change in plain words), `present.js` (previews and entries), `problems.js` (what is wrong with a change), `remarks.js` (what Jarvis does not do), `report.js` (what changed lately), `intro.js` and `words.js`. |
| `src/store/` | The database and its daily copies. All SQL is here. |
| `src/whatsapp/` | The connection to WhatsApp, and who is who on it. Nothing else imports Baileys. |
| `src/ai/` | The calls to GitHub Copilot. |
| `deploy/`, `scripts/` | What runs on a server, and `npm run server`. |

`src/whatsapp-main.js` puts it together for WhatsApp, and `src/cli.js`, with `src/cli/`, for the terminal. Docker runs
`src/health-check.js` to see whether the bot is connected. A new command is a file in
`src/commands/`, an import and an entry in `src/commands/index.js`, its name in `test/commands-index.test.js`, which
says who may run it, and a row in `wiki/Commands.md`.

## Branches

Work on a short-lived branch off `main`, named `<type>/<short-slug>`, such as `feat/link-expiry`. `<type>` is one of
the commit types below.

## Pull request titles

Pull requests are squash-merged, so the title of the pull request becomes the one commit on
`main`. The commits on your branch are collapsed into it.

The title follows [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/):
`type(scope): description`. The scope is optional. The description is in the imperative mood,
lowercase, with no trailing period: `feat(kb): add a weekly repeat`. The `pr-title` check
fails a pull request whose title does not follow this form.

Types:

- `feat`: a new capability (a command, a trigger, an adapter)
- `fix`: a bug fix
- `docs`: documentation only
- `style`: formatting, no change in behavior
- `refactor`: a code change that keeps behavior
- `perf`: a performance improvement
- `test`: tests only
- `build`: the Docker image, the package manifest, dependencies
- `ci`: workflows and CI configuration
- `chore`: housekeeping that fits no other type
- `revert`: undoes an earlier commit

Mark a breaking change with `!` after the type or scope, for example
`refactor(store)!: rename the database file`, and describe the break in the pull request.

## Pull requests

Open the pull request against `main` and say what it changes and why. Keep the title under 70 characters. If it
closes an issue, write `Closes #<number>` in the description.

A change in behavior comes with tests for it, in the same pull request. A bug fix comes with a test that
fails without the fix.

## Local checks

Run these before you push:

    npm ci
    npm test
    npm run test:coverage
    npm run test:later
    npm run lint

`npm test` runs the suite with `node:test` against an in-memory database, so it needs no
WhatsApp account and no network. `npm run test:coverage` runs the same suite and fails when it covers less than 95%
of the lines or of the branches (the ways a condition can go). `npm run test:later` runs the suite with the clock
400 days ahead, and fails when a test is right only until a date it names: set the clock in that test with
`t.mock.timers`. `npm run lint` runs Biome.

CI also checks the shell scripts with `shellcheck -e SC1091 deploy/*.sh scripts/*.sh`. On Windows the tests of these
scripts are skipped, so a change in them is tested only in CI.

Two tests guard the texts. `test/pages.test.js` sends Jarvis the messages of the README and the wiki, and fails when an
answer is not the one on the page: copy the new answer there. It also fails when a link to the wiki or to `SECURITY.md`
leads nowhere, when a command or a setting has no row in its table, and when the code no longer has a line of the log or
of `deploy/update.sh` that a page quotes: correct the page. `test/languages.test.js` holds the same conversation in
English and in Romanian, and fails when a text has no translation.

`npm run cli` talks to the bot in the terminal. It does not read `.env`; only Docker Compose does.

## CI

Every pull request into `main` runs the tests on Node 24 and Node 26, the linters, a build of the Docker image,
CodeQL, the `pr-title` check, and a review that fails when the pull request adds a dependency with a known
vulnerability of moderate severity or higher. A red check blocks the merge.

After a merge, the tests, the linters, the build and CodeQL run again on `main`, and the image is published to the
GitHub container registry. Servers that follow `main` install it within minutes and restart the bot, also when
only the documentation changed.

## Updates of dependencies

Dependabot opens pull requests for npm, GitHub Actions and Docker base image updates every week. A person merges
them, because a server installs whatever is merged.

GitHub's advisory database lacks most security advisories of Baileys, so no check here sees them: look at
https://github.com/WhiskeySockets/Baileys/security/advisories before you put off an update of `baileys`.

## Documentation

The [GitHub wiki](https://github.com/andreistoicescu74015/Jarvis/wiki) describes what Jarvis is, how it works
and how to use and run it, as it is now. It has no history and no internal details: the reason behind a piece
of code belongs in a comment next to it.

Do not edit the wiki in the browser. Its pages live in the `wiki/` folder of this repository: change them in
the same pull request as the code they describe, and a workflow publishes them when the pull request merges.
