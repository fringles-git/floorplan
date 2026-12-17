// Step 6: the Domain view's data and markup, and the map's language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lib, makeProject, scanAndBuild, readGraph, readJson, cleanup, run, SKILL } from './helpers.mjs';

const i18n = await lib('i18n.mjs');
const { buildAutoTour } = await lib('tour.mjs');

const files = {
  'package.json': JSON.stringify({ name: 'shop', type: 'module', dependencies: { express: '^4' } }),
  'api/routes.js': "import express from 'express';\nimport { rows } from '../db/rows.js';\nconst app = express();\napp.get('/api/orders', (req, res) => res.json(rows()));\n",
  'db/rows.js': 'export const rows = () => [];\n',
};
const node = (id, kind) => ({ id, label: id, kind, summary: 'A part.', paths: [id + '/**'] });
const arch = { project: { name: 'Shop', summary: 'A shop.' }, nodes: [node('api', 'service'), node('db', 'data')] };
const domains = [{ id: 'orders', title: 'Orders', description: 'Taking orders', flows: [{ title: 'See my orders', steps: [
  { node: 'api', title: 'Ask the server', note: 'first' }, { node: 'route:GET /api/orders' }, { node: 'db/rows.js', note: 'last' },
] }] }];

function withMap(a, fn) {
  const root = makeProject(files, { arch: a });
  try { scanAndBuild(root); return fn(root, path.join(root, 'floorplan')); } finally { cleanup(root); }
}
const page = (dir) => fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const config = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));

test('domain steps map back to a part, an endpoint and a file, in the order written', () => {
  withMap({ ...arch, domains }, (root) => {
    const g = readGraph(root);
    assert.equal(g.domains.length, 1);
    assert.deepEqual(g.domains[0].flows[0].steps.map((s) => s.ref), ['n:api', 'r:0', 'f:db/rows.js']);
    assert.deepEqual(g.domains[0].flows[0].steps.map((s) => s.note), ['first', '', 'last']);
  });
});

test('a step that points at nothing stops the build and says where', () => {
  for (const [ref, message] of [['nope', /domains\[0\]\.flows\[0\]\.steps\[0\]\.node "nope"/], ['route:GET /gone', /not an endpoint the scan found/]]) {
    withMap(arch, (root, dir) => {
      fs.writeFileSync(path.join(dir, 'architecture.json'), JSON.stringify({ ...arch, domains: [{ id: 'x', title: 'X', flows: [{ title: 'F', steps: [{ node: ref }] }] }] }));
      assert.throws(() => run('build.mjs', root, '--no-claude-md'), (e) => message.test(String(e.stdout) + String(e.stderr) + e.message));
    });
  }
});

test('Domain view rendering: a toggle, lanes of ordered steps, and a jump back to the structural map', () => {
  withMap({ ...arch, domains }, (root, dir) => {
    const html = page(dir);
    assert.ok(html.includes('/* ui/48-domains.js */'));
    assert.match(html, /\['structural', 'Structural'\], \['domain', 'Domain'\]/);
    assert.match(html, /<ol class="dv-steps">/);
    assert.match(html, /SC\.reveal\(to\)/);
  });
});

test('a map from before domains and languages is unchanged: no new fields, English, no config.json', () => {
  withMap(arch, (root, dir) => {
    const g = readGraph(root);
    assert.ok(!('domains' in g));
    assert.ok(!('language' in g.meta) && !('labels' in g.meta));
    assert.match(page(dir), /<html lang="en">/);
    assert.ok(!fs.existsSync(path.join(dir, 'config.json')));
  });
  assert.match(fs.readFileSync(path.join(SKILL, 'assets', 'ui', '48-domains.js'), 'utf8'), /if \(!domains\.length\) return;/);
});

test('--language fr is remembered for later builds and refreshes, until another is asked for', () => {
  withMap(arch, (root, dir) => {
    run('build.mjs', root, '--no-claude-md', '--language', 'fr');
    assert.deepEqual(config(dir), { language: 'fr' });
    assert.equal(readGraph(root).meta.language, 'fr');
    assert.match(page(dir), /<html lang="fr">/);
    run('build.mjs', root, '--no-claude-md');
    assert.equal(readGraph(root).meta.language, 'fr');
    run('refresh.mjs', root);
    assert.equal(readGraph(root).meta.language, 'fr');
    run('refresh.mjs', root, '--language', 'de');
    assert.equal(config(dir).language, 'de');
    run('build.mjs', root, '--no-claude-md', '--language', 'en');
    assert.equal(config(dir).language, 'en');
    assert.ok(!('labels' in readGraph(root).meta));
  });
});

test('an unknown language is an error and is not saved', () => {
  withMap(arch, (root, dir) => {
    assert.throws(() => run('build.mjs', root, '--no-claude-md', '--language', 'xx'));
    assert.ok(!fs.existsSync(path.join(dir, 'config.json')));
  });
});

test('config.json is kept out of git by the map folder’s own .gitignore', () => {
  withMap(arch, (root, dir) => {
    run('build.mjs', root, '--no-claude-md', '--language', 'fr');
    assert.match(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), /^\*$/m);
  });
});

