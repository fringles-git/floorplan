// The first look at a map: cards laid out for the screen they're on, words that stay readable, and the room around them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SKILL } from './helpers.mjs';

const asset = (...p) => fs.readFileSync(path.join(SKILL, 'assets', ...p), 'utf8').replace(/\r\n/g, '\n');
const viewer = asset('viewer.html');
const code = viewer.split('// ---------- begin: loose cards ----------')[1].split('// ---------- end: loose cards ----------')[0];
const placeLoose = vm.runInNewContext(`${code}\n;placeLoose`);
const cards = (n) => Array.from({ length: n }, (_, i) => ({ id: `n:${i}`, width: 300, height: 158 }));
const empty = () => ({ children: [], edges: [], width: 0, height: 0 });
const linked = () => ({ children: [{ id: 'a', x: 40, y: 40, width: 300, height: 158 }, { id: 'b', x: 470, y: 40, width: 300, height: 158 }], edges: [], width: 810, height: 238 });
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('cards with no connection fill the screen they are on, never overlap, and stay inside the map', () => {
  for (const room of [0.5, 1, 1.6, 3]) for (const make of [empty, linked]) for (const n of [1, 2, 5, 12, 40]) {
    const r = placeLoose(make(), cards(n), room), all = r.children;
    assert.equal(all.length, make().children.length + n);
    for (const c of all) assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.width <= r.width && c.y + c.height <= r.height, `inside, ${n} at ${room}`);
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${a.id} and ${b.id}, ${n} at ${room}`)));
  }
  const cols = (room) => new Set(placeLoose(empty(), cards(12), room).children.map((c) => c.x)).size;
  assert.ok(cols(0.5) < cols(1.6) && cols(1.6) < cols(4), 'a wide screen gets more columns than a tall one');
  // two linked cards and five loose ones on a laptop: shown far larger as in one column
  const r = placeLoose(linked(), cards(5), 1.6), tall = 238 + 5 * 190;
  assert.ok(Math.min(1.6 / r.width, 1 / r.height) > 1.7 * Math.min(1.6 / 810, 1 / tall));
  const same = linked(); assert.equal(placeLoose(same, [], 1.6), same);
});

test('one press of + or − is a small step, the same on the buttons and the keyboard, and back again', () => {
  const step = +/const ZOOM_STEP = ([\d.]+)/.exec(viewer)[1];
  assert.ok(step > 1.02 && step <= 1.12, String(step));
  assert.equal(viewer.match(/zoomBy\(ZOOM_STEP\)/g).length, 2);
  assert.equal(viewer.match(/zoomBy\(1 \/ ZOOM_STEP\)/g).length, 2);
});

test('the heading folds from a labelled button or H, and the choice is remembered', () => {
  assert.match(viewer, /btn\.setAttribute\('aria-expanded', String\(!closed\)\)/);
  assert.match(viewer, /store\.set\('headingClosed', !closed\); foldHeading\(\); fit\(true\)/);
  assert.match(viewer, /ev\.key === 'h' \|\| ev\.key === 'H'/);
});

test('Theme, Start here and Export are rows in the More menu; the rest stay in the bar', () => {
  for (const f of ['05-theme.js', '40-tour.js', '60-export.js']) assert.match(asset('ui', f), /addHeaderButton\(\{[^}]*\bmore: (?:true|'keep')/, f);
  for (const f of ['20-health.js', '25-recent.js', '52-map-tools.js']) assert.doesNotMatch(asset('ui', f), /\bmore: true/, f);
  assert.match(viewer, /id="more-btn" title="More" aria-label="More" aria-expanded="false" aria-controls="more-menu"/);
});
