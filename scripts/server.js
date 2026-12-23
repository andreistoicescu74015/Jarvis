#!/usr/bin/env node
/**
 * Looks after the server Jarvis runs on, from your own computer and over ssh. The server is named in
 * `.env.server`, which git ignores:
 *
 *   JARVIS_SERVER=user@host
 *
 * Usage: npm run server <action>. The ones marked with * ask for the sudo password of the server, so run
 * them in a terminal.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const INSTALLER = 'https://raw.githubusercontent.com/andreistoicescu74015/Jarvis/main/deploy/install.sh';
const UPDATE = 'jarvis-update.service';

const USAGE = `npm run server <action>

  connect            open a shell on the server
  install *          install Jarvis, or update its files and keep the settings and the data
  log *              follow the log, which also shows the QR code for the first pairing
  status             is it connected, what it runs, and what the last updates did
  update *           look for a new image now instead of within five minutes
  stop *             stop the bot, until it is started again or Docker restarts
  start *            start the bot
  set <name> *       change one setting of the bot, such as COPILOT_GITHUB_TOKEN, and restart it
  backup *           copy the data of the server to backups/ on this computer
  restore <file> *   replace the data of the server with a backup`;

/** A script for `sudo bash` on the server. Whatever stops or starts the bot goes through update.sh, which holds a lock. */
const asRoot = (script) => `sudo bash -c '
set -euo pipefail
cd /opt/jarvis
${script}'`;

/**
 * The bot recognizes nobody by a number without its country code. When WhatsApp hides the number of the owner, it
 * needs the id that `jarvis whoami` shows, with its ending.
 */
const OWNER_CHECK = `if [[ -n $value ]]; then
  value=\${value//[[:space:]]/}
  if [[ $value =~ [0-9]+@lid ]]; then value=\${BASH_REMATCH[0]}; else value=\${value//[^0-9]/}; value=\${value#00}; fi
  [[ $value =~ ^[1-9][0-9]{7,14}$|^[1-9][0-9]{7,19}@lid$ ]] || { echo "Write the number with its country code, such as 40712345678, or the whole id that ends in @lid. Nothing was changed."; exit 1; }
fi
`;

/**
 * Run a program in this terminal. With `capture` its output is returned instead of shown; without `check`
 * its exit code does not matter, because a person ends it.
 */
function runHere(program, args, { capture = false, check = true } = {}) {
  const { status, stdout, error } = spawnSync(program, args, { stdio: ['inherit', capture ? 'pipe' : 'inherit', 'inherit'], encoding: 'utf8' });
  if (error) throw error;
  if (check && status !== 0) throw new Error(`${program} ended with code ${status}`);
  return stdout?.trim();
}

/**
 * @param {string[]} argv  The action and its argument.
 * @param {{ host?: string, run?: typeof runHere, say?: (text: string) => void, backups?: string }} opts
 */
export function server([action, argument], { host, run = runHere, say = console.log, backups = join(ROOT, 'backups') }) {
  const here = (command, opts) => run('ssh', [host, command], opts);
  const inTerminal = (command, opts) => run('ssh', ['-t', host, command], opts);

  /** Give `use` a folder on the server that only its user can read, and delete it afterwards. */
  function withFolder(use) {
    const dir = here('mktemp -d', { capture: true });
    try {
      use(dir);
    } finally {
      here(`rm -rf ${dir}`);
    }
  }

  const zone = `TZ=${Intl.DateTimeFormat().resolvedOptions().timeZone}`; // the times of this computer, not of the server

  const actions = {
    connect: () => run('ssh', [host], { check: false }),
    install: () => inTerminal(`f=$(mktemp) && curl -fsSL ${INSTALLER} -o "$f" && sudo bash "$f"; code=$?; rm -f "$f"; exit $code`),
    log: () => inTerminal('cd /opt/jarvis && sudo docker compose logs -f --no-log-prefix --tail 80', { check: false }),
    // Without sudo: the update service writes the state of the bot to the journal each time it runs.
    status: () => here(`export ${zone}; systemctl list-timers jarvis-update.timer --no-pager | head -2; journalctl -u ${UPDATE} -t update.sh -n 10 --no-pager -o short-iso`),
    update: () => inTerminal(`sudo systemctl start ${UPDATE}; sudo journalctl -u ${UPDATE} -t update.sh -n 5 --no-pager -o cat`),
    stop: () => inTerminal('sudo /opt/jarvis/update.sh stop'),
    start: () => inTerminal('sudo /opt/jarvis/update.sh start'),
    // The value is typed on the server and not shown: it can be a token, and a command line can be read by others.
    set: () =>
      inTerminal(asRoot(`read -rsp "Value of ${argument} (not shown; empty removes it): " value
echo
${argument === 'JARVIS_OWNER' ? OWNER_CHECK : ''}if [[ $value =~ [^A-Za-z0-9_./:@+=?%~,-] ]]; then
  q=$(printf "\\047") # in quotes Compose takes the value as it is
  case $value in *$q*) echo "A value cannot have a single quote in it."; exit 1 ;; esac
  value=$q$value$q
fi
umask 077
grep -v "^${argument}=" .env >.env.new || [ $? = 1 ] # 1: no other line. Anything else, such as a full disk, ends here.
if [ -n "$value" ]; then printf "%s\\n" "${argument}=$value" >>.env.new; fi
mv .env.new .env
echo "Stored. Starting the bot with it."
./update.sh start`)),
    backup: () =>
      withFolder((dir) => {
        inTerminal(asRoot(`./update.sh backup ${dir}
chown "$SUDO_UID" ${dir}/*`));
        mkdirSync(backups, { recursive: true });
        run('scp', ['-q', `${host}:${dir}/*`, backups]);
        say(`The backup is in ${backups}. It holds the WhatsApp session, so keep it private.`);
      }),
    restore: () =>
      withFolder((dir) => {
        run('scp', ['-q', argument, `${host}:${dir}/restore.tar.gz`]);
        inTerminal(`sudo /opt/jarvis/update.sh restore ${dir}/restore.tar.gz`);
      }),
  };

  if (!Object.hasOwn(actions, action ?? '')) throw new Error(USAGE);
  if (!host) throw new Error('Name the server in .env.server, in the folder of the repository: JARVIS_SERVER=user@host');
  if (action === 'restore' && !existsSync(argument ?? '')) throw new Error(`There is no file ${argument ?? ''}. Usage: npm run server restore <file>`);
  if (action === 'set' && !/^[A-Z][A-Z0-9_]*$/.test(argument ?? '')) throw new Error('Usage: npm run server set <name>, such as COPILOT_GITHUB_TOKEN');
  actions[action]();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const settings = join(ROOT, '.env.server');
  if (existsSync(settings)) process.loadEnvFile(settings);
  try {
    server(process.argv.slice(2), { host: process.env.JARVIS_SERVER });
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
