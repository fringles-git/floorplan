// Where you are and what it is (the breadcrumb), and the More menu: settings for a plainer map, shortcuts, what's new, about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { makeProject, scanAndBuild, cleanup, SKILL, REPO, readJson, lib } from './helpers.mjs';

const asset = (...p) => fs.readFileSync(path.join(SKILL, 'assets', ...p), 'utf8').replace(/\r\n/g, '\n');
const viewer = asset('viewer.html'), more = asset('ui', '70-more.js');

test('the version on the About page is the one in the plugin manifests, and it reaches the page', async () => {
  const { VERSION } = await lib('version.mjs');
  assert.equal(VERSION, readJson(path.join(REPO, '.claude-plugin', 'plugin.json')).version);
  const root = makeProject({ 'a.js': 'export const a = 1;\n' }, { arch: { project: { name: 'P', summary: 'x' }, nodes: [{ id: 'a', label: 'A', kind: 'service', summary: 'x', paths: ['**'] }] } });
  try {
    scanAndBuild(root);
    assert.ok(fs.readFileSync(path.join(root, 'floorplan', 'index.html'), 'utf8').includes(`window.FLOORPLAN_VERSION = '${VERSION}'`));
  } finally { cleanup(root); }
});

test('the saved settings are read safely, and the plainest map changes every one of them', () => {
  const from = viewer.indexOf('const LOOK = {'), code = viewer.slice(from, viewer.indexOf('let look = ', from));
  const { LOOK, PLAIN, readLook } = vm.runInNewContext(`${code}\n;({ LOOK, PLAIN, readLook })`);
  const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
  for (const bad of [null, undefined, 'x', 7, [], {}, { cards: 'huge', lines: '<b>' }]) same(readLook(bad), LOOK);
  // what the plan and the real app show of each other isn't about how plain the map is
  const ghosts = { missing: true, extras: true };
  same(readLook(PLAIN), { ...PLAIN, ...ghosts });
  same(readLook({ missing: false, extras: false }), { ...LOOK, missing: false, extras: false });
  for (const k of Object.keys(LOOK).filter((x) => !(x in ghosts))) assert.notEqual(LOOK[k], PLAIN[k], k);
});

test('the name and description are in the breadcrumb, not over the map a second time', () => {
  assert.doesNotMatch(viewer.slice(viewer.indexOf('<div id="stage">'), viewer.indexOf('<header>')), /id="context"/);
  assert.match(viewer, /<section id="context" class="glass" role="dialog" aria-labelledby="ctx-name" tabindex="-1" hidden>/);
  assert.match(viewer, /b\.setAttribute\('aria-expanded', String\(!\$\('#context'\)\.hidden\)\)/);
  assert.match(viewer, /<h1 class="sr" id="view-name">/);
});

test('settings, shortcuts, what is new and about are in the More menu, and links out say so and open safely', () => {
  const settings = asset('ui', '65-settings.js');
  for (const label of ['Settings', 'What’s new', 'About Floorplan']) assert.ok(settings.includes(`'${label}'`), label);
  assert.ok(more.includes("'Keyboard shortcuts'"));
  assert.match(settings, /target="_blank" rel="noopener"/);
  for (const link of ['Source code on GitHub', 'The original on GitHub', 'Every release, on GitHub']) assert.ok(settings.includes(link), link);
  assert.match(settings, /haydenschmitty\/floorplan/);
  assert.doesNotMatch(settings, /openWindow/); // What's new is on the page
});
