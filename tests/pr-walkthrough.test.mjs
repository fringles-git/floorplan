// Step 7: the pull request walkthrough, on real commits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lib, makeProject, cleanup, run } from './helpers.mjs';

const { isQuietPath } = await lib('walkthrough.mjs');
const node = (id, label, kind) => ({ id, label, kind, summary: 'A part.', paths: [id + '/**'] });
const arch = { project: { name: 'Shop' }, nodes: [node('api', 'Server', 'service'), node('db', 'Orders data', 'data'), node('mail', 'Emails', 'service'), node('old', 'Old reports', 'library')] };
const base = {
  'package.json': JSON.stringify({ name: 'shop', type: 'module', dependencies: { express: '^4' } }),
  'api/app.js': "import express from 'express';\nimport orders from './orders.js';\nconst app = express();\napp.use('/api', orders);\nexport default app;\n",
  'api/orders.js': "import express from 'express';\nimport { rows } from '../db/rows.js';\nimport { report } from '../old/report.js';\nconst r = express.Router();\nr.get('/orders', (req, res) => res.json(report(rows())));\nexport default r;\n",
  'api/users.js': "import express from 'express';\nconst r = express.Router();\nexport default r;\n",
  'db/rows.js': 'export const rows = () => [];\n',
  'old/report.js': 'export const report = (x) => x;\n',
};
const git = (root, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd: root, stdio: 'pipe', encoding: 'utf8' });
const write = (root, p, text) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), text); };
function repo(change, fn) {
  const root = makeProject(base, { arch });
  try {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'add', ...Object.keys(base));
    git(root, 'commit', '-qm', 'base');
    git(root, 'checkout', '-qb', 'feature');
    change(root);
    return fn(root, (f) => path.join(root, 'floorplan', f));
  } finally { cleanup(root); }
}
const commit = (root, ...paths) => { git(root, 'add', '-A', '--', ...paths); git(root, 'commit', '-qm', 'change'); };
const material = (root) => {
  write(root, 'mail/send.js', 'export const send = () => true;\n');
  write(root, 'api/orders.js', "import express from 'express';\nimport { rows } from '../db/rows.js';\nimport { send } from '../mail/send.js';\nconst r = express.Router();\nr.get('/orders', (req, res) => res.json(rows()));\nr.post('/orders/notify', (req, res) => res.json(send()));\nexport default r;\n");
  fs.rmSync(path.join(root, 'old'), { recursive: true });
  commit(root, 'mail', 'api', 'old');
};

test('a branch that adds, modifies and deletes gets paired SVGs and a Markdown summary', () => {
  repo(material, (root, out) => {
    const json = JSON.parse(run('build.mjs', root, '--pr-walkthrough', '--json'));
    assert.deepEqual(json.wrote, ['floorplan/pr-walkthrough-light.svg', 'floorplan/pr-walkthrough-dark.svg', 'floorplan/pr-walkthrough.md']);
    const light = fs.readFileSync(out('pr-walkthrough-light.svg'), 'utf8'), dark = fs.readFileSync(out('pr-walkthrough-dark.svg'), 'utf8');
    for (const svg of [light, dark]) {
      assert.match(svg, /data-part="mail" data-status="added"/);
      assert.match(svg, /data-part="api" data-status="modified"/);
      assert.match(svg, /data-part="old" data-status="deleted"/);
      assert.match(svg, /data-edge="added"/);
      assert.match(svg, /data-edge="deleted"/);
      assert.match(svg, /POST \/api\/orders\/notify/);
      assert.doesNotMatch(svg, /<script|foreignObject|href=/);
    }
    assert.notEqual(light, dark);
    const geometry = (s) => s.replace(/(fill|stroke)="[^"]*"/g, '');
    assert.equal(geometry(light), geometry(dark));
    const md = fs.readFileSync(out('pr-walkthrough.md'), 'utf8');
    assert.match(md, /\*\*3 changed files\*\*: \+1 Added, ~1 Modified, −1 Deleted/);
    assert.match(md, /\*\*Added\*\* `Emails`/);
    assert.match(md, /\*\*Deleted\*\* `Server` → `Old reports`/);
    assert.match(md, /\*\*Added\*\* `POST \/api\/orders\/notify`/);
    assert.doesNotMatch(md, /risk/i);
    assert.deepEqual(fs.readdirSync(out('.cache')).filter((n) => n.startsWith('pr-walkthrough-')), []);
  });
});

test('the same commits give the same bytes, whatever is uncommitted', () => {
  repo(material, (root, out) => {
    run('build.mjs', root, '--pr-walkthrough');
    const read = () => ['pr-walkthrough-light.svg', 'pr-walkthrough-dark.svg', 'pr-walkthrough.md'].map((f) => fs.readFileSync(out(f), 'utf8'));
    const first = read();
    write(root, 'db/rows.js', 'export const rows = () => [1, 2, 3];\n');
    run('build.mjs', root, '--pr-walkthrough');
    assert.deepEqual(read(), first);
  });
});

