import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { lib, makeProject, run, readGraph, cleanup } from './helpers.mjs';

const { analyzeArchitecture } = await lib('architecture.mjs');

function graphFor(paths) {
  const nodes = paths.map((id) => ({ id, label: id.toUpperCase(), kind: id === 'ui' ? 'ui' : id === 'data' ? 'data' : 'library' }));
  const files = paths.map((id) => ({ p: `${id}/index.ts`, n: id }));
  return { nodes, files, links: [] };
}

test('Tarjan reports a three-node import/HTTP cycle at file and module levels', () => {
  const graph = graphFor(['a', 'b', 'c']);
  const result = analyzeArchitecture(graph, { edges: [
    { from: 'a/index.ts', to: 'b/index.ts', line: 2 },
    { from: 'b/index.ts', to: 'c/index.ts', line: 4 },
  ], http: [
    { from: 'c/index.ts', to: 'a/index.ts', line: 9 },
  ] }, {});

  assert.deepEqual(result.cycles.map((cycle) => cycle.kind), ['file-cycle', 'module-cycle']);
  assert.deepEqual(result.cycles[0].members, ['f:a/index.ts', 'f:b/index.ts', 'f:c/index.ts']);
  assert.deepEqual(result.cycles[0].locations.map((location) => location.line), [2, 4, 9]);
  assert.deepEqual(result.cycles[1].members, ['n:a', 'n:b', 'n:c']);
});

test('coupling hotspots use Archify hub thresholds and rank by total degree', () => {
  const ids = ['core', ...Array.from({ length: 10 }, (_, i) => `caller${i}`),
    ...Array.from({ length: 8 }, (_, i) => `other${i}`),
    ...Array.from({ length: 5 }, (_, i) => `outside${i}`),
    ...Array.from({ length: 5 }, (_, i) => `target${i}`)];
  const graph = graphFor(ids);
  const edges = [
    ...Array.from({ length: 10 }, (_, i) => ({ from: `caller${i}/index.ts`, to: 'core/index.ts', line: i + 1 })),
    { from: 'caller0/index.ts', to: 'core/index.ts', line: 40 },
    ...Array.from({ length: 5 }, (_, i) => ({ from: `outside${i}/index.ts`, to: 'caller0/index.ts', line: i + 50 })),
    ...Array.from({ length: 8 }, (_, i) => ({ from: 'core/index.ts', to: `other${i}/index.ts`, line: i + 60 })),
    ...Array.from({ length: 5 }, (_, i) => ({ from: 'caller0/index.ts', to: `target${i}/index.ts`, line: i + 70 })),
  ];
  const result = analyzeArchitecture(graph, { edges }, {});

  assert.equal(result.hotspots[0].id, 'n:core');
  assert.equal(result.hotspots[0].fanIn, 10);
  assert.equal(result.hotspots[0].fanOut, 8);
  assert.equal(result.hotspots[0].instability, 0.444);
  assert.equal(result.hotspots[1].id, 'n:caller0');
  assert.equal(result.hotspots[1].fanIn, 5);
  assert.equal(result.hotspots[1].fanOut, 6);
  assert.equal(result.hotspots[1].instability, 0.545);
  assert.deepEqual(result.thresholds, { fanIn: 5, fanOut: 5 });
  assert.ok(!result.hotspots.some((item) => item.id === 'n:caller1'), 'fan-out alone does not qualify as a hub');
});

test('a configured layer rule reports an exact import file and line', () => {
  const graph = graphFor(['ui', 'data']);
  const result = analyzeArchitecture(graph, { edges: [
    { from: 'ui/index.ts', to: 'data/index.ts', line: 14 },
  ] }, { layerRules: [{ from: 'ui', to: 'data' }] });

  assert.equal(result.violations.length, 1);
  assert.deepEqual(result.violations[0].locations, [{ file: 'ui/index.ts', line: 14, target: 'data/index.ts', kind: 'import' }]);
  assert.match(result.violations[0].fix, /ui\/index\.ts:14 -> data\/index\.ts/);
});

test('Archify-style layer globs group boundary evidence and enforce allow lists', () => {
  const graph = graphFor(['ui', 'data', 'shared']);
  graph.files.push({ p: 'ui/other.ts', n: 'ui' }, { p: 'data/query.ts', n: 'data' });
  const result = analyzeArchitecture(graph, { edges: [
    { from: 'ui/index.ts', to: 'data/index.ts', line: 3 },
    { from: 'ui/other.ts', to: 'data/query.ts', line: 8 },
    { from: 'ui/index.ts', to: 'shared/index.ts', line: 12 },
  ] }, {
    layerRules: {
      layers: { ui: ['ui/**'], data: ['data/**'], shared: ['shared/**'] },
      rules: [{ from: 'ui', allow: ['shared'], reason: 'UI uses only shared contracts' }],
    },
  });

  assert.equal(result.violations.length, 1);
  assert.deepEqual(result.violations[0].locations.map(({ file, line, target }) => [file, line, target]), [
    ['ui/index.ts', 3, 'data/index.ts'],
    ['ui/other.ts', 8, 'data/query.ts'],
  ]);
  assert.match(result.violations[0].detail, /UI uses only shared contracts/);
});

