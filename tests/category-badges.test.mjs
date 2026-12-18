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
