import fs from 'node:fs';
import path from 'node:path';

export const P = path.posix;
export const log = (...a) => console.log('[nightshift]', ...a);
export const safeJson = (s) => { try { return JSON.parse(s); } catch { return null; } };
export const writeJson = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 2)); fs.renameSync(f + '.tmp', f); };

/** Run settings shared by every phase. Plain data, so an agent runtime can build one and pass it around. */
export function createContext(argv) {
  const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? undefined : argv[i + 1]; };
  return {
    repo: path.resolve(argv[0] && !argv[0].startsWith('--') ? argv[0] : '.'),
    out: path.resolve(opt('--out') ?? 'nightshift-out'),
    hints: (opt('--hint') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    killAfter: Number(opt('--kill-after') ?? 0),
    resume: argv.includes('--resume'),
    trust: argv.includes('--trust-repo-commands'), // run the repo's own test/build commands (sandbox only!)
    netCommands: [],
  };
}
