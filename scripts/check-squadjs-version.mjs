// Compares a SquadJS install, and upstream master, with the SquadJS version this skill was verified against.
// Usage: node scripts/check-squadjs-version.mjs [path/to/squadjs-root]
// Exit code: 0 install matches (or no path given), 1 install is older, 2 path is not a SquadJS root.
// package.json's version is useless here: it has said 4.1.0 since 2024.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

const BASELINE = { commit: 'ff425fdbcfb30ecaff17fd716d91c887920600e0', date: '2026-12-03' };
const REPO = 'https://github.com/Team-Silver-Sphere/SquadJS';

// Newest first; an install that lacks one predates that change.
const FINGERPRINTS = [
  {
    since: '2026-12-03',
    what: 'package.json "engines": Node >= 20',
    has: (dir) => Boolean(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).engines?.node)
  },
  {
    since: '2026-10-03',
    what: 'core plugins unmount with removeListener',
    has: (dir) => {
      const plugins = join(dir, 'squad-server/plugins');
      return !readdirSync(plugins).some(
        (f) => f.endsWith('.js') && readFileSync(join(plugins, f), 'utf8').includes('removeEventListener(')
      );
    }
  },
  {
    since: '2026-10-01',
    what: 'Squad 10.6 support: CAPTURE_ZONE_* events, server.tickets',
    has: (dir) => existsSync(join(dir, 'squad-server/log-parser/capture-zone-captured.js'))
  }
];

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim();

console.log(`Skill baseline: SquadJS master ${BASELINE.commit.slice(0, 7)} (${BASELINE.date})`);

try {
  const head = git('ls-remote', `${REPO}.git`, 'refs/heads/master').split(/\s/)[0];
  console.log(
    head === BASELINE.commit
      ? 'Upstream master: same as the baseline - the skill is current.'
      : `Upstream master: ${head.slice(0, 7)} - NEWER than the baseline, the skill may be out of date. ` +
          `Read ${REPO}/compare/${BASELINE.commit.slice(0, 7)}...master for plugin-relevant changes.`
  );
} catch {
  console.log('Upstream master: could not check (no git or no network).');
}

const dir = process.argv[2];
if (!dir) {
  console.log('Install: not checked - pass the SquadJS root (the folder that holds squad-server/).');
  process.exit(0);
}
if (!existsSync(join(dir, 'squad-server/plugins'))) {
  console.log(`Install: ${dir} is not a SquadJS root (no squad-server/plugins/).`);
  process.exit(2);
}

let ok;
let detail;
try {
  // Only a checkout whose own root is `dir` counts; a SquadJS copy inside another repo does not.
  if (git('-C', dir, 'rev-parse', '--show-toplevel') === realpathSync(dir)) {
    const head = git('-C', dir, 'log', '-1', '--format=%h %cs');
    try {
      git('-C', dir, 'merge-base', '--is-ancestor', BASELINE.commit, 'HEAD');
      [ok, detail] = [true, `git ${head} contains the baseline`];
    } catch (err) {
      // 1 = not an ancestor; 128 = baseline commit unknown here (shallow clone) - use the fingerprints.
      if (err.status === 1) [ok, detail] = [false, `git ${head} does not contain the baseline`];
    }
  }
} catch {
  // no git, or not a checkout
}

if (ok === undefined) {
  const missing = FINGERPRINTS.filter((f) => {
    try {
      return !f.has(dir);
    } catch {
      return true;
    }
  });
  ok = missing.length === 0;
  detail = ok
    ? 'has every fingerprint of the baseline'
    : `lacks ${missing.map((f) => `"${f.what}" (since ${f.since})`).join(', ')}`;
}

console.log(ok ? `Install: OK - ${detail}.` : `Install: OLDER than the skill baseline - ${detail}.`);
process.exit(ok ? 0 : 1);
