// Skeptic: turn suspicion into evidence. Every candidate gets a confidence tier: auto (high) or needs-you.
import { P } from './common.mjs';
import { routeCalled, OPS, deadIds } from './scout.mjs';

// Never candidates for deletion: they are used by tools, CI or people, not by the program's own import graph.
const PROTECTED_RES = [
  /(^|\/)(package(-lock)?\.json|README[^/]*|LICENSE[^/]*|\.[^/]+|vercel\.json|netlify\.toml|Dockerfile[^/]*)$/i,
  /(^|\/)\.[^/]+\//,                                  // anything inside a dot-directory (.github, .vscode, .husky ...)
  /\.(ya?ml|toml|ini|cfg|conf|properties|lock)$/i,       // config
  /(^|\/)(Makefile|Procfile|docker-compose[^/]*)$/i,
  /\.config\.(m?js|cjs|ts)$/i, /(^|\/)[\w.-]*rc(\.(c?js|mjs|json|ya?ml))?$/i, /(^|\/)(ts|js)config[^/]*\.json$/i,   // tool configs
  /\.(test|spec)\.[cm]?[jt]sx?$/i, /(^|\/)(__tests__|tests?|spec)\//i,                                              // tests
  /\.(md|mdx|rst|txt)$/i,                                                                                           // docs
];
const isProtected = (f) => PROTECTED_RES.some((r) => r.test(f));
const ASSET = /\.(png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|otf|mp4|webm|pdf)$/i; // may be linked from outside the repo
const HISTORY = /(^|\/)migrations?\//i;
const KEEP_LOG = /listening|started|running|connected|migrat|completed|ready|error|fail|warn/i;
const rx = (s) => { const l = s[0], r = s.slice(1);
  return new RegExp(`(?:(?<![A-Za-z])${l}|${l.toUpperCase()})${r}s?(?![a-z])|${s.toUpperCase()}(?![A-Z])`, 'g'); };

