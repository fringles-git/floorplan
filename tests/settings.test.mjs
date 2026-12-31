// One list of preferences behind the View menu and the Settings page, what stays in the top bar, and the page's own
// "What's new", which has to be about the version the map was made with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO, SKILL, makeProject, scanAndBuild, readJson, cleanup } from './helpers.mjs';
import { readNews, NEWS_FILE } from '../tools/whats-new.mjs';

const asset = (...p) => fs.readFileSync(path.join(SKILL, 'assets', ...p), 'utf8');
const viewer = asset('viewer.html'), settings = asset('ui', '65-settings.js');

/** The PREFS list, run against a stand-in map. */
function prefs({ gap = null, exported = null, domains = true, shown = { panel: true, recent: true, diff: null } } = {}) {
  const at = settings.indexOf('  const Theme = '), code = settings.slice(at, settings.indexOf('  const here = ', at));
  const calls = [];
  const window = { floorplanTheme: { get: () => 'auto', set() {} }, FloorplanMapTools: { style: () => 'signal', setStyle() {} }, FloorplanDomains: domains ? { get: () => 'structural', set() {} } : undefined };
  const SC = { gap, exported, personas: [['learn', 'Learn']], persona: () => 'learn', setPersona() {}, look: () => ({ cards: 'full', lines: 'all', dots: true, ask: true, missing: true, extras: true }), setLook: (x) => calls.push(x), shown: () => shown, setShown: (...x) => calls.push(x) };
  const PREFS = vm.runInNewContext(`${code}\n;PREFS`, { window, SC });
  return { ids: PREFS.filter((p) => !p.when || p.when()).map((p) => p.id), PREFS, calls };
}

test('the page shows only preferences this map has', () => {
  assert.deepEqual([...prefs().ids], ['theme', 'style', 'dots', 'layout', 'persona', 'cards', 'lines', 'panel', 'ask', 'recent']);
  assert.deepEqual([...prefs({ gap: {}, domains: false, exported: {}, shown: { panel: true, recent: null, diff: true } }).ids], ['theme', 'style', 'dots', 'persona', 'cards', 'lines', 'missing', 'extras', 'panel', 'diff']);
});

test('every preference has a page, choices, and a value among them; the View menu is part of the same list', () => {
  const { PREFS, calls } = prefs({ gap: {}, shown: { panel: true, recent: true, diff: false } });
  for (const p of PREFS) {
    assert.ok(['appearance', 'map', 'panels'].includes(p.page), p.id);
    assert.ok(p.choices.some(([v]) => v === p.get()), p.id);
  }
  assert.deepEqual([...new Set(PREFS.map((p) => p.view).filter(Boolean))], ['Layout', 'View as', 'Cards', 'Connection lines', 'Highlight']);
  PREFS.find((p) => p.id === 'cards').set('min');
  PREFS.find((p) => p.id === 'recent').set(false);
  assert.equal(JSON.stringify(calls), '[{"cards":"min"},["recent",false]]');
});

test('the top bar: View and More, with Health and the plan switch added by their own pieces; the rest is on the map or in More', () => {
  const header = viewer.match(/<header>[\s\S]*?<\/header>/)[0], bar = header.slice(header.indexOf('class="hr"')).replace(/<div id="more-menu"[\s\S]*/, '');
  assert.deepEqual([...bar.matchAll(/<button[^>]*id="([^"]+)"/g)].map((m) => m[1]), ['view-btn', 'more-btn']);
  assert.ok(!header.includes('id="btn-panel"') && !header.includes('id="legend"'));
  assert.match(viewer, /<div id="corner"><button id="legend-btn"/);
  // what doesn't fit goes into More in this order
  assert.match(viewer, /for \(const b of \[viewBtn, health\]\) \{/);
});

test('Settings has its own address, and Back and Escape leave it', () => {
  assert.match(settings, /p\.set\('settings', id\)/);
  assert.match(settings, /for \(const e of \['popstate', 'hashchange'\]\)/);
  assert.match(settings, /if \(ev\.key === 'Escape'\) \{ ev\.preventDefault\(\); close\(\); \}/);
});

test('What’s new is the changelog’s, starts at the version the map was made with, and is in the page', () => {
  const news = readJson(NEWS_FILE);
  assert.deepEqual(news, readNews(), 'run node tools/whats-new.mjs after changing the changelog');
  assert.equal(news[0].version, readJson(path.join(REPO, '.claude-plugin', 'plugin.json')).version);
  assert.ok(news.every((r) => r.items.length));
  const root = makeProject({ 'a.js': 'export const a = 1;\n' }, { arch: { project: { name: 'P', summary: 'It.' }, nodes: [{ id: 'a', label: 'A', kind: 'library', summary: 'It.', paths: ['**'] }] } });
  try {
    scanAndBuild(root);
    assert.ok(fs.readFileSync(path.join(root, 'floorplan', 'index.html'), 'utf8').includes(`window.FLOORPLAN_NEWS = [{"version":"${news[0].version}"`));
  } finally { cleanup(root); }
});
