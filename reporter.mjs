// Reporter: the morning handover. REPORT.md, cleanup.patch (checked against the untouched original), profile.json.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { log, writeJson } from './common.mjs';
import { check } from './checks.mjs';
import { profileMd } from './detective.mjs';

export function report(ctx, m, sk, sl, ledger, work, profile) {
  const st = (id) => ledger.done.find((d) => d.id === id);
  const kept = sk.items.filter((i) => st(i.id)?.status === 'applied'), rev = sk.items.filter((i) => st(i.id)?.status === 'reverted');
  const need = [...sk.items.filter((i) => i.tier === 'needs-you')];
  execFileSync('git', ['add', '-A'], { cwd: work });
  const patch = execFileSync('git', ['diff', '--cached', '--binary'], { cwd: work, maxBuffer: 1 << 28 });
  fs.writeFileSync(path.join(ctx.out, 'cleanup.patch'), patch);
  const ver = path.join(ctx.out, 'verify'); fs.rmSync(ver, { recursive: true, force: true });
  fs.cpSync(ctx.repo, ver, { recursive: true });
  let applies = patch.length ? 'yes' : 'n/a (no changes)';
  if (patch.length) try { execFileSync('git', ['apply', '--check', path.join(ctx.out, 'cleanup.patch')], { cwd: ver, stdio: 'pipe' }); } catch (e) { applies = 'NO: ' + e.stderr; }
  fs.rmSync(ver, { recursive: true, force: true });
  const after = new Set(check(ctx, work)), fixed = ledger.baseline.filter((x) => !after.has(x));
  writeJson(path.join(ctx.out, 'profile.json'), profile);
  const L = [`# Nightshift report`, '', `Target: \`${ctx.repo}\``, `Files scanned: ${m.files.length}, reachable from entry points: ${m.live.size}`, '',
    `**Applied and verified:** ${kept.length} | **Reverted by verification:** ${rev.length} | **Needs you:** ${need.length + sk.reportOnly.length}`, '',
    `Patch applies cleanly to the original: **${applies}**. To apply: \`git apply cleanup.patch\``, '',
    `Verification after every change: an npm ci dry run, syntax check of every JS file, every import/page reference resolves, every dependency declared, every route the pages call still exists. Baseline problems already present: ${ledger.baseline.length}.`, ''];
  L.push(...profileMd(profile));
  if (fixed.length) L.push('**Problems that existed before and are fixed by this patch:**', ...fixed.map((x) => `- ${x}`), '');
  L.push('## Applied (each change verified alone, then kept)');
  for (const i of kept) L.push(`- **${i.kind}** \`${i.target}${i.dep ? ' :: ' + i.dep : ''}\``, ...i.evidence.map((e) => `  - ${e}`));
  if (!kept.length) L.push('- nothing');
  L.push('', '## Reverted (the agent tried it and the checks failed)');
  for (const i of rev) L.push(`- \`${i.id}\` - ${st(i.id).reason}`);
  if (!rev.length) L.push('- nothing');
  L.push('', '## Needs you (not auto-applied, with reasons)');
  for (const i of need) L.push(`- **${i.kind}** \`${i.target}\` - ${i.evidence.join('; ')}`);
  const dr = sk.reportOnly.filter((r) => r.kind === 'dead-route');
  if (dr.length) { const g = {}; for (const r of dr) { const k = r.text.split(' ')[1].split('/').slice(0, 3).join('/'); (g[k] ??= []).push(r.text.split(' (')[0]); }
    L.push(`- **dead-route** ${dr.length} routes no page calls (outside clients can't be ruled out, so a human decides):`);
    for (const [k, v] of Object.entries(g)) L.push(`  - \`${k}...\` (${v.length}): ${v.join(', ')}`); }
  for (const r of sk.reportOnly.filter((x) => x.kind !== 'dead-route')) L.push(`- **${r.kind}** ${r.text}`);
  L.push('', '## Feature slices (one dead feature across layers)', '| feature | file | state | mentions |', '|---|---|---|---|');
  for (const s of sl) for (const h of s.hits.slice(0, 8)) L.push(`| ${s.token} | \`${h.f}\` | ${h.where} | ${h.n} |`);
  L.push('', '## Log lines found (verbatim)');
  for (const l of sk.logs) L.push(`- \`${l.file}:${l.line}\` "${l.msg}" - ${l.live ? 'live' : 'in dead file'}${l.inCatch ? ', in a catch block' : ''}${l.keep ? ', kept (diagnostic)' : ''}${l.misleading ? ', MISLEADING' : ''}`);
  
  // Add humorous song/poem and multi-turn debate notes to REPORT.md
  L.push('', '## 🎵 The NightShift Ballad (Morning Report Song)', '',
    '*(Sung to a cheerful hackathon tune)*', '',
    'Oh, the AI wrote some code in the middle of the night,',
    'And the clutter piled high blocking out the morning light!',
    'Then the Detective woke up and surveyed the messy repo tree,',
    'While the Scout and the Skeptic argued over dependency!', '',
    '**CHORUS:**',
    'Oh, clip the dead files, keep the canary alive,',
    'We\'re the five Omega agents keeping clean code alive!',
    'Surgeon applied the patch with a surgeon\'s steady hand,',
    'While the SonarQube quality gate guarded all the land!', ''
  );

  L.push('', '## Never touched', '- migration files (they are history; a database may have applied them), lockfiles edited by hand, README, dotfiles, config.',
    '- deleting anything that changes what a visitor sees, or any route an outside client might call.');
  fs.writeFileSync(path.join(ctx.out, 'REPORT.md'), L.join('\n') + '\n');
  log(`done. ${kept.length} kept, ${rev.length} reverted, ${need.length + sk.reportOnly.length} for you. patch applies: ${applies}`);
  log(`report: ${path.join(ctx.out, 'REPORT.md')}  patch: ${path.join(ctx.out, 'cleanup.patch')}`);
}

/** Used when the Detective says report-only: identify, write the profile, change nothing. */
export function writeProfileOnly(ctx, profile) {
  fs.rmSync(ctx.out, { recursive: true, force: true }); fs.mkdirSync(ctx.out, { recursive: true });
  writeJson(path.join(ctx.out, 'profile.json'), profile);
  fs.writeFileSync(path.join(ctx.out, 'REPORT.md'), ['# Nightshift report', '', `Target: \`${ctx.repo}\``, '', ...profileMd(profile), 'No analysis or changes were attempted.', ''].join('\n'));
  log(`no changes proposed. report: ${path.join(ctx.out, 'REPORT.md')}`);
}
