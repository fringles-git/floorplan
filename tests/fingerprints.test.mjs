import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkGraph } from '../skills/floorplan/scripts/lib/graph-check.mjs';
import { saveScanState, analyserDigest } from '../skills/floorplan/scripts/lib/fingerprint.mjs';
import { makeProject, run, readGraph, scanAndBuild, cleanup, readJson } from './helpers.mjs';

const ARCH = { project: { name: 'Shop' }, nodes: [
  { id: 'web', label: 'Web app', kind: 'ui', paths: ['web/**'] },
  { id: 'api', label: 'API', kind: 'service', paths: ['api/**'] },
] };
const FILES = {
  'web/src/app.ts': "import { listOrders } from '../../api/src/orders';\nexport function App() { return listOrders(); }\n",
  'api/src/orders.ts': 'export function listOrders() { return []; }\n',
  'api/src/util.ts': 'export function slug(s: string) { return s.toLowerCase(); }\n',
};
const scanPath = (root) => path.join(root, 'floorplan', '.cache', 'scan.json');
const scanOf = (root) => readJson(scanPath(root));
const reuseOf = (root) => scanOf(root).reuse;
const write = (root, rel, text) => fs.writeFileSync(path.join(root, rel), text);
const project = () => makeProject(FILES, { arch: ARCH });

test('a scan of unchanged files re-analyses nothing', () => {
  const root = project();
  try {
    scanAndBuild(root);
    assert.equal(reuseOf(root).mode, 'full');
    run('scan.mjs', root);
    assert.deepEqual({ mode: reuseOf(root).mode, analysed: reuseOf(root).analysed, reused: reuseOf(root).reused }, { mode: 'incremental', analysed: 0, reused: 3 });
  } finally { cleanup(root); }
});

test('a refresh with nothing changed does no analysis work', () => {
  const root = project();
  try {
    scanAndBuild(root);
    const out = JSON.parse(run('refresh.mjs', root, '--json', '--no-claude-md'));
    assert.equal(out.changes.analysis.analysed, 0);
    assert.equal(out.changes.analysis.skipped, 3);
  } finally { cleanup(root); }
});

test('an edited file is re-analysed, and the edit shows up', () => {
  const root = project();
  try {
    scanAndBuild(root);
    write(root, 'api/src/util.ts', 'export function slug(s: string) { return s.trim(); }\nexport function pad(s: string) { return s; }\n');
    run('scan.mjs', root);
    assert.equal(reuseOf(root).analysed, 1);
    assert.equal(reuseOf(root).reused, 2);
    const util = scanOf(root).files.find((f) => f.path === 'api/src/util.ts');
    assert.deepEqual(util.symbols.map((s) => s.name).sort(), ['pad', 'slug']);
  } finally { cleanup(root); }
});

test('a renamed file is analysed under its new path and the old entry is dropped', () => {
  const root = project();
  try {
    scanAndBuild(root);
    fs.renameSync(path.join(root, 'api/src/util.ts'), path.join(root, 'api/src/text.ts'));
    run('scan.mjs', root);
    const r = reuseOf(root);
    assert.equal(r.analysed, 1);
    assert.equal(r.dropped, 1);
    const paths = scanOf(root).files.map((f) => f.path);
    assert.ok(paths.includes('api/src/text.ts'));
    assert.ok(!paths.includes('api/src/util.ts'));
    const fp = readJson(path.join(root, 'floorplan', '.cache', 'scan.json')).fingerprints.files;
    assert.ok(!('api/src/util.ts' in fp));
  } finally { cleanup(root); }
});

test('a deleted file leaves no fingerprint and no owner on the map', () => {
  const root = project();
  try {
    scanAndBuild(root);
    fs.rmSync(path.join(root, 'api/src/util.ts'));
    scanAndBuild(root);
    assert.equal(reuseOf(root).dropped, 1);
    const g = readGraph(root);
    assert.ok(!g.fingerprints.files.some((e) => e.file === 'api/src/util.ts'));
    assert.deepEqual(checkGraph(g), []);
  } finally { cleanup(root); }
});

test('an old map without fingerprints is refreshed once in full, then stores them', () => {
  const root = project();
  try {
    scanAndBuild(root);
    fs.rmSync(path.join(root, 'floorplan', '.cache', 'fingerprints.json'));
    const out = JSON.parse(run('refresh.mjs', root, '--json', '--no-claude-md'));
    assert.equal(out.changes.analysis.mode, 'full');
    assert.equal(out.changes.analysis.analysed, 3);
    assert.ok(fs.existsSync(path.join(root, 'floorplan', '.cache', 'fingerprints.json')));
    run('refresh.mjs', root, '--no-claude-md');
    assert.equal(reuseOf(root).mode, 'incremental');
  } finally { cleanup(root); }
});

test('stored analysis from other code is not trusted', () => {
  const root = project();
  try {
    scanAndBuild(root);
    const fpFile = path.join(root, 'floorplan', '.cache', 'fingerprints.json');
    const j = readJson(fpFile);
    j.analyser = 'an older scanner';
    fs.writeFileSync(fpFile, JSON.stringify(j));
    run('scan.mjs', root);
    assert.equal(reuseOf(root).mode, 'full');
    assert.equal(reuseOf(root).analysed, 3);
  } finally { cleanup(root); }
});