export function skeptic(m) {
  const items = [], deadFiles = m.files.filter((f) => !m.live.has(f));
  const liveText = (g) => m.live.has(g) && m.text[g];
  for (const f of deadFiles) {
    if (HISTORY.test(f) || isProtected(f)) continue;
    const stem = P.basename(f).replace(/\.[^.]+$/, ''), re = new RegExp(`(?<![\\w])${stem}(?![\\w])`);
    const liveRefs = m.files.filter((g) => g !== f && liveText(g) && !/\.md$/i.test(g) && re.test(m.text[g]));
    const docRefs = m.files.filter((g) => g !== f && /\.md$/i.test(g) && re.test(m.text[g] ?? ''));
    if (liveRefs.length) continue;
    const cfgRefs = m.files.filter((g) => g !== f && /\.(ya?ml|toml|sh|ini|cfg|json)$|(^|\/)(Makefile|Dockerfile[^/]*)$/i.test(g) && !/package(-lock)?\.json$/.test(g) && re.test(m.text[g] ?? ''));
    if (cfgRefs.length) { items.push({ id: `delete:${f}`, kind: 'delete-file', target: f, tier: 'needs-you', evidence: [`referenced by config/CI: ${cfgRefs.join(', ')}`] }); continue; }
    items.push({ id: `delete:${f}`, kind: 'delete-file', target: f, tier: docRefs.length || ASSET.test(f) ? 'needs-you' : 'auto',
      evidence: [`not reachable from any entry point (pages, package.json scripts/main)`, `no live file mentions '${stem}'`,
        ...(docRefs.length ? [`only docs mention it: ${docRefs.join(', ')}`] : []), ...(ASSET.test(f) ? ['static asset: may be linked from outside the repo (emails, social cards), so a human decides'] : [])] });
  }
  for (const p of m.pkgs) for (const kind of ['dependencies', 'devDependencies']) for (const dep of Object.keys(p.json?.[kind] ?? {})) {
    const users = m.bare.filter((b) => b.dep === dep && (m.pkgOf(b.file) === p));
    const usedInScripts = Object.values(p.json.scripts ?? {}).some((s) => new RegExp(`\\b${dep}\\b`).test(s));
    if (usedInScripts || users.some((u) => m.live.has(u.file))) continue;
    items.push({ id: `dep:${p.file}:${dep}`, kind: 'remove-dep', target: p.file, dep, tier: kind === 'dependencies' ? 'auto' : 'needs-you',
      evidence: [users.length ? `only imported by dead code: ${[...new Set(users.map((u) => u.file))].join(', ')}` : 'never imported anywhere'] });
  }
  const logs = [];
  for (const f of m.js) m.text[f].split('\n').forEach((ln, i) => {
    const g = ln.match(/console\.log\(\s*(['"`])([^'"`$]*)\1\s*\)/);
    if (!g) return;
    const inCatch = m.text[f].split('\n').slice(Math.max(0, i - 4), i + 1).some((x) => /\bcatch\b/.test(x));
    logs.push({ file: f, line: i + 1, msg: g[2], live: m.live.has(f), inCatch, keep: KEEP_LOG.test(g[2]),
      misleading: inCatch && /fine|ok\b|success|done|all good/i.test(g[2]), solo: /^\s*console\.log\(.*\);?\s*$/.test(ln), raw: ln });
  });
  for (const l of logs) if (l.live && !l.keep && !l.inCatch && l.solo)
    items.push({ id: `log:${l.file}:${l.line}`, kind: 'remove-line', target: l.file, line: l.line, raw: l.raw, tier: 'auto',
      evidence: [`standalone log of a fixed string with no diagnostic value: "${l.msg}"`] });
  const reportOnly = [];
  for (const r of m.routes) if (!OPS.test(r.path) && m.calls.size && !routeCalled(m, r))
    reportOnly.push({ kind: 'dead-route', text: `${r.method} ${r.path} (${r.file}:${r.line}) - no page calls it. External clients can't be ruled out, so a human decides.` });
  for (const r of m.routes) if (OPS.test(r.path) && r.path !== '/')
    reportOnly.push({ kind: 'ops-route', text: `${r.method} ${r.path} (${r.file}:${r.line}) - looks unused by the pages but hosts and uptime monitors often ping it. Kept.` });
  for (const f of m.html) for (const d of deadIds(m.text[f]))
    reportOnly.push({ kind: 'dead-ui', text: `<${d.tag} id="${d.id}"> in ${f}:${d.line} - nothing in the page's code, CSS or links refers to it (visible UI, so never auto-removed).` });
  const pys = m.files.filter((f) => f.endsWith('.py') && !m.live.has(f));
  for (const f of m.files.filter((x) => /readme/i.test(x))) if (pys.length && /\bpython\b/i.test(m.text[f]) && m.pkgs.length)
    reportOnly.push({ kind: 'doc-drift', text: `${f} says the backend is Python, but the only Python files are unreachable and the repo has a Node package.json.` });
  for (const l of logs.filter((x) => x.inCatch && x.misleading))
    reportOnly.push({ kind: 'misleading-log', text: `${l.file}:${l.line} logs "${l.msg}" inside a catch block - it fires when something FAILED.` });
  return { items, reportOnly, logs };
}

export function slices(m, items, hints) {
  const stop = new Set(['index', 'schema', 'connector', 'status', 'migrate', 'server', 'initial', 'migrations']);
  const liveTok = new Set([...m.live, ...[...m.calls]].flatMap((x) => x.toLowerCase().split(/[^a-z]+/)));
  const tokens = new Set(hints.map((h) => h.toLowerCase()));
  const migWords = new Set(m.files.filter((f) => HISTORY.test(f)).flatMap((f) => P.basename(f).toLowerCase().split(/[^a-z]+/)));
  for (const it of items) for (const w of (it.kind === 'remove-dep' ? it.dep : P.basename(it.target).replace(/\.[^.]+$/, '')).toLowerCase().split(/[^a-z]+/)) if (w.length >= 5) tokens.add(w);
  for (const r of m.routes) if (!OPS.test(r.path) && m.calls.size && !routeCalled(m, r)) for (const w of r.path.toLowerCase().split(/[^a-z]+/)) if (w.length >= 5 && migWords.has(w)) tokens.add(w);
  const res = [];
  for (const t of tokens) {
    if (stop.has(t) || (!hints.includes(t) && liveTok.has(t))) continue;
    const re = rx(t.replace(/s$/, '')), hits = [];
    for (const f of m.files) {
      const n = m.text[f] ? (m.text[f].match(re) || []).length : 0, inPath = new RegExp(t.replace(/s$/, ''), 'i').test(f);
      if (n || inPath) hits.push({ f, n, where: HISTORY.test(f) ? 'migration (history)' : m.live.has(f) ? 'LIVE' : isProtected(f) ? 'protected' : 'dead' });
    }
    if (hits.length >= 2 && hits.length <= m.files.length / 2) res.push({ token: t, hits });
  }
  return res;
}
