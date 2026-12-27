// "How does this reach…?": the shortest chain between two things anywhere on the map, in the direction of the arrows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { makeProject, scanAndBuild, readGraph, cleanup, SKILL, timedMs } from './helpers.mjs';

const viewer = fs.readFileSync(path.join(SKILL, 'assets', 'viewer.html'), 'utf8');
const source = viewer.slice(viewer.indexOf('/** The shortest chain of connections'), viewer.indexOf("sInput.addEventListener('input', runSearch);"));
const query = (G) => { const box = { window: {}, globalThis: {} }; box.globalThis = box; vm.runInNewContext(fs.readFileSync(path.join(SKILL, 'assets', 'graph-query.js'), 'utf8') + '\n;this.make = typeof createGraphQuery === "function" ? createGraphQuery : (globalThis.createGraphQuery || window.createGraphQuery);', box); return box.make(G); };

/** What picking a destination does: { title, steps, toast, reveal } */
function reach(G, from, to) {
  const seen = {}, Q = query(G);
  const names = (id) => ({ name: id });
  const chain = (id) => { const out = []; let x = id; const f = id.startsWith('f:') && G.files.find((y) => 'f:' + y.p === id); if (f) { out.push(id); x = 'n:' + f.n; } for (let n = G.nodes.find((y) => 'n:' + y.id === x); n; n = G.nodes.find((y) => y.id === n.parent)) out.push('n:' + n.id); return out; };
  const box = { G, Q, info: names, chain, technical: () => true, KIND_TECH: { import: 'Imports', http: 'HTTP' }, KIND_PLAIN: {}, toast: (t) => { seen.toast = t; }, reveal: (x) => { seen.reveal = x; }, playFlow: (f) => { seen.title = f.title; seen.steps = f.steps.map((s) => `${s.ref} ${s.note}`); } };
  vm.runInNewContext(`${source}\n;showReach(${JSON.stringify(from)}, ${JSON.stringify(to)})`, box);
  return JSON.parse(JSON.stringify(seen));
}

test('a chain across the project is found from boxes, files and endpoints, and never made up', () => {
  const root = makeProject({
    'web/package.json': '{"name":"web"}', 'web/app.js': "import { save } from './api.js';\nsave();\n", 'web/api.js': "export const save = () => fetch('/api/orders', { method: 'POST' });\n",
    'server/package.json': '{"dependencies":{"express":"4"}}', 'server/routes.js': "const express = require('express');\nconst db = require('./db');\nconst app = express();\napp.post('/api/orders', (req, res) => db.add());\n", 'server/db.js': 'exports.add = () => 1;\n',
    'alone/x.js': 'export const x = 1;\n',
  }, { arch: { project: { name: 'P', summary: 'x' }, nodes: ['web', 'server', 'alone'].map((id) => ({ id, label: id, kind: 'service', summary: 'x', paths: [`${id}/**`] })) } });
  try {
    scanAndBuild(root);
    const G = readGraph(root);
    const all = reach(G, 'f:web/app.js', 'f:server/db.js');
    assert.deepEqual(all.steps, ['f:web/app.js Imports', 'f:web/api.js Calls POST /api/orders', 'f:server/routes.js Imports', 'f:server/db.js Arrives here']);
    assert.equal(all.toast, undefined);
    assert.equal(reach(G, 'n:web', 'n:server').steps.length, 2, 'the shortest way between two boxes');
    assert.equal(reach(G, 'r:0', 'f:server/db.js').steps.length, 2, 'from an endpoint: the file that answers it');
    const back = reach(G, 'f:server/db.js', 'f:web/app.js');
    assert.match(back.toast, /doesn’t lead to/);
    assert.equal(back.title, 'f:web/app.js to f:server/db.js');
    assert.deepEqual(reach(G, 'n:alone', 'n:web'), { toast: 'Nothing on the map connects n:alone and n:web' });
    assert.equal(reach(G, 'n:web', 'f:web/api.js').steps, undefined, 'one inside the other');
  } finally { cleanup(root); }
});

test('the way across a very long chain is found quickly', () => {
  const n = 60000, files = Array.from({ length: n }, (_, i) => ({ p: `a/${i}.js`, n: 'a', name: `${i}`, d: '' }));
  const Q = query({ project: { name: 'P' }, nodes: [{ id: 'a', label: 'A' }], files, routes: [], links: files.slice(1).map((f, i) => ({ a: `f:a/${i}.js`, b: `f:${f.p}`, k: 'import' })) });
  let got; const ms = timedMs(() => { got = Q.path('f:a/0.js', `f:a/${n - 1}.js`); });
  assert.ok(got.found && ms < 3000, `${Math.round(ms)} ms`);
});

test('the details panel offers it too, for keyboards and phones', () => {
  assert.match(viewer, /data-reach="\$\{hk\(item\)\}"/);
  assert.match(viewer, /\[data-reach\]'\)\?\.addEventListener\('click', \(ev\) => openPalette\(\{ from: ev\.currentTarget\.dataset\.reach \}\)\)/);
});

test('the panel divider can be moved from the keyboard and says its width', () => {
  assert.match(viewer, /<div id="panel-resize" role="separator" tabindex="0" aria-orientation="vertical" aria-label="[^"]+" aria-controls="panel"/);
  assert.match(viewer, /#panel-resize:focus-visible::after/);
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) assert.ok(viewer.includes(`${key}: `), key);
});
