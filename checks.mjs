// Safety net: re-run after every change. Only problems that are NEW since the baseline count against a change.
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { P } from './common.mjs';
import { analyze, matches } from './scout.mjs';

export function check(ctx, dir) {
  const m = analyze(dir, ctx), fails = [...m.problems];
  for (const f of m.js) { // ESM-style files are checked as modules via stdin: plain `node --check` can wave through broken ESM in packages with no "type" field
    const esm = !f.endsWith('.cjs') && /^\s*(import|export)\s/m.test(m.text[f]);
    try { esm ? execFileSync('node', ['--input-type=module', '--check'], { input: m.text[f], stdio: ['pipe', 'pipe', 'pipe'] }) : execFileSync('node', ['--check', path.join(dir, f)], { stdio: 'pipe' }); }
    catch { fails.push(`${f}: syntax error`); }
  }
  for (const b of m.bare) { const p = m.pkgOf(b.file); if (p && !{ ...p.json?.dependencies, ...p.json?.devDependencies }[b.dep]) fails.push(`${b.file}: imports '${b.dep}' which is not in package.json`); }
  for (const p of m.pkgs) if (m.set.has(P.join(p.dir, 'package-lock.json'))) {
    try { execFileSync('npm', ['ci', '--dry-run', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: path.join(dir, p.dir), stdio: 'pipe', timeout: 180000 }); }
    catch { fails.push(`${p.file}: npm ci fails (package.json and lockfile out of sync)`); }
  }
  for (const c of ctx.netCommands) { try { execFileSync('sh', ['-c', c.cmd], { cwd: path.join(dir, c.dir), stdio: 'pipe', timeout: 300000 }); } catch { fails.push(`${c.dir}: command failed: ${c.cmd}`); } }
  if (m.routes.length) for (const c of m.calls) if (!m.routes.some((r) => matches(r.path, c))) fails.push(`pages call ${c} but no route serves it`);
  return [...new Set(fails)].sort();
}
