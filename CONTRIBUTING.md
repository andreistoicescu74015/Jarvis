# Contributing

Jarvis has one long-lived branch, `main`. Every change reaches it through a pull request, and the
pull request merges only when CI passes.

## How the code is laid out

| Folder | What it does |
| --- | --- |
| `src/core/` | What every message goes through: is it for the bot, who sent it, which command or question it is. |
| `src/commands/` | One file for each command. A command never imports another. |
| `src/kb/` | The information: the fixed form (`syntax.js`, `when.js`), changes (`edit.js`), plain words (`draft.js`), and questions (`asked.js` reads one, `answer.js` answers it). |
| `src/store/` | The database. All SQL is here. |
| `src/whatsapp/` | The connection to WhatsApp, and who is who on it. Nothing else knows about WhatsApp. |
| `src/ai/` | The one call to GitHub Copilot. |
| `deploy/`, `scripts/` | What runs on a server, and `npm run server`. |

`src/whatsapp-main.js` puts it together for WhatsApp, and `src/cli.js` for the terminal. A new command is a file in
`src/commands/`, a line in `src/commands/index.js`, and a row in `wiki/Using-Jarvis.md`.

## Branches

Work on a short-lived branch off `main`. Name it `<type>/<short-slug>`, where `<type>` is one of
the commit types below: `feat/link-expiry`, `fix/reconnect-loop`, `test/week-edge-cases`.

    git switch main
    git pull
    git switch -c feat/link-expiry

Delete the branch once it is merged.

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

Open the pull request against `main` and fill in the template. Keep the title under 70
characters. If it closes an issue, write `Closes #<number>` in the description.

A change in behavior comes with tests for it, in the same pull request. A bug fix comes with a test that
fails without the fix.

Without write access, fork the repository and open the pull request from your fork. The maintainer merges it, with
Squash and merge, when every check is green. The author cannot approve their own pull request on GitHub, so
passing checks are enough.

## Local checks

Run these before you push:

    npm ci
    npm test
    npm run test:coverage
    npm run lint

`npm test` runs the suite with `node:test` against an in-memory database, so it needs no
WhatsApp account and no network. `npm run test:coverage` runs the same suite and fails when line
coverage is below 85%. `npm run lint` runs Biome.

## CI

Every pull request into `main` runs:

- the test suite on Node 24 and Node 26
- `npm run lint`
- a Docker image build
- a dependency review, which fails when the pull request adds a dependency with a known
  vulnerability
- the `pr-title` check

A red check blocks the merge. Fix the cause instead of bypassing the check.

After a merge, the same checks run on `main`, and then the image is published to the GitHub container
registry. Servers that follow `main` install it within minutes.

## Releases

Versions follow [Semantic Versioning](https://semver.org/). A release is a tag such as `v1.0.0` on a commit of
`main`, with the same version in `package.json`, and notes that tell the people who use or run Jarvis what
changed and whether they have to do something.

## Updates of dependencies

Dependabot opens pull requests for npm, GitHub Actions and Docker base image updates every week.
Patch updates of development tools merge on their own once the required checks pass. Everything that runs on a
server, and the actions that build it, waits for a person.

## Documentation

The [GitHub wiki](https://github.com/andreistoicescu74015/Jarvis/wiki) describes what Jarvis is, how it works
and how to use and run it, as it is now. It has no history and no internal details: the reason behind a piece
of code belongs in a comment next to it.

Do not edit the wiki in the browser. Its pages live in the `wiki/` folder of this repository: change them in
the same pull request as the code they describe, and a workflow publishes them when the pull request merges.

## Things not to do

- Do not commit to `main` directly.
- Do not force-push `main`. On your own branch, `git push --force-with-lease` after a rebase is
  fine; plain `--force` is not.
- Do not commit secrets or session data. `.env` and `data/` are gitignored. `.env.example` is
  committed and holds no real values.
- Do not paste phone numbers, tokens or message contents into issues, pull requests or shared
  logs.
