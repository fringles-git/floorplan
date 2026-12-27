import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { lib, makeProject, run, scanAndBuild, readGraph, writeJson, cleanup } from './helpers.mjs';

const { writeDiagram } = await lib('diagram.mjs');

const NODES = [
  { id: 'web', label: 'Web app', kind: 'ui', paths: ['web/**'] },
  { id: 'api', label: 'Orders API', kind: 'service', paths: ['api/**'] },
  { id: 'mail', label: 'Mailer', kind: 'worker', paths: ['mail/**'] },
  { id: 'db', label: 'Store', kind: 'data', paths: ['db/**'] },
];

const FILES = {
  'web/app.js': "import { list } from '../api/orders.js';\nexport const page = () => list();\n",
  'api/orders.js': "import { send } from '../mail/send.js';\nimport { save } from '../db/store.js';\nexport function list() { return []; }\nexport const place = () => save() && send();\n",
  'mail/send.js': 'export function send() { return 1; }\n',
  'db/store.js': 'export function save() { return 1; }\n',
};

const FLOWS = {
  flows: [
    { id: 'order', title: 'Place an order', steps: [{ node: 'web' }, { node: 'api', note: 'validates the cart' }, { node: 'db' }, { node: 'mail' }] },
    { id: 'browse', title: 'Browse orders', steps: [{ node: 'web' }, { node: 'api' }] },
  ],
  domains: [{ id: 'shop', title: 'Shop', flows: [{ title: 'Quick look', steps: [{ node: 'web' }] }] }],
};

const ARCH = { project: { name: 'Shop', summary: 'A small shop.' }, nodes: NODES, ...FLOWS };
const sequenceOf = (root) => path.join(root, 'floorplan', 'diagram-sequence.html');

function buildSequence(root) {
  run('build.mjs', root, '--diagram', 'sequence');
  return fs.readFileSync(sequenceOf(root), 'utf8');
}

function failureOf(fn) {
  try { fn(); } catch (e) { return `${e.stdout || ''}${e.stderr || ''}${e.output ? e.output.join('') : ''}`; }
  throw new Error('expected the command to fail');
}

test('a fixture with two flows renders each flow with its steps, arrows and lifelines', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const html = buildSequence(root);
    assert.ok(html.includes('Place an order') && html.includes('Browse orders'), 'both flows are titled');
    assert.ok(html.includes('Quick look'), 'the domain flow is drawn too');
    assert.match(html, /marker-end="url\(#arrow-0\)"/, 'arrows point at the marker, with arrowheads');
    assert.ok(html.includes('href="index.html#s=api"'), 'a lifeline links back to its part in the map');
    assert.ok(html.includes('validates the cart'), 'a step note is shown');
    assert.match(html, /@media print \{[\s\S]*?\.seq \{ width: 100% !important/, 'print scales every flow to the page width, so none is clipped');
    assert.match(html, /<svg class="mini seq" style="width:\d+px"/, 'each flow has its fixed width, so a wide one scrolls instead of shrinking');
    assert.ok(html.includes('2. Orders API') || html.includes('2. Store'), 'steps are numbered in order');
  } finally { cleanup(root); }
});

test('two runs on the same map write byte-identical files', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const first = buildSequence(root);
    assert.equal(buildSequence(root), first);
  } finally { cleanup(root); }
});

test('a flow step that no longer resolves is refused, and the last diagram is kept', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const good = buildSequence(root);
    const graph = readGraph(root);
    graph.flows[0].steps[0].ref = 'n:nowhere';
    writeJson(path.join(root, 'floorplan', 'graph.json'), graph);
    const message = failureOf(() => run('build.mjs', root, '--diagram', 'sequence'));
    assert.match(message, /failed its contract check/);
    assert.equal(fs.readFileSync(sequenceOf(root), 'utf8'), good);
  } finally { cleanup(root); }
});

test('the page makes no request outside the file', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const html = buildSequence(root);
    assert.doesNotMatch(html, /https?:\/\//);
    assert.doesNotMatch(html, /<script[^>]+src=/i);
    assert.doesNotMatch(html, /<link[^>]+href=/i);
  } finally { cleanup(root); }
});

test('a map with no flows says so and says how to add one', () => {
  const root = makeProject(FILES, { arch: { project: { name: 'Plain' }, nodes: NODES } });
  try {
    scanAndBuild(root);
    const html = buildSequence(root);
    assert.match(html, /No flows in this map yet\./);
    assert.match(html, /under "flows"/);
  } finally { cleanup(root); }
});

test('a one-step flow is drawn as a single lifeline with no arrow', () => {
  const root = makeProject(FILES, { arch: { project: { name: 'Solo' }, nodes: NODES, domains: [{ id: 'shop', title: 'Shop', flows: [{ title: 'Quick look', steps: [{ node: 'web' }] }] }] } });
  try {
    scanAndBuild(root);
    const html = buildSequence(root);
    assert.ok(html.includes('Quick look'));
    assert.match(html, /This flow has one step, so there is no arrow to draw\./);
    assert.doesNotMatch(html, /class="msg/);
  } finally { cleanup(root); }
});

test('more flows than the cap end with an "N more" line', () => {
  const flows = Array.from({ length: 13 }, (_, i) => ({ id: `f${i}`, title: `Flow ${i}`, steps: [{ node: 'web' }, { node: 'api' }] }));
  const root = makeProject(FILES, { arch: { project: { name: 'Many' }, nodes: NODES, flows } });
  try {
    scanAndBuild(root);
    const html = buildSequence(root);
    assert.match(html, /1 more flow is not drawn/);
    assert.equal((html.match(/<section class="flow"/g) || []).length, 12);
  } finally { cleanup(root); }
});

test('a long part label is clipped inside its lifeline', () => {
  const long = 'x'.repeat(200);
  const nodes = [{ id: 'web', label: long, kind: 'ui', paths: ['web/**'] }, NODES[1]];
  const root = makeProject(FILES, { arch: { project: { name: 'Long' }, nodes, flows: [{ id: 'a', title: 'A', steps: [{ node: 'web' }, { node: 'api' }] }] } });
  try {
    scanAndBuild(root);
    const html = buildSequence(root);
    assert.doesNotMatch(html, /<text[^>]*>x{60,}<\/text>/, 'no lifeline text carries the whole label');
  } finally { cleanup(root); }
});

test('a failed write keeps the previous diagram', () => {
  const root = makeProject({}, {});
  try {
    const file = path.join(root, 'floorplan', 'diagram-sequence.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'previous diagram');
    assert.throws(() => writeDiagram(file, 'new diagram', { write: () => { throw new Error('disk full'); } }), /disk full/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'previous diagram');
  } finally { cleanup(root); }
});

test('a type that is not built yet says so and writes nothing', () => {
  const root = makeProject(FILES, { arch: ARCH });
  try {
    scanAndBuild(root);
    const planned = failureOf(() => run('build.mjs', root, '--diagram', 'workflow'));
    assert.match(planned, /the workflow diagram is not built yet/);
    assert.equal(fs.existsSync(path.join(root, 'floorplan', 'diagram-workflow.html')), false);
  } finally { cleanup(root); }
});
