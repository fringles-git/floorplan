// The outside services a scan reports: what the app calls, not every address written in its code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { SKILL, lib } from './helpers.mjs';

const { extract } = await lib('extract.mjs');
const SCRIPTS = path.join(SKILL, 'scripts');

test('a host is a real address: never a broken test string, a port left empty, or a password (upstream #223)', () => {
  const hosts = (line) => extract(line, 'typescript', 'src/a.ts').hosts.map((h) => h.host);
  assert.deepEqual(hosts(`fetch('https://api.github.com/repos');`), ['api.github.com']);
  assert.deepEqual(hosts(`fetch('https://münchen.de:8443/api');`), ['münchen.de:8443']);
  assert.deepEqual(hosts(`fetch('https://someone:hunter2@github.com/x/y');`), ['github.com']);
  assert.deepEqual(hosts('fetch(`http://127.0.0.1:${port}/health`);'), []);
  assert.deepEqual(hosts(`fetch('https://a"b/page');`), []);
});

test('addresses in tests are not services the app calls (upstream #223)', () => {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'floorplan-hosts-'));
  try {
    for (const [f, body] of [['src/pay.ts', `export const pay = () => fetch('https://api.stripe.com/v1/charges');\n`], ['tests/links.test.ts', `fetch('https://exemple.fr/page');\n`]]) {
      fs.mkdirSync(path.join(p, path.dirname(f)), { recursive: true });
      fs.writeFileSync(path.join(p, f), body);
    }
    const out = path.join(p, 'scan.json');
    execFileSync(process.execPath, [path.join(SCRIPTS, 'scan.mjs'), p, '--out', out], { stdio: 'pipe' });
    assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')).hosts.map((h) => `${h.from} ${h.host}`), ['src/pay.ts api.stripe.com']);
  } finally { fs.rmSync(p, { recursive: true, force: true }); }
});
