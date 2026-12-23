// Scout: inventory the repo and build the reference graph (what uses what, what is reachable from entry points).
import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';
import { P, safeJson } from './common.mjs';

const SKIP = new Set(['.git', 'node_modules', '.next', 'dist', 'build']);
function walk(dir, skip, base = dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (SKIP.has(e.name) || p === skip) continue;
    e.isDirectory() ? walk(p, skip, base, acc) : acc.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return acc;
}
const isText = (f) => /\.(m?js|cjs|jsx|ts|html?|css|json|md|sql|py|txt|ya?ml|env[\w.]*)$/i.test(f);
const pkgName = (s) => (s.startsWith('@') ? s.split('/').slice(0, 2).join('/') : s.split('/')[0]);
const SPEC = [
  /\bimport\s+(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]/g, /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g, /\bexport\s+[^;'"]*?\sfrom\s+['"]([^'"]+)['"]/g,
];
const specs = (t) => SPEC.flatMap((re) => [...t.matchAll(re)].map((m) => m[1]));

export function analyze(root, ctx = {}) {
  const files = walk(root, ctx.out).sort(), set = new Set(files), text = {};
  for (const f of files) if (isText(f)) text[f] = fs.readFileSync(path.join(root, f), 'utf8');
  const js = files.filter((f) => /\.(m?js|cjs)$/.test(f)), html = files.filter((f) => /\.html?$/.test(f));
  const pkgs = files.filter((f) => P.basename(f) === 'package.json').map((f) => ({ file: f, dir: P.dirname(f), json: safeJson(text[f]) }));
  const pkgOf = (f) => pkgs.filter((p) => p.dir === '.' || f.startsWith(p.dir + '/')).sort((a, b) => b.dir.length - a.dir.length)[0];
  const edges = {}, add = (a, b) => (edges[a] ??= new Set()).add(b);
  const bare = [], problems = [], strong = [];
  const resolve = (from, s) => [s, s + '.js', s + '.mjs', s + '/index.js'].map((x) => P.normalize(P.join(P.dirname(from), x))).find((x) => set.has(x));
  for (const f of js) {
    for (const s of specs(text[f])) {
      if (s.startsWith('.')) { const r = resolve(f, s); r ? (add(f, r), strong.push([f, r])) : problems.push(`${f}: unresolved import '${s}'`); }
      else if (!s.startsWith('node:') && !builtinModules.includes(s.split('/')[0])) bare.push({ file: f, dep: pkgName(s) });
    }
    // path-like string literals (e.g. new URL('../db/migrations/', import.meta.url)) count as dynamic references
    for (const m of text[f].matchAll(/['"`]([^'"`\n$]{2,120})['"`]/g)) {
      if (!/[./]/.test(m[1]) || /\s|^https?:/.test(m[1])) continue;
      const p = P.normalize(P.join(P.dirname(f), m[1])).replace(/\/$/, '');
      for (const g of files) if (g !== f && (g === p || g.startsWith(p + '/'))) add(f, g);
    }
  }
  for (const f of html) for (const m of text[f].matchAll(/\b(?:src|href)\s*=\s*["']([^"'#?]+)["']/gi)) {
    if (/^(https?:|\/\/|mailto:|tel:|data:|javascript:)/i.test(m[1])) continue;
    const t = m[1].startsWith('/') ? m[1].slice(1) : P.normalize(P.join(P.dirname(f), m[1]));
    if (!t || t === '.') continue;
    set.has(t) ? (add(f, t), strong.push([f, t])) : problems.push(`${f}: missing local reference '${m[1]}'`);
  }
  const entries = new Set(html);
  for (const p of pkgs) {
    if (p.json?.main) entries.add(P.normalize(P.join(p.dir, p.json.main)));
    for (const v of Object.values(p.json?.scripts ?? {})) for (const m of v.matchAll(/[\w./-]+\.(?:m?js|cjs)/g)) {
      const t = P.normalize(P.join(p.dir, m[0])); if (set.has(t)) entries.add(t);
    }
  }
  const live = new Set([...entries].filter((e) => set.has(e))), q = [...live];
  while (q.length) for (const n of edges[q.pop()] ?? []) if (!live.has(n)) { live.add(n); q.push(n); }
  const routes = [];
  for (const f of js.filter((x) => live.has(x))) text[f].split('\n').forEach((ln, i) => {
    const m = ln.match(/\b(?:app|router)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/);
    if (m) routes.push({ method: m[1].toUpperCase(), path: m[2], file: f, line: i + 1 });
  });
  const calls = new Set();
  for (const f of html) for (const m of text[f].matchAll(/\$\{[^}]+\}(\/[\w\-./:${}]*)|['"`](?:https?:\/\/[^/'"`]+)?(\/api\/[\w\-./:${}]*)/g))
    calls.add((m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, ':p').replace(/\/$/, ''));
  return { files, set, text, js, html, pkgs, pkgOf, bare, problems, live, routes, calls, strong, entries: [...entries].filter((e) => set.has(e)) };
}
export const seg = (p) => p.split('/').filter(Boolean);
export const matches = (route, call) => { const a = seg(route), b = seg(call); return a.length === b.length && a.every((x, i) => x === b[i] || b[i] === ':p'); };
export const routeCalled = (m, r) => [...m.calls].some((c) => matches(r.path, c));
export const OPS = /^\/(health|healthz|ping|ready|status)?$/;

export function deadIds(t) {
  const found = [];
  for (const m of t.matchAll(/<(input|button|select|textarea|div|section|span)\b[^>]*\bid=["']([^"']+)["']/gi)) {
    const e = m[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const all = (t.match(new RegExp(e, 'g')) || []).length, own = (t.match(new RegExp(`(?:id|name|for)=["']${e}["']`, 'g')) || []).length;
    if (all - own === 0) found.push({ id: m[2], tag: m[1], line: t.slice(0, m.index).split('\n').length });
  }
  return found;
}
