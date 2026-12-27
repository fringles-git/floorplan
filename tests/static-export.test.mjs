import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO, shopApp, scanAndBuild, cleanup } from './helpers.mjs';

const corePath = path.join(REPO, 'skills', 'floorplan', 'assets', 'ui', '55-export-core.js');
const exportPath = path.join(REPO, 'skills', 'floorplan', 'assets', 'ui', '60-export.js');
const viewerPath = path.join(REPO, 'skills', 'floorplan', 'assets', 'viewer.html');
let root, page, exportSource;

before(() => {
  root = shopApp();
  scanAndBuild(root);
  page = fs.readFileSync(path.join(root, 'floorplan', 'index.html'), 'utf8');
  exportSource = fs.readFileSync(exportPath, 'utf8');
});

after(() => cleanup(root));

test('the Export menu offers Archify-aligned groups and the E shortcut without removing HTML export', () => {
  for (const group of ['Share', 'Image', 'Vector']) assert.ok(exportSource.includes(`aria-label="${group}"`));
  for (const action of ['route-card', 'reach-card', 'copy-png', 'png', 'jpeg', 'webp', 'svg-auto', 'svg-light', 'svg-dark', 'html-copy']) {
    assert.ok(exportSource.includes(`data-export="${action}"`));
  }
  assert.ok(page.includes('data-export="svg-auto"'), 'build inlines the Export menu');
  assert.ok(exportSource.includes("setAttribute('aria-keyshortcuts', 'E')"));
  assert.ok(exportSource.includes("navigator.clipboard?.write"));
  assert.ok(exportSource.includes('Clipboard unavailable; downloaded the PNG instead.'));
  assert.match(fs.readFileSync(viewerPath, 'utf8'), /ev\.key === 'e' \|\| ev\.key === 'E'/);
});

test('the interactive copy comes first and names its choices, and an empty health check is listed greyed out', () => {
  const at = (s) => { const i = exportSource.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('data-export="html-copy"') < at('data-export="copy-png"'));
  assert.ok(at('<strong>Interactive copy</strong>') < at('Choose what to include: '));
  assert.ok(at('const S =') < at('const htmlParts = [') && at('const htmlParts = [') < at('menu.innerHTML ='), 'the choices are known when the menu is drawn');
  assert.match(exportSource, /part\.has \|\| part\.id === 'health'/);
  assert.match(exportSource, /!part\.has \? ' disabled' : part\.on \? ' checked' : ''/);
  assert.match(exportSource, /part\.has \? SC\.h\(part\.hint\) : 'Nothing found'/);
  for (const rule of ['.xp-opts {', '.xp-opt {', '.xp-opt b {', '.xp-opt span {', '.xp-err {']) at(rule); // the dialog's look was once lost with a rewrite
});

test('SVG theme serialization embeds UTF-8-safe, selected and automatic theme variables', () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(corePath, 'utf8'), context);
  const { themeCss } = context.window.FloorplanExportCore;
  const dark = { '--bg': '#101010', '--text': '#f0f0f0' };
  const light = { '--bg': '#ffffff', '--text': '#151515' };
  const automatic = themeCss('auto', dark, light);
  assert.match(automatic, /--bg: #101010/);
  assert.match(automatic, /prefers-color-scheme: light/);
  assert.match(automatic, /--bg: #ffffff/);
  assert.match(themeCss('light', dark, light), /svg\[data-theme="light"\] \{ --bg: #ffffff; --text: #151515; \}/);
  assert.match(themeCss('dark', dark, light), /svg\[data-theme="dark"\] \{ --bg: #101010; --text: #f0f0f0; \}/);
  assert.match(page, /new XMLSerializer\(\)\.serializeToString\(clone\)/);
  assert.match(page, /encoding="UTF-8"/);
  assert.match(page, /Core\.themeCss\(mode, darkVars, lightVars\)/);
});

test('share-card framing is exactly 1200×630 and keeps large diagrams within safe bounds', () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(corePath, 'utf8'), context);
  const { SHARE_FRAME, fitDiagram, rasterSize } = context.window.FloorplanExportCore;
  assert.equal(SHARE_FRAME.width, 1200);
  assert.equal(SHARE_FRAME.height, 630);
  const fit = fitDiagram(400, 200);
  assert.ok(fit.x >= SHARE_FRAME.diagram.x);
  assert.ok(fit.y >= SHARE_FRAME.diagram.y);
  assert.ok(fit.x + fit.width <= SHARE_FRAME.diagram.x + SHARE_FRAME.diagram.width);
  assert.ok(fit.y + fit.height <= SHARE_FRAME.diagram.y + SHARE_FRAME.diagram.height);
  const raster = rasterSize(50000, 30000, 2);
  assert.ok(raster.width <= 8192);
  assert.ok(raster.height <= 8192);
  assert.ok(raster.width * raster.height <= 16 * 1024 * 1024);
});
// Chrome taints a canvas that draws an SVG with <foreignObject> from a blob: URL, and then toBlob() throws
test('raster exports and share cards rasterise the map from a data: URL', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../skills/floorplan/assets/ui/60-export.js', import.meta.url), 'utf8');
  assert.match(src, /const url = svgDataUrl\(data\.svgString\)/);
  assert.match(src, /const sourceUrl = svgDataUrl\(source\.svgString\)/);
});

test('an exported SVG carries the text styles its cards inherit from the page', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../skills/floorplan/assets/ui/60-export.js', import.meta.url), 'utf8');
  assert.match(src, /svg\.fp-export \{[^}]*color: var\(--text\); font-family: var\(--sans\); font-size: 13\.5px;/);
});

test('the Health part is offered for a map whose only findings are architecture ones', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../skills/floorplan/assets/ui/60-export.js', import.meta.url), 'utf8');
  assert.match(src, /warn: true, has: [^\n]*G\.health\?\.architecture\?\.counts/);
});

test('a Route Share Card marks its ends by route order, not drawing order', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../skills/floorplan/assets/ui/60-export.js', import.meta.url), 'utf8');
  assert.match(src, /markEnd\(marks, trace\.nodeIds\[0\], 'origin'\)/);
  assert.match(src, /markEnd\(marks, snapshot\.last, 'end'\)/);
  assert.doesNotMatch(src, /marks\[0\]\?\.setAttribute\('data-share-route-origin'/);
});
