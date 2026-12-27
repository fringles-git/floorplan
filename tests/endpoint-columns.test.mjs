// A file's endpoints on the map: one column per method, every endpoint shown, and no line running behind a card.
// The page's own code runs here (no browser), taken from between its markers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SKILL } from './helpers.mjs';

const viewer = fs.readFileSync(path.join(SKILL, 'assets', 'viewer.html'), 'utf8');
const a = viewer.indexOf('// ---------- endpoint columns ----------'), b = viewer.indexOf('// ---------- end: endpoint columns ----------');
assert.ok(a > 0 && b > a, 'the page has its endpoint columns between the expected markers');
const place = vm.runInNewContext(viewer.slice(a, b) + '\n;endpointColumns');

const card = (m, p, i, h = 128) => ({ id: `r:${i}`, m, p, w: 300, h });
const many = (spec) => Object.entries(spec).flatMap(([m, n]) => Array.from({ length: n }, (_, i) => [m, `/${m}/${String(i).padStart(3, '0')}`])).map(([m, p], i) => card(m, p, i, i % 3 ? 128 : 168));
const callers = (cards, names) => names.flatMap((n) => cards.map((c) => ({ id: `${n}>${c.id}`, a: n, b: c.id })));
const plain = (x) => JSON.parse(JSON.stringify(x));

function check(cards, edges) {
  const r = place(cards, edges);
  assert.equal(r.cards.length, cards.length, 'every endpoint is placed');
  for (const c of r.cards) {
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.width <= r.width && c.y + c.height <= r.height, 'cards stay inside the block');
    for (const d of r.cards) if (c !== d) assert.ok(c.x + c.width <= d.x || d.x + d.width <= c.x || c.y + c.height <= d.y || d.y + d.height <= c.y, `${c.id} and ${d.id} overlap`);
  }
  const from = [...new Set(edges.map((e) => e.a))];
  edges.forEach((e) => {
    const y0 = (r.height * (from.indexOf(e.a) + 1)) / (from.length + 1); // each caller comes in at one height
    const pts = [{ x: 0, y: y0 }, ...r.route(e, y0)];
    const end = pts[pts.length - 1], own = r.cards.find((c) => c.id === e.b);
    assert.ok(end.x === own.x && end.y > own.y && end.y < own.y + own.height, `${e.id} ends on the left side of its card`);
    for (let k = 1; k < pts.length; k++) {
      const [p, q] = [pts[k - 1], pts[k]];
      assert.ok(p.x === q.x || p.y === q.y, 'lines only turn square corners');
      const [x0, x1, t, u] = [Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.y, q.y), Math.max(p.y, q.y)];
      for (const c of r.cards) assert.ok(x1 <= c.x || x0 >= c.x + c.width || u <= c.y || t >= c.y + c.height, `${e.id} runs behind ${c.id}`);
      for (const h of r.heads) assert.ok(x1 <= h.x || x0 >= h.x + h.w || u <= h.y || t >= h.y + 40, `${e.id} runs through the ${h.m} heading`);
    }
  });
  return r;
}

test('endpoints stand in one column per method, in a set order, sorted by address', () => {
  const cards = [card('DELETE', '/a', 0), card('POST', '/b', 1), card('GET', '/z', 2), card('HEAD', '/a', 3), card('GET', '/a', 4), card('PATCH', '/a', 5), card('PUT', '/a', 6)];
  const r = check(cards, []);
  assert.deepEqual(plain(r.heads.map((h) => [h.m, h.n])), [['GET', 2], ['POST', 1], ['PUT', 1], ['PATCH', 1], ['DELETE', 1], ['HEAD', 1]]);
  const at = (id) => r.cards.find((c) => c.id === id);
  assert.equal(at('r:4').x, at('r:2').x);
  assert.ok(at('r:4').y < at('r:2').y);
  assert.equal(at('r:4').y, at('r:1').y, 'the columns start level');
});

test('lines from several callers reach every endpoint without running behind a card or a heading', () => {
  const cards = many({ GET: 5, POST: 5, PATCH: 2, DELETE: 2 });
  check(cards, callers(cards, ['x:in:a', 'x:in:b', 'x:in:c']));
});

test('a long column goes on beside itself under one heading, with room for its lines', () => {
  const cards = many({ GET: 60 });
  const r = check(cards, callers(cards, ['x:in:a', 'x:in:b']));
  assert.deepEqual(plain(r.heads.map((h) => h.n)).filter((n) => n !== null), [60], 'the count is written once');
  assert.ok(new Set(r.cards.map((c) => c.x)).size > 3);
  assert.deepEqual(plain(r.heads.map((h) => h.x)), [...new Set(r.cards.map((c) => c.x))], 'every part has its rule');
});

test('many callers and many methods still fit', () => {
  const cards = many({ GET: 30, POST: 12, PUT: 4, ANY: 3, OPTIONS: 1 });
  check(cards, callers(cards, Array.from({ length: 30 }, (_, i) => `x:in:${i}`)));
});

test('a file with a lot in it hides unused exports, never endpoints', () => {
  assert.match(viewer, /const keep = visible\.filter\(\(v\) => v\.startsWith\('m:'\) \|\| v\.startsWith\('r:'\) \|\| used\.has\(v\)\)/);
});
