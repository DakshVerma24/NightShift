// Surgeon: apply ONE change to a copy, re-run the safety net, keep or revert. Checkpoint after every item.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { P, log, writeJson } from './common.mjs';
import { check } from './checks.mjs';

function apply(work, it) {
  const touched = [it.target, ...(it.kind === 'remove-dep' ? [P.join(P.dirname(it.target), 'package-lock.json')] : [])];
  const snap = touched.map((t) => [t, fs.existsSync(path.join(work, t)) ? fs.readFileSync(path.join(work, t)) : null]);
  const revert = () => snap.forEach(([t, b]) => (b ? fs.writeFileSync(path.join(work, t), b) : fs.rmSync(path.join(work, t), { force: true })));
  try {
    const abs = path.join(work, it.target);
    if (it.kind === 'delete-file') fs.rmSync(abs);
    else if (it.kind === 'remove-line') {
      const ls = fs.readFileSync(abs, 'utf8').split('\n');
      if (ls[it.line - 1] !== it.raw) throw new Error('line changed since scan');
      ls.splice(it.line - 1, 1); fs.writeFileSync(abs, ls.join('\n'));
    } else if (it.kind === 'remove-dep') {
      const j = JSON.parse(fs.readFileSync(abs, 'utf8'));
      for (const k of ['dependencies', 'devDependencies']) if (j[k]) delete j[k][it.dep];
      fs.writeFileSync(abs, JSON.stringify(j, null, 2) + '\n');
      if (fs.existsSync(path.join(work, touched[1]))) // keep the lockfile in sync with package.json using npm itself, never by hand
        execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: path.dirname(abs), stdio: 'pipe', timeout: 180000 });
    }
    return revert;
  } catch (e) { revert(); throw e; }
}

export function surgeon(ctx, items) {
  const work = path.join(ctx.out, 'work'), ledgerPath = path.join(ctx.out, 'ledger.json');
  let ledger;
  if (ctx.resume && fs.existsSync(ledgerPath)) { ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')); log(`resuming: ${ledger.done.length} item(s) already settled`); }
  else {
    fs.rmSync(ctx.out, { recursive: true, force: true }); fs.mkdirSync(ctx.out, { recursive: true });
    if (execFileSync('git', ['status', '--porcelain'], { cwd: ctx.repo }).toString().trim()) log('warning: target has uncommitted changes; patch will include them');
    fs.cpSync(ctx.repo, work, { recursive: true });
    ledger = { baseline: check(ctx, work), done: [] }; writeJson(ledgerPath, ledger);
    log(`baseline: ${ledger.baseline.length} pre-existing problem(s) (ignored when judging changes)`);
  }
  const base = new Set(ledger.baseline); let processed = 0;
  for (const it of items.filter((i) => i.tier === 'auto')) {
    if (ledger.done.some((d) => d.id === it.id)) continue;
    let status, reason = '';
    try {
      const revert = apply(work, it), fresh = check(ctx, work).filter((x) => !base.has(x));
      if (fresh.length) { revert(); status = 'reverted'; reason = fresh.join('; '); } else status = 'applied';
    } catch (e) { status = 'reverted'; reason = String(e.message).split('\n')[0]; }
    ledger.done.push({ id: it.id, status, reason }); writeJson(ledgerPath, ledger);
    log(`${status === 'applied' ? 'verified+kept' : 'REVERTED     '} ${it.id}${reason ? '  <- ' + reason : ''}`);
    if (ctx.killAfter && ++processed >= ctx.killAfter) { log('simulated power cut. re-run with --resume'); process.exit(137); }
  }
  return { ledger, work };
}
