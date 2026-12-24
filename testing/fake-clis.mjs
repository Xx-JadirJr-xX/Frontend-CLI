import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

const isWindows = process.platform === 'win32';

const ENTRY = {
  claude: ['@anthropic-ai', 'claude-code', 'cli.js'],
  codex: ['@openai', 'codex', 'bin', 'codex.js'],
};

/** Builds a user profile holding only the given CLIs, laid out as npm installs them. The first-start guide counts as seen. */
export function fakeProfile(scripts, settings = { welcomed: true }) {
  const home = mkdtempSync(join(tmpdir(), 'ia-desktop-e2e-'));
  const npm = join(home, 'npm');
  for (const [id, code] of Object.entries(scripts)) {
    const entry = join(npm, 'node_modules', ...ENTRY[id]);
    mkdirSync(dirname(entry), { recursive: true });
    writeFileSync(entry, code);
    if (isWindows) writeFileSync(join(npm, `${id}.cmd`), '');
    else {
      writeFileSync(join(npm, id), `#!/bin/sh\nexec node '${entry}' "$@"\n`);
      chmodSync(join(npm, id), 0o755);
    }
  }
  mkdirSync(join(home, 'data'));
  writeFileSync(join(home, 'data', 'settings.json'), // Tests never take a key from the rest of the computer.
  JSON.stringify({ globalShortcut: null, ...settings }));
  const system = isWindows ? [join(process.env.SystemRoot ?? 'C:\\Windows', 'System32')] : ['/usr/bin', '/bin'];
  return {
    /** What is common to every tool. */
    root: join(home, 'data'),
    /** Only of one tool. */
    dataOf: (id) => join(home, 'data', 'data', id),
    env: { PATH: [npm, dirname(process.execPath), ...system].join(delimiter), USERPROFILE: home, APPDATA: home, HOME: home },
  };
}

/** A CLI that only answers --version and its login status. */
export const statusCli = ({ version, stdout = '', stderr = '', code = 0 }) => `
  if (process.argv.includes('--version')) console.log(${JSON.stringify(version)});
  else {
    process.stdout.write(${JSON.stringify(stdout)});
    process.stderr.write(${JSON.stringify(stderr)});
    process.exitCode = ${code};
  }`;

/** Puts the user's Git in a profile. Inside Git Bash an internal copy comes first, which lacks its helpers. */
export function addGit(profile) {
  // On Linux it is where everything else is.
  if (!isWindows) return;
  const found = execFileSync('where', ['git']).toString().split(/\r?\n/).filter(Boolean);
  profile.env.PATH += delimiter + dirname(found.find((path) => /\\cmd\\git\.exe$/i.test(path)) ?? found[0]);
}