test('build adds architecture findings to Health and keeps diagnostic content value-free', () => {
  const root = makeProject({
    'ui/index.ts': `import { query } from '../data/index.js';\nexport const load = query;\n`,
    'data/index.ts': `export const query = () => [];\n`,
  }, { arch: {
    project: { name: 'Architecture fixture', summary: 'A small fixture.' },
    nodes: [
      { id: 'ui', label: 'Website', kind: 'ui', summary: 'The website.', paths: ['ui/**'] },
      { id: 'data', label: 'Data', kind: 'data', summary: 'The data layer.', paths: ['data/**'] },
    ],
    layerRules: {
      layers: { ui: ['ui/**'], data: ['data/**'] },
      rules: [{ from: 'ui', disallow: ['data'] }],
    },
  } });
  try {
    run('scan.mjs', root);
    run('build.mjs', root, '--no-claude-md');
    const graph = readGraph(root);
    assert.equal(graph.health.architecture.violations.length, 1);
    assert.equal(graph.health.architecture.violations[0].locations[0].line, 1);
    assert.equal(graph.health.architecture.violations[0].locations[0].file, 'ui/index.ts');
    assert.match(fs.readFileSync(path.join(root, 'floorplan/index.html'), 'utf8'), /Architecture/);
  } finally {
    cleanup(root);
  }
});
test('a reference forbidden by two layer rules is reported once, under the first', () => {
  const graph = { files: [{ p: 'ui/a.js', n: 'ui' }, { p: 'data/b.js', n: 'data' }], nodes: [{ id: 'ui' }, { id: 'data' }] };
  const scan = { edges: [{ from: 'ui/a.js', to: 'data/b.js', line: 3 }] };
  const { violations } = analyzeArchitecture(graph, scan, { layerRules: {
    layers: { ui: ['ui/**'], data: ['data/**'] },
    rules: [{ from: 'ui', disallow: ['data'], reason: 'first' }, { from: 'ui', allow: [] }],
  } });
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 0);
});

test('an import below the first line is referenced by its own line number', async () => {
  const { extract } = await import('../skills/floorplan/scripts/lib/extract.mjs');
  const src = "import { a } from './a';\nimport { b } from './b';\nimport './c';\n\nimport d from './d';\n";
  const lines = Object.fromEntries(extract(src, "typescript", "x.ts").imports.map((i) => [i.spec, i.line]));
  assert.deepEqual(lines, { "./a": 1, "./b": 2, "./c": 3, "./d": 5 });
});

test('a secret in a layer rule\'s reason is masked before the finding is written', async () => {
  const fs = (await import('node:fs')).default, path = (await import('node:path')).default;
  const { makeProject, scanAndBuild, cleanup } = await import('./helpers.mjs');
  const token = ['sk', 'live', 'a1B2c3D4e5F6g7H8i9J0k1L2'].join('_');
  const root = makeProject({
    'ui/a.js': "import { b } from '../data/b.js';\nexport const a = b;\n",
    'data/b.js': 'export const b = 1;\n',
  }, { arch: {
    project: { name: 'Tiny', summary: 'Tiny.' },
    nodes: [
      { id: 'ui', label: 'UI', kind: 'ui', summary: 'The UI.', paths: ['ui/**'] },
      { id: 'data', label: 'Data', kind: 'data', summary: 'The data.', paths: ['data/**'] },
    ],
    layerRules: { layers: { ui: ['ui/**'], data: ['data/**'] }, rules: [{ from: 'ui', disallow: ['data'], reason: 'use the key ' + token }] },
  } });
  try {
    scanAndBuild(root);
    for (const f of ['graph.json', 'index.html']) assert.ok(!fs.readFileSync(path.join(root, 'floorplan', f), 'utf8').includes(token), f);
    const graph = JSON.parse(fs.readFileSync(path.join(root, 'floorplan', 'graph.json'), 'utf8'));
    assert.equal(graph.health.architecture.violations.length, 1);
    assert.match(graph.health.architecture.violations[0].detail, /use the key/);
  } finally { cleanup(root); }
});