test('other keys in config.json survive, and a broken one reads as English', () => {
  withMap(arch, (root, dir) => {
    const file = path.join(dir, 'config.json');
    fs.writeFileSync(file, JSON.stringify({ mine: 1 }));
    i18n.resolveLanguage('ja', dir).save();
    assert.deepEqual(config(dir), { mine: 1, language: 'ja' });
    fs.writeFileSync(file, 'not json');
    assert.equal(i18n.resolveLanguage(undefined, dir).lang, 'en');
  });
});

test('UI labels resolve in each language, and fall back to English for a missing key', () => {
  assert.equal(i18n.translator('fr')('Health'), 'Santé');
  assert.equal(i18n.translator('de')('Start here'), 'Hier starten');
  assert.equal(i18n.translator('fr')('A label nobody translated'), 'A label nobody translated');
  assert.equal(i18n.translator('xx')('Health'), 'Health');
  assert.equal(i18n.translator('fr')('constructor'), 'constructor');
  assert.equal(i18n.translator('fr')('It relies on {list}.', { list: 'API' }), 'S’appuie sur API.');
  assert.equal(i18n.normalizeLanguage('fr-CA'), 'fr');
});

test('every language has every label, with the same placeholders', () => {
  const holes = (s) => (s.match(/\{\w+\}/g) || []).sort();
  assert.equal(new Set(i18n.KEYS).size, i18n.KEYS.length);
  for (const [lang, dict] of Object.entries(i18n.LABELS)) for (const key of i18n.KEYS) {
    assert.ok(dict[key], `${lang}: ${key}`);
    assert.deepEqual(holes(dict[key]), holes(key), `${lang}: ${key}`);
  }
});

test('the dictionary covers chrome, Health, Export, Lens, roles and every concept callout', () => {
  for (const k of ['Flows', 'Health', 'Export', 'Semantic Radar', 'Overview', 'Learn', 'Deep Dive', 'Structural', 'Domain']) assert.ok(i18n.KEYS.includes(k), k);
  const src = fs.readFileSync(path.join(SKILL, 'assets', 'ui', '45-concepts.js'), 'utf8');
  const catalog = [...src.matchAll(/^    '?[\w-]+'?: \['([^']+)', '([^']+)'\],$/gm)];
  assert.equal(catalog.length, 8);
  for (const [, title, body] of catalog) assert.ok(i18n.KEYS.includes(title) && i18n.KEYS.includes(body), title);
});

test('the generated tour speaks the map’s language', () => {
  const steps = buildAutoTour({ project: { name: 'Boutique' }, nodes: [{ id: 'web', kind: 'ui', label: 'Site' }, { id: 'db', kind: 'data', label: 'Données' }], files: [], links: [{ a: 'n:web', b: 'n:db', k: 'import' }] }, i18n.translator('fr'));
  assert.equal(steps[0].kicker, 'Le code');
  assert.equal(steps[1].kicker, 'Là où ça commence');
  assert.match(steps[1].note, /S’appuie sur Données\./);
});

test('agents writing descriptions are told the language and to leave existing names alone', () => {
  withMap(arch, (root) => {
    assert.doesNotMatch(run('describe.mjs', root, '--all'), /in French/);
    const out = run('build.mjs', root, '--no-claude-md', '--language', 'fr');
    assert.match(out, /Language: fr\. Write every name.*in French/);
    assert.match(run('describe.mjs', root, '--all'), /in French\. Keep file paths.*never translate or replace them/);
  });
});

test('a shared copy keeps its language, and carries domains only with flows', () => {
  withMap({ ...arch, domains }, (root, dir) => {
    run('build.mjs', root, '--no-claude-md', '--language', 'fr');
    const out = path.join(dir, 'shared.html');
    const share = (include) => {
      execFileSync(process.execPath, [path.join(dir, 'serve.mjs'), '--export', out, '--include', include], { stdio: 'pipe' });
      return fs.readFileSync(out, 'utf8');
    };
    const full = share('flows,notes');
    assert.match(full, /"domains":/);
    assert.match(full, /"language":"fr"/);
    assert.match(full, /<html lang="fr">/);
    assert.doesNotMatch(share('notes'), /"domains":/);
  });
});

test('the Export dialog offers walkthroughs on a map whose only ones are domains or a generated tour', () => {
  const src = fs.readFileSync(path.join(SKILL, 'assets', 'ui', '60-export.js'), 'utf8');
  assert.match(src, /id: 'flows'.*G\.autoTour.*G\.domains/);
});

test('breadcrumb and menu names from the map are left out of label translation', () => {
  const src = fs.readFileSync(path.join(SKILL, 'assets', 'ui', '02-i18n.js'), 'utf8');
  assert.match(src, /closest\('#crumbs button:not\(\[data-root\]\), header \.menu'\)/);
  assert.match(src, /if \(authored\(el\)\) return;/);
  assert.match(src, /if \(!v \|\| authored\(el\)\) continue;/);
  assert.match(fs.readFileSync(path.join(SKILL, 'assets', 'viewer.html'), 'utf8'), /if \(item === 'root'\) b\.dataset\.root = '';/);
});
