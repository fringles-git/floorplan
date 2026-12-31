// Step 5: the generated tour, concept detection, the three views, and maps from before any of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lib, makeProject, scanAndBuild, readGraph, readJson, cleanup, SKILL } from './helpers.mjs';

const { orderParts, buildAutoTour } = await lib('tour.mjs');
const { findConcepts } = await lib('concepts.mjs');
const part = (id, kind = 'service') => ({ id, kind, label: id, summary: '', parent: null });
const uses = (...pairs) => pairs.map(([from, to]) => ({ from, to }));

test('parts come in dependency order, not alphabetical', () => {
  const parts = [part('alpha', 'library'), part('mid'), part('zed', 'ui')];
  assert.deepEqual(orderParts(parts, uses(['zed', 'mid'], ['mid', 'alpha'])).map((p) => p.id), ['zed', 'mid', 'alpha']);
  // even when kind would say otherwise
  const same = [part('a'), part('b'), part('c')];
  assert.deepEqual(orderParts(same, uses(['c', 'b'], ['b', 'a'])).map((p) => p.id), ['c', 'b', 'a']);
});

test('a cycle stays together, after what uses it and before what it uses', () => {
  const parts = [part('a-store', 'data'), part('b-loop'), part('c-loop', 'worker'), part('z-web', 'ui')];
  const order = orderParts(parts, uses(['z-web', 'c-loop'], ['c-loop', 'b-loop'], ['b-loop', 'c-loop'], ['b-loop', 'a-store']));
  assert.deepEqual(order.map((p) => p.id), ['z-web', 'b-loop', 'c-loop', 'a-store']);
  assert.deepEqual(order.map((p) => p.depth), [0, 1, 1, 2]);
});

test('ties go to the entrypoint, and the input order never matters', () => {
  const parts = [part('api'), part('jobs'), part('web', 'ui')];
  assert.deepEqual(orderParts(parts, [], new Set(['jobs'])).map((p) => p.id), ['jobs', 'web', 'api']);
  assert.deepEqual(orderParts(parts.slice().reverse(), []), orderParts(parts, []));
});

test('a big map still gets a short tour, with outside services last', () => {
  const nodes = Array.from({ length: 14 }, (_, i) => part('p' + String(i).padStart(2, '0')));
  const links = nodes.slice(1).map((n, i) => ({ a: 'n:' + nodes[i].id, b: 'n:' + n.id, k: 'import' }));
  const steps = buildAutoTour({ project: { name: 'Big' }, nodes: [...nodes, part('stripe', 'external'), part('tests', 'test')], files: [], links });
  assert.equal(steps.length, 8);
  assert.equal(steps[0].ref, 'root');
  assert.equal(steps.at(-1).ref, 'n:stripe');
  assert.ok(!steps.some((s) => s.ref === 'n:tests'));
});

const samples = {
  middleware: ['api/app.js', 'app.use(cors());'],
  webhook: ['api/pay.js', 'const e = stripe.webhooks.constructEvent(body, sig, key);'],
  scheduled: ['jobs/nightly.js', "cron.schedule('0 3 * * *', run);"],
  'auth-guard': ['api/me.py', '@login_required'],
  rls: ['db/policies.sql', 'alter table orders enable row level security;'],
  optimistic: ['web/cart.tsx', 'const [items, add] = useOptimistic(list);'],
  cache: ['web/data.ts', "revalidatePath('/orders');"],
  retry: ['lib/fetch.py', 'for attempt in range(3):'],
};
for (const [id, [file, line]] of Object.entries(samples)) test(`concept detection: ${id}`, () => {
  assert.deepEqual(findConcepts('\n' + line + '\n', file), [{ c: id, l: 2 }]);
});

test('concept detection leaves out comments, tests, long lines and ordinary code', () => {
  assert.deepEqual(findConcepts('// app.use(cors());\n# @login_required\nconst total = 1 + 2;', 'a.js'), []);
  assert.deepEqual(findConcepts('app.use(cors());', 'tests/app.test.js'), []);
  assert.deepEqual(findConcepts('app.use(cors());' + ' '.repeat(600), 'a.js'), []);
});

const files = {
  'zweb/main.js': "import { orders } from '../mapi/orders.js';\nexport const show = () => orders();\n",
  'mapi/orders.js': "import { rows } from '../adb/rows.js';\nexport async function orders() {\n  for (let attempt = 0; attempt < 3; attempt++) return rows();\n}\n",
  'adb/rows.js': 'export const rows = () => [];\n',
};
const node = (id, kind) => ({ id, label: id, kind, summary: 'A part.', paths: [id + '/**'] });
const arch = { project: { name: 'Shop', summary: 'A shop.' }, nodes: [node('adb', 'data'), node('mapi', 'service'), node('zweb', 'ui')] };

