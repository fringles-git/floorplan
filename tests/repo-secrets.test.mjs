// No tracked file holds a string shaped like a live Stripe, Supabase service or similar key: fixtures build theirs at run
// time from pieces, and the scanner still catches real ones. (A key-shaped fixture that a review bot quotes in a pull
// request comment raises a secret-scanning alert on the repo, which is how this test came about.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { REPO, lib } from './helpers.mjs';

test('no tracked file holds a key-shaped literal', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: REPO, encoding: 'utf8' }).split('\0').filter(Boolean);
  const pattern = /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}/;
  const hits = files.filter((f) => { try { return pattern.test(fs.readFileSync(`${REPO}/${f}`, 'utf8')); } catch { return false; } });
  assert.deepEqual(hits, [], 'build the key from pieces at run time instead');
});

test('keys in the real Stripe formats are still caught, whatever the fixtures look like', async () => {
  const { maskSecrets } = await lib('health.mjs');
  for (const kind of ['sk_live_', 'rk_live_', 'sk_test_']) {
    const key = kind + 'Q7fK2pX9vLm' + 'R4tZ8wNc3Hy' + 'B5dJ6sGa';
    const out = maskSecrets(`const k = '${key}';`);
    assert.ok(!out.includes(key), `${kind} keys are masked`);
  }
  const placeholder = 'sk_live_' + 'EXAMPLE'.repeat(4);
  assert.ok(!maskSecrets(`x ${placeholder} y`).includes(placeholder), 'the placeholder is masked like a real key');
});
