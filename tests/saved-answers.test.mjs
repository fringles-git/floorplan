// Saved answers: Save on the answer card keeps the question and its answer in a small list at the left, for this
// browser tab only. Each one reopens with its answer board, and has its own x. Checks on the built page, like
// phone.test.mjs, plus the list's own rules run in a pretend tab.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { shopApp, scanAndBuild, cleanup } from './helpers.mjs';

let root, html;
before(() => { root = shopApp(); scanAndBuild(root); html = fs.readFileSync(path.join(root, 'floorplan', 'index.html'), 'utf8'); });
after(() => cleanup(root));

/** The savedAnswers() factory from the built page, over a pretend store like the viewer's. */
function loadList(storage) {
  const src = /\/\* saved-answers:start \*\/([\s\S]*?)\/\* saved-answers:end \*\//.exec(html);
  assert.ok(src, 'the page has the saved-answers list code');
  const make = new Function(`${src[1]}; return savedAnswers;`)();
  return (key = 'saved:shop') => make(storage, key);
}
function fakeStorage() {
  const m = new Map();
  return { get: (k, d) => { try { return JSON.parse(m.get(k)) ?? d; } catch { return d; } }, set: (k, v) => m.set(k, JSON.stringify(v)), raw: m };
}
const answer = (question, text = 'An answer.') => ({ title: 'T', answer: text, items: [{ id: 'a', note: '' }], steps: [], followups: [], question });

test('saving keeps the newest first, and saving the same question again replaces the older answer', () => {
  const list = loadList(fakeStorage())();
  list.add(answer('How do orders work?'));
  list.add(answer('Where are payments?'));
  list.add(answer('How do orders work?', 'A newer answer.'));
  assert.deepEqual(list.items().map((a) => a.question), ['How do orders work?', 'Where are payments?']);
  assert.equal(list.items()[0].answer, 'A newer answer.');
  assert.equal(list.has('How do orders work?'), true);
});

test('each saved answer can be removed on its own', () => {
  const list = loadList(fakeStorage())();
  list.add(answer('One?'));
  list.add(answer('Two?'));
  list.remove('One?');
  assert.deepEqual(list.items().map((a) => a.question), ['Two?']);
});

test('the list survives a reload, and whether it is shown is kept too', () => {
  const storage = fakeStorage();
  const first = loadList(storage)();
  first.add(answer('Kept?'));
  first.setOpen(false);
  const again = loadList(storage)();
  assert.deepEqual(again.items().map((a) => a.question), ['Kept?']);
  assert.equal(again.open(), false);
});

test('a finished answer has a Save button; progress lines do not', () => {
  assert.match(html, /function renderAnswer\(a\) \{[\s\S]*?sheetShell\(a\.question, [\s\S]*?, a\);/);
  assert.match(html, /\$\{answer \? `<button class="btn icon[^`]*" data-act="save"/);
});

test('the list sits at the left above the zoom buttons, the Ask bar narrows while it is open, and it is left out of exports and phones', () => {
  assert.match(html, /<div id="saved" class="glass" hidden><\/div>/);
  assert.match(html, /#saved \{ position: absolute; left: 16px; bottom: 66px;/);
  assert.match(html, /body\.saved-open #ask \{ left: 252px; transform: none;/);
  assert.match(html, /body\.exported #saved \{ display: none; \}/);
  assert.match(html, /aria-label="Delete saved answer"/);
});

test('each entry records its id, time and cards; each map has its own list; bad stored text is dropped', () => {
  const storage = fakeStorage();
  const load = loadList(storage);
  load().add(answer('Where?'));
  const [a] = load().items();
  assert.equal(typeof a.id, 'string');
  assert.ok(!Number.isNaN(Date.parse(a.savedAt)));
  assert.deepEqual(a.nodeIds, ['a']);
  assert.deepEqual(load('saved:other').items(), []);
  storage.raw.set('saved:shop', '{not json');
  assert.deepEqual(load().items(), []);
  storage.set('saved:shop', { items: [null, 5, { id: 1, question: 'x', answer: 'y' }] });
  assert.deepEqual(load().items(), []);
});

test('the list keeps at most 30 answers', () => {
  const list = loadList(fakeStorage())();
  for (let i = 0; i < 40; i++) list.add(answer('Q' + i));
  assert.equal(list.items().length, 30);
});

test('a saved answer keeps stable names, so a rebuild that renumbers endpoints does not reopen other cards', () => {
  const at = html.indexOf('function mapRefs(a, ref)');
  const mapRefs = new Function(`return (${html.slice(at, html.indexOf('\n}', at) + 2)})`)();
  const pinned = mapRefs({ answer: 'See [[r:2]].', items: [{ id: 'r:2', note: 'n' }], steps: [], followups: [] }, (id) => (id === 'r:2' ? 'route:GET /api/orders' : id));
  assert.equal(pinned.answer, 'See [[route:GET /api/orders]].');
  const live = mapRefs(pinned, (id) => (id === 'route:GET /api/orders' ? 'r:3' : null));
  assert.equal(live.answer, 'See [[r:3]].');
  assert.deepEqual(live.items, [{ id: 'r:3', note: 'n' }]);
  assert.deepEqual(mapRefs(pinned, () => null).items, []);
  assert.match(html, /closeSheet\(\); \/\/ on a phone the open details sheet hides the answer card/);
});
