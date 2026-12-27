import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { lib, makeProject, run, scanAndBuild, readGraph, writeJson, cleanup, SKILL } from './helpers.mjs';

const { writeDiagram } = await lib('diagram.mjs');
const { renderArchitecture } = await lib('diagram-architecture.mjs');

const ARCH = {
  project: { name: 'Shop', summary: 'A small shop.' },
  nodes: [
    { id: 'web', label: 'Web app', kind: 'ui', paths: ['web/**'] },
    { id: 'api', label: 'Orders API', kind: 'service', paths: ['api/**'] },
    { id: 'mail', label: 'Mailer', kind: 'worker', paths: ['mail/**'] },
    { id: 'db', label: 'Store', kind: 'data', paths: ['db/**'] },
  ],
  // the web app must not reach the store directly: web/app.js does, so the diagram shows one violation
  layerRules: { layers: { ui: ['web/**'], data: ['db/**'] }, rules: [{ from: 'ui', disallow: ['data'], reason: 'UI goes through the API' }] },
};

const FILES = {
  'web/app.js': "import { list } from '../api/orders.js';\nimport { save } from '../db/store.js';\nexport const page = () => list() && save();\n",
  'api/orders.js': "const app = require('express')();\nimport { send } from '../mail/send.js';\nexport function list() { return []; }\napp.get('/orders', (req, res) => res.json(list()));\nexport const again = () => send();\n",
  'mail/send.js': "import { list } from '../api/orders.js';\nexport function send() { return list(); }\n",
  'db/store.js': 'export function save() { return 1; }\n',
};

const diagramOf = (root) => path.join(root, 'floorplan', 'diagram-architecture.html');

function buildDiagram(root) {
  run('build.mjs', root, '--diagram', 'architecture');
  return fs.readFileSync(diagramOf(root), 'utf8');
}

function failureOf(fn) {
  try { fn(); } catch (e) { return `${e.stdout || ''}${e.stderr || ''}${e.output ? e.output.join('') : ''}`; }
  throw new Error('expected the command to fail');
}

test('the architecture diagram draws the parts, their endpoints and the findings, linked back to the map', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const html = buildDiagram(root);
    assert.match(html, /<svg class="mini"/);
    for (const label of ['Web app', 'Orders API', 'Mailer', 'Store']) assert.ok(html.includes(label), label);
    assert.ok(html.includes('href="index.html#s=api"'), 'a box links to its part in the map');
    assert.ok(html.includes('GET /orders'), 'the endpoint is listed under its part');
    assert.ok(html.includes('Layer rule violations') && html.includes('UI goes through the API'), 'the layer rule is reported');
    assert.ok(html.includes('class="edge violation'), 'the forbidden dependency is drawn as a violation');
  } finally { cleanup(root); }
});

test('two runs on the same map write byte-identical files', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const first = buildDiagram(root);
    const second = buildDiagram(root);
    assert.equal(second, first);
  } finally { cleanup(root); }
});

test('a map that fails the graph contract is refused, and the last diagram is kept', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const good = buildDiagram(root);
    const graph = readGraph(root);
    graph.links.push({ k: 'import', a: 'n:nowhere', b: 'n:web' });
    writeJson(path.join(root, 'floorplan', 'graph.json'), graph);
    const message = failureOf(() => run('build.mjs', root, '--diagram', 'architecture'));
    assert.match(message, /failed its contract check/);
    assert.equal(fs.readFileSync(diagramOf(root), 'utf8'), good);
  } finally { cleanup(root); }
});

test('the diagram makes no request outside the file', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const html = buildDiagram(root);
    assert.doesNotMatch(html, /https?:\/\//);
    assert.doesNotMatch(html, /<script[^>]+src=/i);
    assert.doesNotMatch(html, /<link[^>]+href=/i);
  } finally { cleanup(root); }
});

test('a dependency cycle is marked on its edges and boxes', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const html = buildDiagram(root);
    assert.match(html, /class="edge cycle"|class="edge [^"]* cycle"/, 'the cycle edge is drawn as a cycle');
    assert.match(html, /<tspan class="badge">cycle<\/tspan>/, 'the box says it is in a cycle');
  } finally { cleanup(root); }
});

