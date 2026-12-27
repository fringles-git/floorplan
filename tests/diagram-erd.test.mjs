import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { lib, makeProject, run, scanAndBuild, readGraph, writeJson, cleanup } from './helpers.mjs';

const { writeDiagram } = await lib('diagram.mjs');
const { renderErd } = await lib('diagram-erd.mjs');

const NODES = [{ id: 'db', label: 'Database', kind: 'data', paths: ['db/**'] }, { id: 'web', label: 'Web app', kind: 'ui', paths: ['web/**'] }];
const ARCH = { project: { name: 'Shop', summary: 'A small shop.' }, nodes: NODES };
const FILES = {
  'web/app.js': 'export const page = 1;\n',
  'db/schema.sql': `create table users (id int primary key, email text not null);
create table orders (
  id int primary key,
  user_id int not null references users(id),
  parent_id int references orders(id),
  auth_id uuid unique references auth.users(id)
);
create table settings (name text);
`,
};
const erdOf = (root) => path.join(root, 'floorplan', 'diagram-erd.html');
const graphFile = (root) => path.join(root, 'floorplan', 'graph.json');
function buildErd(root) {
  run('build.mjs', root, '--diagram', 'erd');
  return fs.readFileSync(erdOf(root), 'utf8');
}
function failureOf(fn) {
  try { fn(); } catch (e) { return `${e.stdout || ''}${e.stderr || ''}`; }
  throw new Error('expected the command to fail');
}
function withMap(files, check, arch = ARCH) {
  const root = makeProject(files, { arch });
  try { scanAndBuild(root); check(root); } finally { cleanup(root); }
}
/** A graph with only what the page reads. */
const graphWith = (tables, relations = []) => ({ project: { name: 'Big' }, nodes: [{ id: 'db', label: 'Database' }], files: [{ p: 's.sql', n: 'db' }], dataModel: { tables, relations } });
const simple = (id, cols = [{ n: 'id', t: 'int', pk: 1, l: 1 }]) => ({ id, name: id, f: 's.sql', l: 1, from: 'SQL', cols });

