// Step 7: the one-page Explainer export.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeProject, cleanup, run } from './helpers.mjs';

const FAKE_KEY = 'sk_live_' + 'EXAMPLE'.repeat(4); // built at run time, plainly a placeholder
const files = {
  'package.json': JSON.stringify({ name: 'shop', type: 'module', dependencies: { express: '^4' } }),
  'api/routes.js': `import express from 'express';\nimport { rows } from '../db/rows.js';\nconst app = express();\napp.get('/api/orders', (req, res) => {\n  const key = "${FAKE_KEY}";\n  res.json(rows());\n});\n`,
  'db/rows.js': 'export const rows = () => ["committed"];\n',
};
const node = (id, label, kind) => ({ id, label, kind, summary: 'A part.', paths: [id + '/**'] });
const arch = {
  project: { name: 'Shop', summary: 'Takes orders and keeps them.' },
  nodes: [node('api', 'Server', 'service'), node('db', 'Orders data', 'data')],
  domains: [{ id: 'orders', title: 'Orders', flows: [
    { title: 'How does someone see their orders?', steps: [{ node: 'route:GET /api/orders', title: 'Ask the server' }, { node: 'db/rows.js', title: 'Read them', note: 'From storage.' }] },
    { title: 'Where do orders live?', steps: [{ node: 'db', title: 'In storage' }] },
  ] }],
};
const git = (root, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd: root, stdio: 'pipe', encoding: 'utf8' });
function withMap(a, fn, { commit = true } = {}) {
  const root = makeProject(files, { arch: a });
  try {
    if (commit) {
      git(root, 'init', '-q', '-b', 'main');
      git(root, 'add', ...Object.keys(files));
      git(root, 'commit', '-qm', 'base');
    }
    run('scan.mjs', root);
    run('build.mjs', root, '--no-claude-md');
    return fn(root);
  } finally { cleanup(root); }
}
const explain = (root, ...args) => {
  run('build.mjs', root, '--explainer', ...args);
  return fs.readFileSync(path.join(root, 'floorplan', 'explainer.html'), 'utf8');
};

test('the page leads with the conclusion, then one panel per flow with numbered steps and a diagram', () => {
  withMap(arch, (root) => {
    const html = explain(root);
    assert.ok(html.indexOf('Takes orders and keeps them.') < html.indexOf('<section class="panel"'));
    assert.equal(html.match(/<section class="panel" id=/g).length, 2);
    assert.equal(html.match(/<svg class="mini"/g).length, 2);
    assert.match(html, /<span class="num">2<\/span>.*Read them/);
    assert.match(html, /<li class="step" data-part="db">/);
    assert.match(html, /<g class="part" data-part="api">/);
  });
});