test('a route behind a mount prefix that did not change is neither added nor deleted', () => {
  repo((root) => { write(root, 'api/users.js', base['api/users.js'] + '// touched\n'); commit(root, 'api/users.js'); }, (root, out) => {
    run('build.mjs', root, '--pr-walkthrough');
    const md = fs.readFileSync(out('pr-walkthrough.md'), 'utf8');
    assert.doesNotMatch(md, /\*\*(Added|Deleted)\*\* `GET/);
  });
});

test('a docs and lockfile diff gets a note, no diagram, and earlier diagrams are removed', () => {
  repo((root) => {
    write(root, 'README.md', '# Shop\n');
    write(root, 'package-lock.json', '{}\n');
    commit(root, 'README.md', 'package-lock.json');
  }, (root, out) => {
    fs.writeFileSync(out('pr-walkthrough-light.svg'), 'stale');
    fs.writeFileSync(out('pr-walkthrough-dark.svg'), 'stale');
    const json = JSON.parse(run('build.mjs', root, '--pr-walkthrough', '--json'));
    assert.equal(json.diagram, false);
    assert.deepEqual(json.wrote, ['floorplan/pr-walkthrough.md']);
    assert.ok(!fs.existsSync(out('pr-walkthrough-light.svg')) && !fs.existsSync(out('pr-walkthrough-dark.svg')));
    assert.match(fs.readFileSync(out('pr-walkthrough.md'), 'utf8'), /Only documentation or lockfiles changed/);
  });
  assert.ok(isQuietPath('docs/a/b.png') && isQuietPath('web/pnpm-lock.yaml') && !isQuietPath('src/docs.js'));
});

test('a base that does not exist fails and writes nothing', () => {
  repo(material, (root, out) => {
    assert.throws(() => run('build.mjs', root, '--pr-walkthrough', '--base', 'nope'));
    assert.ok(!fs.existsSync(out('pr-walkthrough.md')));
  });
});

test('--language is used and remembered', () => {
  repo(material, (root, out) => {
    run('build.mjs', root, '--pr-walkthrough', '--language', 'fr');
    assert.match(fs.readFileSync(out('pr-walkthrough.md'), 'utf8'), /## Visite de la PR/);
    run('build.mjs', root, '--pr-walkthrough');
    assert.match(fs.readFileSync(out('pr-walkthrough-dark.svg'), 'utf8'), /Visite de la PR/);
  });
});

test('everything written stays in floorplan/, which git ignores', () => {
  repo(material, (root) => {
    run('build.mjs', root, '--pr-walkthrough');
    assert.equal(git(root, 'status', '--porcelain'), '');
  });
});

test('tracked code in folders a loose walk would skip is compared', () => {
  repo((root) => { write(root, 'api/bin/task.js', 'export const task = 1;\n'); commit(root, 'api/bin'); }, (root, out) => {
    const json = JSON.parse(run('build.mjs', root, '--pr-walkthrough', '--json'));
    assert.equal(json.diagram, true);
    assert.match(fs.readFileSync(out('pr-walkthrough.md'), 'utf8'), /\*\*Modified\*\* `Server`/);
  });
});

test('an outside service that a branch starts using appears as an added part', async () => {
  const { compareGraphs, renderSvg } = await lib('walkthrough.mjs');
  const nodes = [{ id: 'api', label: 'Server', kind: 'service' }, { id: 'stripe', label: 'Stripe', kind: 'external' }];
  const files = [{ p: 'api/a.js', n: 'api' }];
  const diff = compareGraphs({ nodes, files, links: [] }, { nodes, files, links: [{ a: 'f:api/a.js', b: 'n:stripe', k: 'import' }] }, [{ status: 'M', path: 'api/a.js' }]);
  assert.equal(diff.parts.find((p) => p.id === 'stripe').status, 'added');
  const svg = renderSvg(diff, 'light', (s) => s);
  assert.match(svg, /data-part="stripe" data-status="added"/);
  assert.match(svg, /data-edge="added"/);
});

test('removing one of two services that answer the same endpoint is reported', async () => {
  const { compareGraphs } = await lib('walkthrough.mjs');
  const g = (...f) => ({ routes: f.map((file) => ({ m: 'GET', p: '/health', f: file })) });
  assert.deepEqual(compareGraphs(g('a/app.js', 'b/app.js'), g('b/app.js'), [{ status: 'D', path: 'a/app.js' }]).routes, [{ name: 'GET /health (a/app.js)', status: 'deleted' }]);
  assert.deepEqual(compareGraphs(g('a/app.js'), g('a/server.js'), []).routes, [{ name: 'GET /health', status: 'modified' }]);
});

test('code in a folder called docs is not treated as documentation', () => {
  for (const p of ['app/docs/page.tsx', 'docs/server.js', 'src/doc/api.py']) assert.ok(!isQuietPath(p), p);
  for (const p of ['docs/guide.md', 'docs/img/a.png', 'LICENSE', 'CHANGELOG.md']) assert.ok(isQuietPath(p), p);
});

test('a mapped subfolder that the branch introduces gets a walkthrough', () => {
  const root = makeProject({ 'README.md': 'x\n' });
  try {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'add', 'README.md');
    git(root, 'commit', '-qm', 'base');
    git(root, 'checkout', '-qb', 'feature');
    write(root, 'app/api/new.js', 'export const a = 1;\n');
    commit(root, 'app/api');
    write(root, 'app/floorplan/architecture.json', JSON.stringify({ project: { name: 'New' }, nodes: [node('api', 'Server', 'service')] }));
    const json = JSON.parse(run('build.mjs', path.join(root, 'app'), '--pr-walkthrough', '--json'));
    assert.equal(json.diagram, true);
    assert.match(fs.readFileSync(path.join(root, 'app', 'floorplan', 'pr-walkthrough.md'), 'utf8'), /\*\*Added\*\* `Server`/);
  } finally { cleanup(root); }
});

test('--out picks the map and where the walkthrough goes', () => {
  repo((root) => { write(root, 'api/extra.js', 'export const extra = 1;\n'); commit(root, 'api/extra.js'); }, (root) => {
    fs.renameSync(path.join(root, 'floorplan'), path.join(root, 'other-map'));
    const json = JSON.parse(run('build.mjs', root, '--pr-walkthrough', '--out', path.join(root, 'other-map'), '--json'));
    assert.equal(json.diagram, true);
    assert.ok(json.wrote.every((f) => f.startsWith('other-map/')), String(json.wrote));
    assert.ok(!fs.existsSync(path.join(root, 'floorplan')));
  });
});

test('a mapped subfolder is indexed from its own tree, so a tracked file its .gitignore matches is compared', () => {
  const root = makeProject({ 'app/.gitignore': 'forced.js\n', 'app/api/forced.js': 'export const a = 1;\n' });
  try {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'add', 'app/.gitignore');
    git(root, 'add', '-f', 'app/api/forced.js');
    git(root, 'commit', '-qm', 'base');
    git(root, 'checkout', '-qb', 'feature');
    write(root, 'app/api/forced.js', 'export const a = 2;\n');
    git(root, 'add', '-f', 'app/api/forced.js');
    git(root, 'commit', '-qm', 'change');
    write(root, 'app/floorplan/architecture.json', JSON.stringify({ project: { name: 'App' }, nodes: [node('api', 'Server', 'service')] }));
    const json = JSON.parse(run('build.mjs', path.join(root, 'app'), '--pr-walkthrough', '--json'));
    assert.equal(json.diagram, true);
    assert.match(fs.readFileSync(path.join(root, 'app', 'floorplan', 'pr-walkthrough.md'), 'utf8'), /\*\*Modified\*\* `Server`/);
  } finally { cleanup(root); }
});

test('with --out, a floorplan/ folder that is the project’s own code is compared like any other', () => {
  const root = makeProject({ 'floorplan/app.js': 'export const a = 1;\n' });
  try {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'add', 'floorplan/app.js');
    git(root, 'commit', '-qm', 'base');
    git(root, 'checkout', '-qb', 'feature');
    write(root, 'floorplan/app.js', 'export const a = 2;\n');
    commit(root, 'floorplan/app.js');
    write(root, 'my-map/architecture.json', JSON.stringify({ project: { name: 'Own' }, nodes: [{ id: 'app', label: 'Planner', kind: 'service', summary: 'x', paths: ['floorplan/**'] }] }));
    const json = JSON.parse(run('build.mjs', root, '--pr-walkthrough', '--out', path.join(root, 'my-map'), '--json'));
    assert.equal(json.diagram, true);
    assert.match(fs.readFileSync(path.join(root, 'my-map', 'pr-walkthrough.md'), 'utf8'), /\*\*Modified\*\* `Planner`/);
  } finally { cleanup(root); }
});

test('an endpoint removed from a file that stays still names the screen that called it', async () => {
  const { compareGraphs } = await lib('walkthrough.mjs');
  const nodes = [{ id: 'web', label: 'Website', kind: 'ui' }, { id: 'api', label: 'Server', kind: 'service' }];
  const files = [{ p: 'web/app/orders/page.tsx', n: 'web' }, { p: 'api/server.js', n: 'api' }];
  const screens = [{ id: 'orders', name: 'Orders', url: '/orders', file: 'web/app/orders/page.tsx' }];
  const route = { m: 'GET', p: '/api/orders', f: 'api/server.js', l: 1 };
  const before = { nodes, files, screens, routes: [route], links: [{ a: 'f:web/app/orders/page.tsx', b: 'f:api/server.js', k: 'http' }] };
  const after = { nodes, files, screens, routes: [], links: [] };
  const diff = compareGraphs(before, after, [{ status: 'M', path: 'api/server.js' }]);
  assert.ok(diff.screens.some((s) => JSON.stringify(s).includes('orders')), JSON.stringify(diff.screens));
});
