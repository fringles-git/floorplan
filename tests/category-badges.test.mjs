// Outside services used to share one globe. Each now gets the icon and colour of what it is for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const viewer = fs.readFileSync(new URL('../skills/floorplan/assets/viewer.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const start = viewer.indexOf('function categoryOf(n)');
const categoryOf = vm.runInNewContext('(' + viewer.slice(start, viewer.indexOf('\n}', start) + 2) + ')');
const external = (id, label = id, extra = {}) => categoryOf({ kind: 'external', id, label, ...extra });

test('each sort of outside service is told apart', () => {
  assert.equal(external('postgres', 'Database'), 'data');
  assert.equal(external('supabase-auth', 'Supabase Auth'), 'auth');
  assert.equal(external('indexeddb', 'Storage on the phone or computer'), 'storage');
  assert.equal(external('stripe'), 'payment');
  assert.equal(external('pgcron', 'pg_cron'), 'cron');
  assert.equal(external('mail', 'Email sender', { hosts: ['api.mail.example'] }), 'external');
  assert.equal(external('authors', 'Authors feed'), 'external');
});

test('parts of the app itself keep their kind, and every category has an icon and a colour in both themes', () => {
  assert.equal(categoryOf({ kind: 'service', id: 'billing', label: 'Billing' }), 'service');
  for (const name of ['storage', 'payment', 'auth', 'cron']) {
    assert.match(viewer, new RegExp('\\n  ' + name + ": '<"), name + ' icon');
    assert.equal(viewer.split('--n-' + name + ':').length - 1, 2, name + ' colour in dark and light');
  }
});

// A game's parts used to be a wall of identical cubes, and every file the same sheet of paper.
const from = viewer.indexOf('function subjectOf(n)');
const subjectOf = vm.runInNewContext('(' + viewer.slice(from, viewer.indexOf('\n}', from) + 2) + ')');
const part = (label, kind = 'library', id = 'x') => subjectOf({ kind, id, label });

test('a part whose name says what it is about gets its own drawing, in English or French', () => {
  assert.equal(part('Dessin de la gare', 'library', 'render'), 'drawing');
  assert.equal(part('Simulation'), 'simulation');
  assert.equal(part('Contenu', 'data'), 'content');
  assert.equal(part('Lot 2 : journée jouable', 'external', 'lot2'), 'milestone');
  assert.equal(part('Étape 3', 'external'), 'milestone');
  assert.equal(part('Game rules'), 'game');
  assert.equal(part('Sound effects'), 'sound');
  for (const plain of ['Rendered invoices', 'Lots of orders', 'Discontented users', 'Three', 'Engine']) assert.equal(part(plain), null, plain);
  assert.equal(part('Game server', 'service'), null, 'servers and screens keep their own icon');
  for (const name of ['game', 'simulation', 'drawing', 'sound', 'content', 'milestone']) assert.match(viewer, new RegExp('\\n  ' + name + ": '<"), name + ' icon');
});

test('files and well-known services carry their logo, and anything else keeps its plain icon', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(new URL('../skills/floorplan/assets/brand-icons.js', import.meta.url), 'utf8'), { window });
  const B = window.FloorplanBrands;
  assert.equal(B.file('game/ui/Plan.tsx'), 'react');
  assert.equal(B.file('game/sim/day.ts'), 'typescript');
  for (const p of ['Makefile', 'a.constructor', 'logo.png']) assert.equal(B.file(p), null, p);
  assert.equal(B.service({ id: 'pay', label: 'Payments', packages: ['stripe'] }), 'stripe');
  assert.equal(B.service({ id: 'storage', label: 'Browser storage' }), null);
  for (const name of ['react', 'typescript', 'stripe', 'postgresql']) assert.match(B.svg(name), /^<svg class="brand-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="[^"]{50,}"\/><\/svg>$/);
});