test('no missing local references and nothing fetched from anywhere', () => {
  withMap(arch, (root) => {
    const html = explain(root);
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    const refs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(refs.length >= 2);
    for (const ref of refs) { assert.ok(ref.startsWith('#'), ref); assert.ok(ids.has(ref.slice(1)), ref); }
    for (const m of html.matchAll(/getElementById\('([^']+)'\)/g)) assert.ok(ids.has(m[1]), m[1]);
    assert.doesNotMatch(html, /\bsrc=|url\(|@import|https?:\/\//);
    assert.match(html, /http-equiv="Content-Security-Policy"/);
  });
});

test('excerpts are what the pinned commit holds, not what is on disk', () => {
  withMap(arch, (root) => {
    const sha = git(root, 'rev-parse', 'HEAD').trim();
    fs.writeFileSync(path.join(root, 'db', 'rows.js'), 'export const rows = () => ["uncommitted"];\n');
    const html = explain(root);
    assert.match(html, /committed/);
    assert.doesNotMatch(html, /uncommitted/);
    assert.ok(html.includes(`data-commit="${sha}"`));
    assert.ok(html.includes(`db/rows.js@${sha.slice(0, 7)}:L1`));
  });
});

test('a key in the source is masked in its excerpt', () => {
  withMap(arch, (root) => {
    const html = explain(root);
    assert.match(html, /api\/routes\.js@/);
    assert.ok(!html.includes(FAKE_KEY));
  });
});

test('without git the page is still made, with no excerpts', () => {
  withMap(arch, (root) => {
    const html = explain(root);
    assert.match(html, /<section class="panel"/);
    assert.doesNotMatch(html, /class="source"/);
  }, { commit: false });
});

test('four styles, a theme toggle and print rules', () => {
  withMap(arch, (root) => {
    const html = explain(root);
    for (const s of ['classic', 'blueprint', 'editorial', 'signal']) assert.ok(html.includes(`<option value="${s}">`), s);
    assert.match(html, /id="theme"/);
    assert.match(html, /@media print/);
    assert.match(html, /break-before: page/);
    assert.match(html, /break-inside: avoid/);
  });
});

test('a map with no domains or flows is explained from its tour', () => {
  const { domains, ...plain } = arch;
  withMap(plain, (root) => {
    const html = explain(root);
    assert.match(html, /<h2>How it works<\/h2>/);
  });
});

test('the persisted language is used', () => {
  withMap(arch, (root) => {
    run('build.mjs', root, '--no-claude-md', '--language', 'fr');
    const html = explain(root);
    assert.match(html, /<html lang="fr"/);
    assert.match(html, /En bref/);
    assert.match(html, /Imprimer ou enregistrer en PDF/);
  });
});

test('authored text cannot add markup to the page', () => {
  withMap({ ...arch, project: { name: 'Shop', summary: '</style><script>alert(1)</script>' } }, (root) => {
    assert.ok(!explain(root).includes('<script>alert(1)'));
  });
});

test('the page is written into floorplan/ and reported', () => {
  withMap(arch, (root) => {
    const json = JSON.parse(run('build.mjs', root, '--explainer', '--json'));
    assert.deepEqual(json.wrote, ['floorplan/explainer.html']);
    assert.equal(git(root, 'status', '--porcelain'), '');
  });
});

test('excerpts stay on the commit the map was scanned at, after newer commits', () => {
  withMap(arch, (root) => {
    const sha = git(root, 'rev-parse', 'HEAD').trim();
    fs.writeFileSync(path.join(root, 'db', 'rows.js'), 'export const unrelated = () => "later";\n');
    git(root, 'commit', '-qam', 'later');
    const html = explain(root);
    assert.ok(html.includes(`db/rows.js@${sha.slice(0, 7)}:L1`));
    assert.doesNotMatch(html, /unrelated/);
  });
});

test('a step on a symbol is excerpted from the symbol’s own line', () => {
  withMap(arch, (root) => {
    const file = path.join(root, 'floorplan', 'graph.json');
    const g = JSON.parse(fs.readFileSync(file, 'utf8'));
    g.files.find((f) => f.p === 'api/routes.js').s = [['handler', 'function', 6, 0, '']];
    delete g.domains;
    g.flows = [{ id: 'x', title: 'A symbol', steps: [{ ref: 's:api/routes.js#0' }] }];
    fs.writeFileSync(file, JSON.stringify(g));
    assert.match(explain(root), /api\/routes\.js@[0-9a-f]{7}:L6/);
  });
});

test('a language chosen for the Explainer holds for the next one, whatever the map was built in', () => {
  withMap(arch, (root) => {
    run('build.mjs', root, '--no-claude-md', '--language', 'fr');
    assert.match(explain(root, '--language', 'de'), /<html lang="de"/);
    assert.match(explain(root), /<html lang="de"/);
  });
});

test('--unattended applies to the Explainer: an old show-code/ map is not moved', () => {
  withMap(arch, (root) => {
    fs.renameSync(path.join(root, 'floorplan'), path.join(root, 'show-code'));
    try { run('build.mjs', root, '--explainer', '--unattended', '--json'); } catch {}
    assert.ok(fs.existsSync(path.join(root, 'show-code', 'architecture.json')));
    assert.ok(!fs.existsSync(path.join(root, 'floorplan', 'architecture.json')));
  });
});

test('a settings file is never excerpted, even when the map includes it', () => {
  const root = makeProject({ ...files, 'api/settings.yaml': 'database_password: hunter2unquoted\n' }, { arch: { ...arch, include: ['code', 'config'],
    domains: [{ id: 'd', title: 'D', flows: [{ title: 'Settings', steps: [{ node: 'api/settings.yaml', title: 'Read the settings' }] }] }] } });
  try {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'add', ...Object.keys(files), 'api/settings.yaml');
    git(root, 'commit', '-qm', 'base');
    run('scan.mjs', root);
    run('build.mjs', root, '--no-claude-md');
    const html = explain(root);
    assert.match(html, /Read the settings/);
    assert.doesNotMatch(html, /hunter2unquoted|class="source"/);
  } finally { cleanup(root); }
});

test('--out picks the map that is explained, and where the page goes', () => {
  withMap(arch, (root) => {
    fs.renameSync(path.join(root, 'floorplan'), path.join(root, 'other-map'));
    const json = JSON.parse(run('build.mjs', root, '--explainer', '--out', path.join(root, 'other-map'), '--json'));
    assert.deepEqual(json.wrote, ['other-map/explainer.html']);
    assert.match(fs.readFileSync(path.join(root, 'other-map', 'explainer.html'), 'utf8'), /class="source"/);
    assert.ok(!fs.existsSync(path.join(root, 'floorplan')));
  });
});