test('tables, columns, keys and cardinality are drawn, and boxes link back to the map', () => withMap(FILES, (root) => {
  const html = buildErd(root);
  assert.match(html, /3 tables · 3 relations · 1 outside table/);
  assert.match(html, /<a href="index\.html#s=db" data-ref="n:db"/);
  assert.ok(html.includes('db/schema.sql:2'), 'a table shows its file and line');
  assert.ok(html.includes('orders.user_id → users.id: many to one<'));
  assert.ok(html.includes('orders.parent_id → orders.id: many to zero or one<'), 'a table that points at itself');
  assert.ok(html.includes('orders.auth_id → auth.users.id: one to zero or one<'));
  assert.match(html, /marker-start="url\(#many\)" marker-end="url\(#one\)"/);
  assert.match(html, /class="table external"/, 'a table declared elsewhere has its own look');
  assert.match(html, /@media print \{[\s\S]*?\.erd \{ width: 100% !important/);
}));

test('two runs on the same map write byte-identical files', () => withMap(FILES, (root) => {
  assert.equal(buildErd(root), buildErd(root));
}));

test('the page makes no request outside the file', () => withMap(FILES, (root) => {
  const html = buildErd(root);
  assert.doesNotMatch(html, /https?:\/\//);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  assert.doesNotMatch(html, /<link[^>]+href=/i);
}));

test('a graph whose data model does not hold together is refused, and the last diagram is kept', () => withMap(FILES, (root) => {
  const good = buildErd(root), graph = readGraph(root);
  for (const [spoil, message] of [
    [(m) => { m.relations[0].to = 'nowhere'; }, /relations\[0\]\.to "nowhere" is not a table/],
    [(m) => { m.relations[0].cols = ['nope']; }, /relations\[0\]\.cols must be columns/],
    [(m) => { m.tables.push(m.tables[1]); }, /is listed twice/],
    [(m) => { m.tables[1].f = 'gone.sql'; }, /"gone\.sql" is not a mapped file/],
  ]) {
    const bad = structuredClone(graph);
    spoil(bad.dataModel);
    writeJson(graphFile(root), bad);
    const said = failureOf(() => run('build.mjs', root, '--diagram', 'erd'));
    assert.match(said, /failed its contract check/);
    assert.match(said, message);
    assert.equal(fs.readFileSync(erdOf(root), 'utf8'), good);
  }
}));

test('a project with no tables says "No data model found" instead of drawing nothing', () => withMap({ 'web/app.js': FILES['web/app.js'], 'db/readme.js': 'export const x = 1;\n' }, (root) => {
  const html = buildErd(root);
  assert.match(html, /No data model found/);
  assert.doesNotMatch(html, /<svg class="mini erd"/);
}));

test('a map made before tables were recorded asks for a new scan, and does not claim there are none', () => withMap(FILES, (root) => {
  const { dataModel, ...old } = readGraph(root);
  writeJson(graphFile(root), old);
  assert.match(failureOf(() => run('build.mjs', root, '--diagram', 'erd')), /run scan\.mjs and build\.mjs again/);
  assert.equal(fs.existsSync(erdOf(root)), false);
}));

test('tables without links, and tables with no columns, are still drawn', () => {
  const html = renderErd(graphWith([simple('a'), simple('b', [])]));
  assert.equal((html.match(/<g class="table"/g) || []).length, 2);
  assert.match(html, /No foreign keys found\./);
});

test('links in a circle are laid out', () => {
  const rel = (from, to) => ({ from, to, cols: ['id'], refs: ['id'], f: 's.sql', l: 1 });
  const html = renderErd(graphWith([simple('a'), simple('b'), simple('c')], [rel('a', 'b'), rel('b', 'c'), rel('c', 'a')]));
  assert.equal((html.match(/class="rel"/g) || []).length, 3);
  assert.doesNotMatch(html, /NaN|undefined/);
});

test('past the caps, the page counts what it leaves out and keeps the key columns', () => {
  const wide = simple('wide', [...Array.from({ length: 20 }, (_, i) => ({ n: `c${i}`, t: 'int', l: 1 })), { n: 'last_key', t: 'int', fk: 1, l: 1 }]);
  const html = renderErd(graphWith([wide, ...Array.from({ length: 61 }, (_, i) => simple(`t${String(i).padStart(2, '0')}`))], [{ from: 'wide', to: 't60', cols: ['last_key'], refs: ['id'], f: 's.sql', l: 1 }]));
  assert.match(html, /2 more tables are not drawn/);
  assert.match(html, />7 more<\/text>/);
  assert.match(html, />last_key<\/text>/);
  assert.match(html, /t60: open Database in the map/, 'a linked table is drawn before unlinked ones');
});

test('names are escaped', () => {
  const html = renderErd(graphWith([simple('<img src=x onerror=1>', [{ n: '"><script>', t: '<b>', l: 1 }])]));
  assert.doesNotMatch(html, /<img src=x|"><script>|<b>&lt;b/);
});

test('a failed write keeps the previous diagram', () => {
  const root = makeProject({}, {});
  try {
    const file = erdOf(root);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'previous diagram');
    assert.throws(() => writeDiagram(file, 'new diagram', { write: () => { throw new Error('disk full'); } }), /disk full/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'previous diagram');
  } finally { cleanup(root); }
});

test('a link that crosses a column of tables runs between its boxes, not behind one', () => {
  const rel = (from, to) => ({ from, to, cols: ['id'], refs: ['id'], f: 's.sql', l: 1 });
  const html = renderErd(graphWith([simple('a'), simple('b'), simple('c')], [rel('a', 'b'), rel('b', 'c'), rel('a', 'c')]));
  const long = /<path class="rel" d="([^"]+)"[^>]*><title>a\.id → c/.exec(html)[1];
  const [, laneY, to] = / (\S+) H(\d+)/.exec(long).map(Number);
  const box = /open Database in the map"><g class="table"><title>b ·[^]*?<rect class="box" x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/.exec(html).slice(1).map(Number);
  assert.equal(to, box[0] + box[2], 'the lane is as wide as the box');
  assert.ok(laneY < box[1] || laneY > box[1] + box[3], `the lane at ${laneY} is outside the box ${box}`);
});

test('many tables that point at one: no link runs behind a box, even when a layer needs several columns', () => {
  const wide = Array.from({ length: 8 }, (_, i) => ({ n: `c${i}`, t: 'int', l: 1 }));
  const many = Array.from({ length: 25 }, (_, i) => simple(`t${String(i).padStart(2, '0')}`, wide));
  const html = renderErd(graphWith([simple('users'), ...many], many.map((t) => ({ from: t.id, to: 'users', cols: ['c3'], refs: ['id'], f: 's.sql', l: 1 }))));
  const boxes = [...html.matchAll(/<rect class="box" x="(\S+)" y="(\S+)" width="(\S+)" height="(\S+)"/g)].map((m) => m.slice(1).map(Number));
  assert.ok(new Set(boxes.map((b) => b[0])).size > 2, 'the tables fill several columns');
  const paths = [...html.matchAll(/<path class="rel" d="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(paths.length, 25);
  for (const d of paths) {
    // sample each piece of the line and look for a box it is inside
    let x = 0, y = 0;
    for (const [, op, rest] of d.matchAll(/([MCH])([^MCH]+)/g)) {
      const v = rest.trim().split(/\s+/).map(Number);
      const p = op === 'C' ? [[x, y], [v[0], v[1]], [v[2], v[3]], [v[4], v[5]]] : [[x, y], [x, y], [v[0], v[1] ?? y], [v[0], v[1] ?? y]];
      if (op !== 'M') for (let s = 0; s <= 40; s++) {
        const t = s / 40, at = (k) => (1 - t) ** 3 * p[0][k] + 3 * (1 - t) ** 2 * t * p[1][k] + 3 * (1 - t) * t * t * p[2][k] + t ** 3 * p[3][k];
        const hit = boxes.find((b) => at(0) > b[0] + 1 && at(0) < b[0] + b[2] - 1 && at(1) > b[1] + 1 && at(1) < b[1] + b[3] - 1);
        assert.equal(hit, undefined, `${d} crosses the box at ${hit}`);
      }
      [x, y] = p[3];
    }
  }
});
