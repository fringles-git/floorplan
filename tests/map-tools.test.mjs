import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO, shopApp, scanAndBuild, cleanup } from './helpers.mjs';

const corePath = path.join(REPO, 'skills', 'floorplan', 'assets', 'ui', '50-map-tools-core.js');
const toolsPath = path.join(REPO, 'skills', 'floorplan', 'assets', 'ui', '52-map-tools.js');
const themePath = path.join(REPO, 'skills', 'floorplan', 'assets', 'ui', '05-theme.js');
const exportPath = path.join(REPO, 'skills', 'floorplan', 'assets', 'ui', '60-export.js');
let root, page, toolsSource, themeSource, exportSource;

before(() => {
  root = shopApp();
  scanAndBuild(root);
  page = fs.readFileSync(path.join(root, 'floorplan', 'index.html'), 'utf8');
  toolsSource = fs.readFileSync(toolsPath, 'utf8');
  themeSource = fs.readFileSync(themePath, 'utf8');
  exportSource = fs.readFileSync(exportPath, 'utf8');
});

after(() => cleanup(root));

function core() {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(corePath, 'utf8'), context);
  return context.window.FloorplanMapToolsCore;
}

test('viewer exposes Semantic Lens, Route/Reach, Radar, two styles and light/dark shortcuts', () => {
  for (const id of ['btn-explore', 'map-tools-menu', 'map-lens', 'map-tracer', 'map-radar']) {
    assert.ok(page.includes(`id="${id}"`) || toolsSource.includes(id), `viewer includes ${id}`);
  }
  for (const key of ['l', 'r', 'm', 's', 't']) assert.ok(toolsSource.includes(`key === '${key}'`), `${key.toUpperCase()} handler exists`);
  assert.ok(toolsSource.includes("STYLE_NAMES = ['signal', 'classic']"), 'only Signal and Classic are offered');
  for (const fallback of ["name = 'signal';", "SC.store.get('mapStyle', 'signal')", ": 'signal', false);"]) assert.ok(toolsSource.includes(fallback), `Signal is the default: ${fallback}`);
  for (const style of ['classic', 'signal']) {
    assert.ok(toolsSource.includes(style), `${style} style is available`);
    assert.ok(page.includes(`data-style-option="\${name}"`), `${style} is included in the built style picker`);
  }
  for (const mode of ['route', 'upstream', 'downstream']) assert.ok(page.includes(`data-trace-mode="${mode}"`));
  assert.ok(page.includes('rect.dataset.radarId'));
  assert.match(page, /panTo\(x, y\)/);
  assert.ok(themeSource.includes("aria-keyshortcuts', 'T'"));
  assert.ok(themeSource.includes("T.set(next)"));
});

test('one-kind lens reveals incident traffic while two kinds show only their direct cross-kind links', () => {
  const { lensMatches } = core();
  const nodes = [
    { id: 'ui-a', kind: 'ui' },
    { id: 'ui-b', kind: 'ui' },
    { id: 'api', kind: 'service' },
    { id: 'db', kind: 'data' },
  ];
  const edges = [
    { id: 'ui-api', a: 'ui-a', b: 'api' },
    { id: 'api-ui', a: 'api', b: 'ui-b' },
    { id: 'ui-ui', a: 'ui-a', b: 'ui-b' },
    { id: 'api-db', a: 'api', b: 'db' },
  ];
  const traffic = lensMatches(nodes, edges, ['ui']);
  assert.equal(traffic.mode, 'traffic');
  assert.deepEqual([...traffic.edgeIds], ['ui-api', 'api-ui', 'ui-ui']);
  assert.ok(traffic.nodeIds.has('api'));
  const direct = lensMatches(nodes, edges, ['ui', 'service']);
  assert.equal(direct.mode, 'direct');
  assert.deepEqual([...direct.edgeIds], ['ui-api', 'api-ui']);
  assert.deepEqual([...direct.nodeIds].sort(), ['api', 'ui-a', 'ui-b']);
});

