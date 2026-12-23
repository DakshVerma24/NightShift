// Regression tests: each one pins a behavior that mattered (or a bug that once bit us).
// Run: npm test   (uses only node:test, zero dependencies)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'nightshift.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-test-'));
let n = 0;

function makeRepo(files) {
  const dir = path.join(tmp, `repo${++n}`);
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); }
  const git = (...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: dir, stdio: 'pipe' });
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'init');
  return dir;
}
function run(repo, ...extra) {
  const out = path.join(tmp, `out${++n}`);
  const r = spawnSync(process.execPath, [BIN, repo, '--out', out, ...extra], { encoding: 'utf8' });
  const read = (f) => (fs.existsSync(path.join(out, f)) ? fs.readFileSync(path.join(out, f), 'utf8') : null);
  return { status: r.status, out, stdout: r.stdout, profile: JSON.parse(read('profile.json')), ledger: read('ledger.json') && JSON.parse(read('ledger.json')), patch: read('cleanup.patch'), report: read('REPORT.md') };
}
const applied = (r) => (r.ledger?.done ?? []).filter((d) => d.status === 'applied').length;

const NODE = {
  'package.json': '{"name":"f","scripts":{"start":"node src/server.js"}}',
  'src/server.js': "import { a } from './util.js';\nconsole.log(a);\n",
  'src/util.js': 'export const a = 1;\n',
  'src/old1.js': 'export const x = 1;\n',
  'src/old2.js': 'export const y = 2;\n',
  'src/old3.js': 'export const z = 3;\n',
  'README.md': '# demo\n',
};

test('Node project: full mode, verified deletions, patch applies to the untouched original', () => {
  const repo = makeRepo(NODE), r = run(repo);
  assert.equal(r.profile.mode, 'full');
  assert.equal(applied(r), 3);
  assert.match(r.patch, /deleted file mode/);
  assert.doesNotMatch(r.patch, /README/);
  const fresh = path.join(tmp, 'fresh'); fs.cpSync(repo, fresh, { recursive: true });
  execFileSync('git', ['apply', '--check', path.join(r.out, 'cleanup.patch')], { cwd: fresh });
});

test('ESM syntax in a package with no "type" field: canary passes (regression: plain node --check was blind here)', () => {
  const r = run(makeRepo(NODE));
  assert.equal(r.profile.canary.syntax, 'pass');
  assert.equal(r.profile.canary.missing, 'pass');
});

test('Python-only repo: report-only, nothing deleted (regression: v1 deleted every file)', () => {
  const r = run(makeRepo({ 'main.py': 'from utils import g\n', 'utils.py': 'def g(): pass\n', 'old.py': 'print(1)\n' }));
  assert.equal(r.profile.mode, 'report-only');
  assert.equal(r.patch, null);
  assert.equal(r.ledger, null);
});

test('Node + Python (requirements.txt): conservative, proposes but applies nothing', () => {
  const r = run(makeRepo({ ...NODE, 'requirements.txt': 'requests\n', 'tool.py': 'print(1)\n' }));
  assert.equal(r.profile.mode, 'conservative');
  assert.equal(applied(r), 0);
  assert.equal(r.patch, '');
  assert.match(r.report, /held back/);
});

test('TypeScript present: conservative (cannot see .ts imports, so "unused" is unprovable)', () => {
  const r = run(makeRepo({ 'package.json': '{"name":"t","main":"src/index.ts"}', 'src/index.ts': "import './h.js'\n", 'src/h.js': 'export const x = 1\n' }));
  assert.equal(r.profile.mode, 'conservative');
  assert.equal(applied(r), 0);
});

test('HTML-only site: conservative (canary has nothing to break, so the net is unproven)', () => {
  const r = run(makeRepo({ 'index.html': '<h1>hi</h1>', 'junk.txt': 'x' }));
  assert.equal(r.profile.mode, 'conservative');
  assert.equal(applied(r), 0);
});

test('file referenced only by CI config is never auto-deleted', () => {
  const r = run(makeRepo({ ...NODE, 'tools/seed.js': 'console.log(1)\n', '.github/workflows/ci.yml': 'steps:\n  - run: node tools/seed.js\n' }));
  assert.equal(r.profile.mode, 'full');
  assert.equal(applied(r), 3);
  assert.doesNotMatch(r.patch, /tools\/seed\.js/);
  assert.doesNotMatch(r.patch, /ci\.yml/);
  assert.match(r.report, /referenced by config\/CI/);
});

test('power cut mid-run then --resume: nothing lost, nothing repeated', () => {
  const repo = makeRepo(NODE), out = path.join(tmp, 'resume-out');
  const first = spawnSync(process.execPath, [BIN, repo, '--out', out, '--kill-after', '1'], { encoding: 'utf8' });
  assert.equal(first.status, 137);
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'ledger.json'))).done.length, 1);
  const second = spawnSync(process.execPath, [BIN, repo, '--out', out, '--resume'], { encoding: 'utf8' });
  assert.equal(second.status, 0);
  assert.match(second.stdout, /resuming: 1 item/);
  const ledger = JSON.parse(fs.readFileSync(path.join(out, 'ledger.json')));
  assert.equal(ledger.done.length, 3);
  assert.equal(new Set(ledger.done.map((d) => d.id)).size, 3);
  assert.equal((fs.readFileSync(path.join(out, 'cleanup.patch'), 'utf8').match(/^deleted file mode/gm) || []).length, 3);
});

test('tool configs, tests, docs and orphan images are never auto-deleted', () => {
  const r = run(makeRepo({ ...NODE, 'eslint.config.js': 'export default []\n', 'jest.config.js': 'export default {}\n', 'src/util.test.js': 'console.log(1)\n',
    'docs/guide.md': '# guide\n', '.husky/pre-commit': 'npm test\n', 'public/logo.png': 'x' }));
  assert.equal(applied(r), 3);
  for (const keep of ['eslint.config', 'jest.config', 'util.test', 'guide.md', 'pre-commit', 'logo.png']) assert.doesNotMatch(r.patch, new RegExp(keep));
  assert.match(r.report, /static asset/);
});