test('a --full scan re-analyses every file', () => {
  const root = project();
  try {
    scanAndBuild(root);
    run('scan.mjs', root, '--full');
    assert.equal(reuseOf(root).mode, 'full');
    assert.equal(reuseOf(root).analysed, 3);
  } finally { cleanup(root); }
});

test('a file that now imports a new file is resolved against it, though it was not edited', () => {
  const root = makeProject({
    'web/src/app.ts': "import { slug } from '../../api/src/util';\nexport function App() { return slug('X'); }\n",
    'api/src/orders.ts': 'export function listOrders() { return []; }\n',
  }, { arch: ARCH });
  try {
    scanAndBuild(root);
    const linked = (r) => r.edges.some((e) => e.from === 'web/src/app.ts' && e.to === 'api/src/util.ts');
    assert.equal(linked(scanOf(root)), false);
    write(root, 'api/src/util.ts', 'export function slug(s: string) { return s; }\n');
    run('scan.mjs', root);
    assert.equal(reuseOf(root).analysed, 1, 'only the new file is analysed');
    assert.equal(linked(scanOf(root)), true, 'the unchanged file is linked to the new one');
  } finally { cleanup(root); }
});

test('an interrupted save keeps the last scan and its fingerprints together', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'floorplan-fp-'));
  const scanFile = path.join(dir, 'scan.json'), fpFile = path.join(dir, 'fingerprints.json');
  fs.writeFileSync(scanFile, '{"old":"scan"}');
  fs.writeFileSync(fpFile, '{"old":"fingerprints"}');
  let writes = 0;
  const write = (file, data) => { if (++writes === 2) throw new Error('disk full'); fs.writeFileSync(file, data); };
  assert.throws(() => saveScanState({ scanFile, scanJson: '{"new":"scan"}', fpFile, fpJson: '{"new":"fp"}' }, { write }), /disk full/);
  assert.equal(fs.readFileSync(scanFile, 'utf8'), '{"old":"scan"}');
  assert.equal(fs.readFileSync(fpFile, 'utf8'), '{"old":"fingerprints"}');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the analyser digest changes when the scanner code changes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'floorplan-digest-'));
  fs.mkdirSync(path.join(dir, 'lib'));
  fs.writeFileSync(path.join(dir, 'scan.mjs'), 'a');
  fs.writeFileSync(path.join(dir, 'lib', 'x.mjs'), 'b');
  const before = analyserDigest(dir);
  fs.writeFileSync(path.join(dir, 'lib', 'x.mjs'), 'c');
  assert.notEqual(analyserDigest(dir), before);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('fingerprints in graph.json point at their file’s owning node, once each', () => {
  const root = project();
  try {
    scanAndBuild(root);
    const g = readGraph(root);
    assert.equal(g.fingerprints.files.length, 3);
    for (const e of g.fingerprints.files) {
      const owner = g.files.find((f) => f.p === e.file).n;
      assert.equal(e.node, owner);
    }
    const broken = structuredClone(g);
    broken.fingerprints.files.push({ ...broken.fingerprints.files[0] });
    assert.match(checkGraph(broken).join('\n'), /listed twice/);
    const wrongNode = structuredClone(g);
    wrongNode.fingerprints.files[0].node = 'nope';
    assert.match(checkGraph(wrongNode).join('\n'), /belongs to node/);
  } finally { cleanup(root); }
});

test('an incremental scan gives the same map as a full one, screens and their files included', () => {
  const root = makeProject({
    'web/src/App.tsx': "import { createBrowserRouter } from 'react-router-dom';\nimport { Items } from './pages/Items';\nexport const router = createBrowserRouter([{ path: '/items', element: <Items /> }]);\n",
    'web/src/pages/Items.tsx': 'export function Items() { return null; }\n',
    'api/src/orders.ts': 'export function listOrders() { return []; }\n',
  }, { arch: ARCH });
  try {
    run('scan.mjs', root, '--full');
    const full = scanOf(root);
    run('scan.mjs', root);
    const incremental = scanOf(root);
    assert.equal(incremental.reuse.mode, 'incremental');
    assert.equal(incremental.reuse.analysed, 0);
    // the map folder itself is listed as skipped once it exists, which the first scan did not see
    const strip = (s) => JSON.stringify({ ...s, generatedAt: null, reuse: null, fingerprints: null, skipped: null });
    assert.equal(strip(incremental), strip(full));
    const screen = full.files.find((f) => f.path === 'web/src/App.tsx')?.screens?.[0];
    assert.ok(screen, 'the fixture has a screen');
    assert.deepEqual(incremental.files.find((f) => f.path === 'web/src/App.tsx').screens[0].files, ['web/src/pages/Items.tsx']);
  } finally { cleanup(root); }
});

test('a scan written to a file named fingerprints.json is still written, with its fingerprints beside it', () => {
  const root = project();
  try {
    const out = path.join(root, 'elsewhere', 'fingerprints.json');
    run('scan.mjs', root, '--out', out);
    const scan = readJson(out);
    assert.ok(Array.isArray(scan.files), 'the scan itself is written');
    assert.ok(scan.fingerprints, 'the scan carries its fingerprints');
    assert.ok(fs.existsSync(path.join(root, 'elsewhere', 'fingerprints-store.json')));
  } finally { cleanup(root); }
});