test('Route tracer uses the shortest directed path and authored reach terminates on cycles', () => {
  const { shortestDirectedPath, directedReach } = core();
  const nodes = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  const edges = [
    { id: 'a-b', a: 'a', b: 'b' },
    { id: 'b-c', a: 'b', b: 'c' },
    { id: 'a-c', a: 'a', b: 'c' },
    { id: 'c-d', a: 'c', b: 'd' },
    { id: 'e-c', a: 'e', b: 'c' },
    { id: 'd-a', a: 'd', b: 'a' },
  ];
  const shortest = shortestDirectedPath(nodes, edges, 'a', 'd');
  assert.deepEqual([...shortest.nodeIds], ['a', 'c', 'd']);
  assert.deepEqual([...shortest.edgeIds], ['a-c', 'c-d']);
  assert.equal(shortest.hops, 2);
  assert.equal(shortestDirectedPath(nodes, edges, 'd', 'e'), null);
  const downstream = directedReach(nodes, edges, 'a', 'downstream');
  assert.equal(downstream.hops, 2);
  assert.deepEqual([...downstream.nodeIds].sort(), ['a', 'b', 'c', 'd']);
  assert.ok(downstream.edgeIds.includes('d-a'));
  const upstream = directedReach(nodes, edges, 'd', 'upstream');
  assert.equal(upstream.hops, 2);
  assert.deepEqual([...upstream.nodeIds].sort(), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(directedReach(nodes, edges, 'missing', 'upstream'), null);
});

test('Route and Reach Share Cards consume the interactive tracer without claiming runtime impact', () => {
  assert.ok(exportSource.includes('window.FloorplanMapTools?.routeSnapshot?.()'));
  assert.ok(exportSource.includes('window.FloorplanMapTools?.reachSnapshot?.()'));
  assert.ok(exportSource.includes('Shortest directed map path'));
  assert.ok(exportSource.includes('not runtime impact'));
  assert.ok(page.includes('Active guided flow or directed route'));
  assert.ok(page.includes('Active Diff overlay or authored reach'));
});
// viewer.html hides every .menu until it also has .open, so `hidden = false` alone shows nothing
for (const file of ['52-map-tools.js', '60-export.js']) test(`${file} opens its .menu with the class that makes it visible`, async () => {
  const src = (await import('node:fs')).readFileSync(new URL(`../skills/floorplan/assets/ui/${file}`, import.meta.url), 'utf8');
  assert.match(src, /menu\.hidden = false;\s+menu\.classList\.add\('open'\)/);
  assert.match(src, /menu\.hidden = true;\s+menu\.classList\.remove\('open'\)/);
});

test('the radar draws into its overview, not the first icon in its header', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../skills/floorplan/assets/ui/52-map-tools.js', import.meta.url), 'utf8');
  assert.match(src, /radarPanel\.querySelector\('svg\[role="group"\]'\)/);
});

test('a route with no path keeps its start for the next end card', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../skills/floorplan/assets/ui/52-map-tools.js', import.meta.url), 'utf8');
  assert.match(src, /if \(!route\) \{\s+state\.end = null;/);
});

test('a trace is checked against its relationships, not against recycled edge ids', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../skills/floorplan/assets/ui/52-map-tools.js', import.meta.url), 'utf8');
  assert.match(src, /edgeKeys\(state\.active\.edgeIds\) !== state\.active\.edgeKeys/);
});

test('radar clicks go through the SVG transform, so letterboxing is accounted for', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../skills/floorplan/assets/ui/52-map-tools.js', import.meta.url), 'utf8');
  assert.match(src, /matrixTransform\(radarSvg\.getScreenCTM\(\)\.inverse\(\)\)/);
});

test('matched cards stay lit under selection dimming, and a file\'s own card has a kind', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../skills/floorplan/assets/ui/52-map-tools.js', import.meta.url), 'utf8');
  assert.match(src, /svg\.dim\.map-tools-active \.node\.mt-hit \.card > \*/);
  assert.match(src, /SC\.chain\(id\.startsWith\('m:'\) \? 'f:' \+ id\.slice\(2\) : id\)/);
});