test('a build without a written tour gets the generated one, and leaves architecture.json alone', () => {
  const root = makeProject(files, { arch });
  try {
    const before = fs.readFileSync(path.join(root, 'floorplan', 'architecture.json'), 'utf8');
    scanAndBuild(root);
    const g = readGraph(root);
    assert.deepEqual(g.tour, []);
    assert.deepEqual(g.autoTour.map((s) => s.ref), ['root', 'n:zweb', 'n:mapi', 'n:adb']);
    assert.deepEqual(g.files.find((f) => f.p === 'mapi/orders.js').cc, [['retry', 3]]);
    assert.ok(!('cc' in g.files.find((f) => f.p === 'adb/rows.js')));
    assert.equal(fs.readFileSync(path.join(root, 'floorplan', 'architecture.json'), 'utf8'), before);
  } finally { cleanup(root); }
});

test('a written tour and written flows are kept as they are', () => {
  const root = makeProject(files, { arch: { ...arch,
    tour: [{ node: 'adb', title: 'Data first' }, { node: 'zweb', title: 'Then the site' }],
    flows: [{ id: 'order', title: 'An order', steps: [{ node: 'zweb', note: 'open' }, { node: 'mapi', note: 'ask' }] }] } });
  try {
    scanAndBuild(root);
    const g = readGraph(root);
    assert.deepEqual(g.tour.map((s) => s.title), ['Data first', 'Then the site']);
    assert.ok(!('autoTour' in g));
    assert.deepEqual(g.flows.map((f) => f.title), ['An order']);
  } finally { cleanup(root); }
});

test('a shared copy carries the generated tour only when flows are included', () => {
  const root = makeProject(files, { arch });
  try {
    scanAndBuild(root);
    const out = path.join(root, 'floorplan', 'shared.html');
    const share = (include) => {
      execFileSync(process.execPath, [path.join(root, 'floorplan', 'serve.mjs'), '--export', out, '--include', include], { stdio: 'pipe' });
      return fs.readFileSync(out, 'utf8');
    };
    assert.match(share('flows,notes'), /"autoTour":/);
    assert.doesNotMatch(share('notes'), /"autoTour":/);
  } finally { cleanup(root); }
});

const asset = (p) => fs.readFileSync(path.join(SKILL, 'assets', p), 'utf8');

test('View as offers the three views as radio buttons, in the View menu and on the Settings page', () => {
  const html = asset('viewer.html'), settings = asset('ui/65-settings.js');
  for (const [id, name] of [['overview', 'Overview'], ['learn', 'Learn'], ['deep', 'Deep Dive']]) assert.ok(html.includes(`['${id}', '${name}',`), name);
  assert.match(settings, /id: 'persona', page: 'map', view: 'View as', name: 'View as'[^\n]*choices: SC\.personas/);
  assert.match(settings, /<input type="radio" name="\$\{at\}-\$\{p\.id\}"/);
  assert.match(html, /store\.set\('persona', persona\)/);
});

test('developer terms belong to Deep Dive, and an older saved choice still counts', () => {
  const html = asset('viewer.html');
  assert.match(html, /const technical = \(\) => persona === 'deep';/);
  assert.match(html, /store\.get\('technical', G\.meta\?\.audience === 'developers'\) \? 'deep' : 'learn'/);
});

test('Overview leaves out endpoints, architecture badges and the diff overlay, on the page and in exports', () => {
  const html = asset('viewer.html');
  assert.match(html, /persona === 'overview' && k\.startsWith\('r:'\)/);
  assert.match(html, /html\[data-persona="overview"\] \.arch-count/);
  assert.match(html, /diffShown = diffWanted && persona !== 'overview'/);
  assert.match(asset('ui/60-export.js'), /svg\.fp-export\.fp-overview \.arch-count/);
});

test('every concept the scan can find has words in the viewer, and they show in Learn only', async () => {
  const { CONCEPT_IDS } = await lib('concepts.mjs');
  const src = asset('ui/45-concepts.js');
  for (const id of CONCEPT_IDS) assert.match(src, new RegExp(`(?:^|\\s)'?${id}'?: \\['`, 'm'), id);
  assert.match(src, /SC\.persona\(\) !== 'learn'/);
});

test('the tour uses a written tour first, then the generated one, then the old fallback', () => {
  assert.match(asset('ui/40-tour.js'), /own\.length >= 2 \? own : ordered\.length >= 2 \? ordered\.map[^\n]*: autoSteps\(\)/);
});
