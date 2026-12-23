// Detective: identify the repo, prove the safety net can see, and decide the mode every later phase must obey.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { P } from './common.mjs';
import { check } from './checks.mjs';

const SRC_EXT = { py: 'python', go: 'go', rs: 'rust', java: 'java', kt: 'java', rb: 'ruby', php: 'php', cs: 'dotnet', ts: 'typescript', tsx: 'typescript', jsx: 'typescript', vue: 'typescript', svelte: 'typescript' };
const MARKERS = { python: /(^|\/)(pyproject\.toml|requirements[^/]*\.txt|setup\.py|setup\.cfg|Pipfile)$/, go: /(^|\/)go\.mod$/, rust: /(^|\/)Cargo\.toml$/,
  java: /(^|\/)(pom\.xml|build\.gradle(\.kts)?)$/, ruby: /(^|\/)Gemfile$/, php: /(^|\/)composer\.json$/, dotnet: /\.(csproj|sln)$/ };
const FRAMEWORKS = ['express', 'fastify', 'koa', 'next', 'react', 'vue', 'svelte', 'nuxt', 'vite', '@nestjs/core'];

// Canary: deliberately break a throwaway copy and confirm the safety net notices. A net that stays green is blind.
export function canary(ctx, m) {
  const base = new Set(check(ctx, ctx.repo)), res = { syntax: 'n/a', missing: 'n/a' };
  const tryBreak = (mutate) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-canary-'));
    try {
      fs.cpSync(ctx.repo, tmp, { recursive: true, filter: (x) => !/(^|[\\/])(node_modules|\.git)([\\/]|$)/.test(path.relative(ctx.repo, x)) });
      mutate(tmp); return check(ctx, tmp).some((x) => !base.has(x));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  };
  const liveJs = m.js.filter((f) => m.live.has(f));
  if (liveJs.length) res.syntax = tryBreak((d) => fs.appendFileSync(path.join(d, liveJs[0]), '\n}}}(\n')) ? 'pass' : 'FAIL';
  const pair = m.strong.find(([a, b]) => m.live.has(a) && !m.entries.includes(b));
  if (pair) res.missing = tryBreak((d) => fs.rmSync(path.join(d, pair[1]))) ? 'pass' : 'FAIL';
  return res;
}

export function detective(ctx, m) {
  const counts = {}, eco = {};
  for (const f of m.files) { const e = f.split('.').pop().toLowerCase(); counts[e] = (counts[e] || 0) + 1; const k = SRC_EXT[e]; if (k) (eco[k] ??= []).push(f); }
  const unsupported = Object.entries(eco).map(([k, list]) => ({ ecosystem: k, files: list.length, marker: k === 'typescript' ? 'source files present' : m.files.find((f) => MARKERS[k].test(f)) ?? null }));
  const blocking = unsupported.filter((u) => u.marker);
  const adapter = m.js.length + m.html.length ? 'node-html' : null;
  const deps = m.pkgs.flatMap((p) => Object.keys({ ...p.json?.dependencies, ...p.json?.devDependencies }));
  const commands = [];
  for (const p of m.pkgs) for (const k of ['test', 'build', 'lint']) {
    const v = p.json?.scripts?.[k]; if (v && !/no test specified/.test(v)) commands.push({ dir: p.dir, cmd: `npm run ${k}`, source: `${p.file} scripts.${k}` });
  }
  for (const f of m.files.filter((x) => /(^|\/)Makefile$/.test(x))) if (/^test:/m.test(m.text[f] ?? '')) commands.push({ dir: P.dirname(f), cmd: 'make test', source: `${f} target test` });
  ctx.netCommands = ctx.trust ? commands : [];
  const reasons = []; let mode = 'full', c = { syntax: 'skipped', missing: 'skipped' };
  if (!adapter) { mode = 'report-only'; reasons.push('no JavaScript or HTML found: I have no analyzer for this repo type, so I identify it but change nothing'); }
  else if (!m.entries.length) { mode = 'report-only'; reasons.push('no entry points found (no pages, no package.json main or scripts), so "unused" cannot be defined'); }
  if (mode === 'full') {
    for (const u of blocking) { mode = 'conservative'; reasons.push(`contains ${u.ecosystem} code (${u.files} file(s); ${u.marker}) that I cannot analyze, so I cannot prove anything is unused`); }
    c = canary(ctx, m);
    if (Object.values(c).includes('FAIL')) { mode = 'conservative'; reasons.push('canary: the safety net did NOT notice a deliberate break, so its green light means nothing'); }
    else if (!Object.values(c).includes('pass')) { mode = 'conservative'; reasons.push('canary could not run (nothing it can break and re-check), so the safety net is unproven'); }
  }
  return { ecosystems: [...new Set([...(m.pkgs.length ? ['node'] : []), ...(m.html.length ? ['web'] : []), ...unsupported.map((u) => u.ecosystem)])],
    frameworks: FRAMEWORKS.filter((f) => deps.includes(f)), adapter, entryPoints: m.entries, commands, ranCommands: ctx.trust, unsupported, canary: c, mode, reasons,
    notAnalyzed: unsupported.map((u) => `${u.ecosystem}: ${u.files} file(s)`), languages: counts };
}

export function profileMd(p) {
  const L = ['## Repo profile (Detective)', `- Looks like: ${p.ecosystems.join(' + ') || 'unknown'}${p.frameworks.length ? ' (' + p.frameworks.join(', ') + ')' : ''}`,
    `- Analyzer: ${p.adapter ?? 'none available'}`, `- Entry points: ${p.entryPoints.slice(0, 8).join(', ') || 'none found'}`,
    `- Mode: **${p.mode.toUpperCase()}**` + (p.mode === 'full' ? ' - may apply changes it has verified' : p.mode === 'conservative' ? ' - proposes only, applies nothing' : ' - identifies only'),
    ...p.reasons.map((r) => `  - ${r}`),
    `- Canary (break something on purpose, does the safety net notice?): syntax ${p.canary.syntax}, missing-reference ${p.canary.missing}`];
  if (p.commands.length) L.push(`- Repo's own commands found: ${p.commands.map((c) => '`' + c.cmd + '`').join(', ')} - ${p.ranCommands ? 'run as part of the safety net' : 'NOT run (they execute repo code); use --trust-repo-commands inside a sandbox'}`);
  if (p.notAnalyzed.length) L.push(`- Not analyzed: ${p.notAnalyzed.join('; ')}`);
  return [...L, ''];
}
