// The map's single-key shortcuts must leave text boxes alone: typing in the Health dismissal note or the
// flow request box used to press them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (file) => fs.readFileSync(new URL('../skills/floorplan/assets/' + file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const viewer = read('viewer.html');

test('isTyping is true inside any text box and false on the map', () => {
  const start = viewer.indexOf('function isTyping(target)');
  const isTyping = vm.runInNewContext('(' + viewer.slice(start, viewer.indexOf('\n}', start) + 2) + ')');
  let asked;
  assert.equal(isTyping({ closest: (selectors) => { asked = selectors; return {}; } }), true);
  for (const part of ['input', 'textarea', 'select', '[contenteditable]:not([contenteditable="false"])']) assert.ok(asked.includes(part), part);
  assert.equal(isTyping({ closest: () => null }), false);
  assert.equal(isTyping({}), false); // window and document have no closest()
});

test('every handler with single-key shortcuts asks it first', () => {
  assert.match(viewer, /pal\.classList\.contains\('open'\) \|\| isTyping\(ev\.target\)\) return;/);
  for (const file of ['ui/40-tour.js', 'ui/48-domains.js', 'ui/52-map-tools.js']) assert.match(read(file), /SC\.isTyping\(/, file);
});
