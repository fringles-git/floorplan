import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkGraph } from '../skills/floorplan/scripts/lib/graph-check.mjs';
import { makeProject, scanAndBuild, readGraph, run, cleanup } from './helpers.mjs';

const ARCH = {
  project: { name: 'Shop' },
  nodes: [
    { id: 'web', label: 'Web app', kind: 'ui', paths: ['web/**'] },
    { id: 'api', label: 'API', kind: 'service', paths: ['api/**'] },
  ],
  edges: [],
  flows: [{ id: 'checkout', title: 'Checkout', steps: [{ node: 'web' }, { node: 'api' }] }],
  tour: [{ node: 'web', title: 'Start', note: 'Where users land' }, { node: 'api', title: 'Then', note: 'Where orders go' }],
};

function builtGraph() {
  const root = makeProject({
    'web/src/app.ts': 'export function App() { return null; }\n',
    'api/src/server.ts': 'export function listOrders() { return []; }\n',
  }, { arch: ARCH });
  scanAndBuild(root);
  const graph = readGraph(root);
  cleanup(root);
  return graph;
}

test('a graph the build made satisfies its contract', () => {
  assert.deepEqual(checkGraph(builtGraph()), []);
});

test('a dangling link names the endpoint that does not exist', () => {
  const g = builtGraph();
  g.links.push({ a: 'n:api', b: 'n:ghost', k: 'import', w: 1 });
  const problems = checkGraph(g);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /links\[\d+\]\.b "n:ghost" does not resolve/);
});

test('a link with an unknown edge kind is reported', () => {
  const g = builtGraph();
  g.links.push({ a: 'n:web', b: 'n:api', k: 'telepathy', w: 1 });
  assert.match(checkGraph(g).join('\n'), /telepathy" is not an edge kind/);
});

test('a missing required field is reported with its node', () => {
  const g = builtGraph();
  delete g.nodes.find((n) => n.id === 'api').label;
  assert.match(checkGraph(g).join('\n'), /nodes\[\d+\] \("api"\)\.label is required/);
});

test('a flow or tour step that points nowhere is reported', () => {
  const g = builtGraph();
  g.flows[0].steps[1].ref = 'r:99';
  g.tour[0].ref = 'f:missing/file.ts';
  const text = checkGraph(g).join('\n');
  assert.match(text, /flows\[0\]\.steps\[1\]\.ref "r:99" does not resolve/);
  assert.match(text, /tour\[0\]\.ref "f:missing\/file\.ts" does not resolve/);
});

test('a parent that does not exist is reported', () => {
  const g = builtGraph();
  g.nodes.find((n) => n.id === 'web').parent = 'nowhere';
  assert.match(checkGraph(g).join('\n'), /parent "nowhere" does not exist/);
});

test('health counts that disagree with the issues are reported', () => {
  const g = builtGraph();
  g.health = { summary: { high: 1, medium: 0, low: 0 }, issues: [] };
  assert.match(checkGraph(g).join('\n'), /health\.summary\.high is 1 but 0 issues/);
  g.health = { summary: { high: 0, medium: 0, low: 0 }, issues: [{ id: 'x', kind: 'k', severity: 'urgent' }] };
  assert.match(checkGraph(g).join('\n'), /severity "urgent" is not high, medium or low/);
});

test('a diff overlay that names an unknown node is reported', () => {
  const g = builtGraph();
  g.diffOverlay = { changedFiles: ['api/src/server.ts'], impactedNodes: [{ id: 'f:api/src/server.ts', depth: 0 }, { id: 'f:gone.ts', depth: 1 }] };
  const problems = checkGraph(g);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /impactedNodes\[1\]\.id "f:gone\.ts" does not resolve/);
});

test('a build that fails validation keeps the last good map on disk', () => {
  const root = makeProject({
    'web/src/app.ts': 'export function App() { return null; }\n',
    'api/src/server.ts': 'export function listOrders() { return []; }\n',
  }, { arch: ARCH });
  scanAndBuild(root);
  const dir = path.join(root, 'floorplan');
  const before = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const graphBefore = fs.readFileSync(path.join(dir, 'graph.json'), 'utf8');
  // a tour stop naming a node that is not there is caught by build.mjs before anything is written
  const arch = JSON.parse(fs.readFileSync(path.join(dir, 'architecture.json'), 'utf8'));
  arch.tour = [{ node: 'nope', title: 'Lost', note: 'gone' }, { node: 'api', title: 'Then', note: 'x' }];
  fs.writeFileSync(path.join(dir, 'architecture.json'), JSON.stringify(arch));
  assert.throws(() => run('build.mjs', root, '--no-claude-md'));
  assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), before);
  assert.equal(fs.readFileSync(path.join(dir, 'graph.json'), 'utf8'), graphBefore);
  cleanup(root);
});

test('a custom flow with a symbol step builds, and its map passes the check', () => {
  const root = makeProject({
    'web/src/app.ts': 'export function App() { return null; }\n',
    'api/src/orders.ts': 'export function listOrders() { return []; }\nexport function cancelOrder() { return null; }\n',
  }, { arch: ARCH });
  try {
    run('scan.mjs', root);
    // a custom flow saved from the map (custom-flows.json), with a step on a symbol
    fs.writeFileSync(path.join(root, 'floorplan', 'custom-flows.json'), JSON.stringify({ flows: [{ id: 'cancel', title: 'Cancel', steps: [{ ref: 'n:web' }, { ref: 'sym:api/src/orders.ts#cancelOrder' }] }] }));
    run('build.mjs', root, '--no-claude-md');
    const g = readGraph(root);
    assert.equal(g.flows.find((f) => f.id === 'cancel').steps[1].ref, 's:api/src/orders.ts#1');
    assert.deepEqual(checkGraph(g), []);
    g.flows[0].steps[1].ref = 's:api/src/orders.ts#9';
    assert.match(checkGraph(g).join('\n'), /does not resolve/);
  } finally { cleanup(root); }
});

test('a blueprint keeps 40 issues of a kind but counts all of them: that is valid', () => {
  const g = builtGraph();
  const issues = Array.from({ length: 40 }, (_, i) => ({ id: `q${i}`, kind: 'question', severity: 'medium' }));
  g.health = { review: true, summary: { high: 0, medium: 41, low: 0 }, issues };
  assert.deepEqual(checkGraph(g), []);
  delete g.health.review;
  assert.match(checkGraph(g).join('\n'), /health\.summary\.medium is 41 but 40 issues/);
});
