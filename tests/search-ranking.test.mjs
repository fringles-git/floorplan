// The map's search: code names are found by the words in them, however they're joined, and the best match comes first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SKILL, timedMs } from './helpers.mjs';

const viewer = fs.readFileSync(path.join(SKILL, 'assets', 'viewer.html'), 'utf8');
const a = viewer.indexOf('// ---------- search ranking ----------'), b = viewer.indexOf('// ---------- end: search ranking ----------');
assert.ok(a > 0 && b > a, 'the page has its search ranking between the expected markers');
const { terms, score } = vm.runInNewContext(viewer.slice(a, b) + '\n;({ terms: searchTerms, score: searchScore })');
const item = (name, path = '', desc = '', w = 1) => ({ name, path, desc, w });
const search = (q, items) => { const t = terms(q); return items.map((it) => [score(t, it), it]).filter((x) => x[0]).sort((x, y) => y[0] - x[0]).map((x) => x[1].name); };

test('a name is found by its words, however either side joins them', () => {
  const items = [item('getUserById'), item('get_user_by_id'), item('Get user by id'), item('HTTPServerError'), item('listOrders')];
  for (const q of ['getUserById', 'get_user_by_id', 'user by id', 'userbyid', 'user-by-id', 'get id']) assert.deepEqual(search(q, items).sort(), ['Get user by id', 'getUserById', 'get_user_by_id'], q);
  assert.deepEqual(search('server error', items), ['HTTPServerError']);
  assert.deepEqual(search('xyz', items), []);
  assert.deepEqual(search('user xyz', items), [], 'every word has to match');
});

test('the best match comes first: the name, then the file, the path and the description', () => {
  const items = [item('Tax rules', 'src/tax.ts', 'Used by billing.'), item('Limits', 'src/billing/limits.ts'), item('Runner', 'src/jobs/billing-run.ts'), item('Prebilling check'), item('Plan billing'), item('Billing plans'), item('Billing')];
  assert.deepEqual(search('billing', items), ['Billing', 'Billing plans', 'Plan billing', 'Prebilling check', 'Runner', 'Limits', 'Tax rules']);
  assert.equal(search('order list', [item('List of order rules'), item('Order list page')])[0], 'Order list page');
});

test('plurals, accents, routes and paths', () => {
  assert.deepEqual(search('orders', [item('Order'), item('Border')]), ['Order', 'Border']);
  assert.deepEqual(search('reservation creee', [item('Réservation créée')]), ['Réservation créée']);
  assert.deepEqual(search('post /orders/:id', [item('Update order', 'POST /orders/:id'), item('Read order', 'GET /orders/:id')]), ['Update order']);
  assert.deepEqual(search('src/billing', [item('Limits', 'src/billing/limits.ts'), item('Other', 'src/other.ts')]), ['Limits']);
  assert.deepEqual(search('...', [item('A')]), []);
});

test('a large map is searched quickly', () => {
  const items = Array.from({ length: 30000 }, (_, i) => item(`handleOrderItem${i}`, `src/features/orders/item-${i}.ts`, 'Handles one item of an order.'));
  const t = terms('order_item zz');
  items.forEach((it) => score(t, it)); // the words are split once
  const ms = timedMs(() => items.forEach((it) => score(t, it)));
  assert.ok(ms < 1000, `took ${Math.round(ms)} ms`);
});