test('a coupling hub is marked as a hub', () => {
  // hub imports five leaves and five users import it: both sides at the hotspot threshold of 5
  const nodes = [{ id: 'hub', label: 'Hub', kind: 'library', paths: ['hub/**'] }];
  const files = {};
  const hubImports = [];
  for (let i = 0; i < 5; i++) {
    hubImports.push(`import '../leaf${i}/index.js';\n`);
    nodes.push({ id: `leaf${i}`, label: `Leaf ${i}`, kind: 'library', paths: [`leaf${i}/**`] });
    files[`leaf${i}/index.js`] = 'export const y = 1;\n';
    nodes.push({ id: `user${i}`, label: `User ${i}`, kind: 'service', paths: [`user${i}/**`] });
    files[`user${i}/index.js`] = "import '../hub/index.js';\n";
  }
  files['hub/index.js'] = hubImports.join('') + 'export const x = 1;\n';
  const root = makeProject(files, { arch: { project: { name: 'Hubs' }, nodes } });
  try {
    scanAndBuild(root);
    const html = buildDiagram(root);
    assert.match(html, /class="part hub"/, 'the hub box is marked');
  } finally { cleanup(root); }
});

test('an empty graph and a graph with no endpoints still draw a page', () => {
  const empty = renderArchitecture({ schema: 'floorplan/graph@1', nodes: [], files: [], links: [], routes: [] });
  assert.match(empty, /No top-level parts in this map yet\./);
  assert.match(empty, /No endpoints found in this map\./);
  assert.match(empty, /0 parts · 0 dependencies · 0 endpoints/);
  assert.doesNotMatch(empty, /https?:\/\//);

  const root = makeProject({ 'lib/util.js': 'export const a = 1;\n' }, { arch: { project: { name: 'Plain' }, nodes: [{ id: 'lib', label: 'Lib', kind: 'library', paths: ['lib/**'] }] } });
  try {
    scanAndBuild(root);
    const html = buildDiagram(root);
    assert.match(html, /No endpoints found in this map\./);
    assert.match(html, /<svg class="mini"/);
  } finally { cleanup(root); }
});

test('a failed write keeps the previous diagram', () => {
  const root = makeProject({}, {});
  try {
    const file = path.join(root, 'floorplan', 'diagram-architecture.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'previous diagram');
    assert.throws(() => writeDiagram(file, 'new diagram', { write: () => { throw new Error('disk full'); } }), /disk full/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'previous diagram');
  } finally { cleanup(root); }
});

test('an unknown type lists the available types, and a type not built yet is refused', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const unknown = failureOf(() => run('build.mjs', root, '--diagram', 'pie'));
    assert.match(unknown, /unknown diagram "pie"/);
    assert.match(unknown, /architecture \(done\)/);
    assert.match(unknown, /sequence \(done\)/);
    assert.match(unknown, /erd \(done\)/);
    const planned = failureOf(() => run('build.mjs', root, '--diagram', 'workflow'));
    assert.match(planned, /not built yet/);
    assert.equal(fs.existsSync(path.join(root, 'floorplan', 'diagram-pie.html')), false);
  } finally { cleanup(root); }
});

test('edges carry an arrowhead defined inside the file, with no external reference', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const html = buildDiagram(root);
    assert.match(html, /<marker id="arrow"[^>]*>/);
    assert.ok(html.includes('marker-end="url(#arrow)"'), 'edges point at the local marker');
    assert.doesNotMatch(html, /url\((?!#)/, 'no url() to anything but a local fragment');
  } finally { cleanup(root); }
});

test('the style picker offers the same styles as the map, Signal by default', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const html = buildDiagram(root);
    const mapSource = fs.readFileSync(path.join(SKILL, 'assets', 'ui', '52-map-tools.js'), 'utf8');
    const mapStyles = /const STYLE_NAMES = \[([^\]]+)\]/.exec(mapSource)[1].match(/'([a-z]+)'/g).map((x) => x.slice(1, -1));
    const block = html.slice(html.indexOf('<select id="style"'), html.indexOf('</select>', html.indexOf('<select id="style"')));
    const picker = [...block.matchAll(/value="([a-z]+)"/g)].map((m) => m[1]);
    assert.deepEqual([...picker].sort(), [...mapStyles].sort());
    assert.match(html, /<html lang="en" data-style="signal"/);
    assert.ok(html.includes('const styles = ["signal","classic"];'), 'the script validates against the same two styles');
    assert.doesNotMatch(html, /floorplan:explainer-/, 'the diagram keeps its own saved style');
  } finally { cleanup(root); }
});

test('a findings list longer than its cap says how many more there are', () => {
  const cycles = Array.from({ length: 45 }, (_, i) => ({ kind: 'file-cycle', title: `Cycle ${i}`, detail: `detail ${i}` }));
  const html = renderArchitecture({ schema: 'floorplan/graph@1', nodes: [], files: [], links: [], routes: [], health: { architecture: { cycles, hotspots: [], violations: [] } } });
  assert.ok(html.includes('<li>5 more</li>'), 'the list says 5 more');
  assert.equal((html.match(/Cycle \d+/g) || []).length, 40, 'only the first 40 are drawn');
});
