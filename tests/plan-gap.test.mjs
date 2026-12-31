// The plan next to the code (lib/plan-gap.mjs, ui/47-plan-gap.js): what a blueprint planned that exists, moved or is
// missing, on both kinds of map, and mapping an app that is only half built.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO, SKILL, lib, makeProject, run, readGraph, readJson, writeJson, cleanup } from './helpers.mjs';

const { comparePlan } = await lib('plan-gap.mjs');
const FIXTURE = path.join(REPO, 'tests', 'fixtures', 'blueprint');

// part of the Pawprint plan, built: one endpoint short, one file moved, one endpoint open, one file nobody planned
const HALF = {
  'package.json': JSON.stringify({ name: 'pawprint', type: 'module', dependencies: { express: '^4' } }),
  'web/app/page.tsx': "import { WalkerCard } from '../shared/WalkerCard';\nexport default function Home() { fetch('/api/walkers'); return <WalkerCard />; }\n",
  'web/shared/WalkerCard.tsx': 'export const WalkerCard = () => null;\n',
  'web/app/gift/page.tsx': 'export default function Gift() { return null; }\n',
  'api/src/server.ts': "import express from 'express';\nimport bookings from './routes/bookings';\nconst app = express();\napp.use('/api/bookings', bookings);\napp.listen(3000);\n",
  'api/src/routes/bookings.ts': "import { Router } from 'express';\nimport { requireAuth } from '../auth';\nconst r = Router();\nr.get('/', requireAuth, (req, res) => res.json([]));\nr.post('/', (req, res) => res.json(req.body));\nexport default r;\n",
  'api/src/auth.ts': "import jwt from 'jsonwebtoken';\nexport function requireAuth(req, res, next) { const t = req.headers.authorization; if (!t) return res.status(401).end(); req.user = jwt.verify(t, process.env.JWT_SECRET); next(); }\n",
};
function project(files = HALF) {
  const root = makeProject(files);
  fs.cpSync(FIXTURE, root, { recursive: true });
  return root;
}
const drawPlan = (root) => { run('plan.mjs', root); return run('build.mjs', root, '--no-claude-md'); };
const fileOf = (gap, p) => gap.parts.flatMap((x) => x.files).find((f) => f.p === p);

test('a blueprint with no code yet: nothing built, and the map still has its comparison', () => {
  const root = project({});
  try {
    assert.match(drawPlan(root), /PLAN AND CODE {2}0 of 21 planned files exist · 0 of 11 planned endpoints/);
    const { gap } = readGraph(root);
    assert.equal(gap.side, 'plan');
    assert.equal(gap.source, 'docs/prd.md');
    assert.equal(gap.files.missing, 21);
    assert.equal(gap.extra.fileCount, 0);
  } finally { cleanup(root); }
});

test('a half-built app gives the same answer on the blueprint and on the map of its code', () => {
  const root = project();
  try {
    drawPlan(root);
    const onPlan = readGraph(root).gap;
    run('refresh.mjs', root, '--from-code');
    const g = readGraph(root), onCode = g.gap;
    assert.ok(!g.meta.blueprint);
    assert.equal(onCode.side, 'code');
    for (const gap of [onPlan, onCode]) {
      assert.deepEqual(gap.files, { planned: 21, built: 2, partial: 1, moved: 1, missing: 17 });
      assert.equal(fileOf(gap, 'web/app/page.tsx').s, 'built');
      assert.equal(fileOf(gap, 'web/components/WalkerCard.tsx').at, 'web/shared/WalkerCard.tsx');
      const booking = fileOf(gap, 'api/src/routes/bookings.ts');
      assert.equal(booking.s, 'partial');
      assert.deepEqual(booking.eps.map((e) => `${e.m} ${e.p} ${e.s}`), ['POST /api/bookings built', 'GET /api/bookings built', 'POST /api/bookings/:id/cancel missing']);
      assert.deepEqual(gap.extra.files.map((f) => f.p), ['api/src/auth.ts', 'web/app/gift/page.tsx']);
    }
    // every row has a card on the map, whichever side has the thing itself
    for (const gap of [onPlan, onCode]) for (const f of [...gap.parts.flatMap((p) => p.files), ...gap.extra.files]) assert.ok(f.ref, f.p);
    assert.equal(fileOf(onCode, 'jobs/reminders.ts').ref, 'f:jobs/reminders.ts');
    // a moved file is one card, known by the path of the side the map was drawn from
    assert.equal(fileOf(onCode, 'web/components/WalkerCard.tsx').ref, 'f:web/shared/WalkerCard.tsx');
    assert.equal(fileOf(onPlan, 'web/components/WalkerCard.tsx').ref, 'f:web/components/WalkerCard.tsx');
    assert.equal(onCode.endpoints.open, 1);
    assert.equal(onPlan.endpoints.open, 1);
  } finally { cleanup(root); }
});

test('an endpoint planned for signed-in people that Health finds open is called out', () => {
  const root = project();
  try {
    drawPlan(root);
    run('refresh.mjs', root, '--from-code');
    const { gap } = readGraph(root);
    const [post, get] = fileOf(gap, 'api/src/routes/bookings.ts').eps;
    assert.equal(post.open, true);
    assert.equal(get.open, undefined);
    assert.equal(gap.endpoints.open, 1);
  } finally { cleanup(root); }
});

test('flows and links to planned files that aren’t built yet are left out; a real mistake still stops the build', () => {
  const root = project();
  try {
    drawPlan(root);
    assert.match(run('refresh.mjs', root, '--from-code'), /point at planned files or endpoints that aren't built yet/);
    const f = path.join(root, 'floorplan', 'architecture.json');
    const arch = readJson(f);
    arch.flows[0].steps[0].node = 'web/app/typo.tsx';
    writeJson(f, arch);
    assert.throws(() => run('build.mjs', root, '--no-claude-md'), (e) => /web\/app\/typo\.tsx" is neither a node id nor a scanned file/.test(e.stdout));
  } finally { cleanup(root); }
});

test('a broken plan.json never stops a map of the code', () => {
  const root = project();
  try {
    drawPlan(root);
    run('refresh.mjs', root, '--from-code');
    // the flow for the plan would be a mistake without a plan to explain it
    const f = path.join(root, 'floorplan', 'architecture.json');
    const { flows, edges, ...arch } = readJson(f);
    writeJson(f, arch);
    for (const text of ['{ not json', '{"files":[]}']) {
      fs.writeFileSync(path.join(root, 'floorplan', 'plan.json'), text);
      assert.match(run('build.mjs', root, '--no-claude-md'), /plan\.json (is not valid JSON|has 1 problem)/);
      assert.ok(!('gap' in readGraph(root)));
    }
  } finally { cleanup(root); }
});

test('copies to share leave the comparison out', () => {
  const root = project();
  try {
    drawPlan(root);
    run('build.mjs', root, '--no-claude-md', '--artifact');
    const dir = path.join(root, 'floorplan'), out = path.join(dir, 'shared.html');
    execFileSync(process.execPath, [path.join(dir, 'serve.mjs'), '--export', out, '--include', 'flows,notes,health'], { stdio: 'pipe' });
    assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /"gap":\{/);
    for (const f of [out, path.join(dir, 'artifact.html')]) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /"gap":\{/);
  } finally { cleanup(root); }
});

const scanOf = (files, routes = []) => ({ files: files.map((p) => ({ path: p, category: 'code' })), routes: routes.map(([method, p, file]) => ({ method, path: p, file })) });
const compare = (plan, code) => comparePlan({ plan, code, side: 'code', ownerOf: () => 'a' }).gap;

test('a file counts as moved only when there is one candidate and its name says something', () => {
  const at = (planned, found) => compare(scanOf(planned), scanOf(found)).parts[0].files[0].at;
  assert.equal(at(['src/billing.ts'], ['lib/billing.ts']), 'lib/billing.ts');
  assert.equal(at(['src/billing.ts'], ['lib/billing.ts', 'old/billing.ts']), undefined);
  assert.equal(at(['a/billing.ts', 'b/billing.ts'], ['lib/billing.ts']), undefined);
  for (const n of ['index.ts', 'page.tsx', 'route.ts', '__init__.py', '+page.svelte']) assert.equal(at([`a/${n}`], [`b/${n}`]), undefined, n);
});

test('a file planned with endpoints isn’t taken for a namesake that has none of them', () => {
  const plan = scanOf(['routes/auth.ts'], [['POST', '/login', 'routes/auth.ts']]);
  assert.equal(compare(plan, scanOf(['lib/auth.ts'])).parts[0].files[0].s, 'missing');
  assert.equal(compare(plan, scanOf(['api/auth.ts'], [['POST', '/login', 'api/auth.ts']])).parts[0].files[0].s, 'moved');
});

test('an endpoint matches whatever its changing parts are called, and in whichever style', () => {
  const s = (p, q, m = 'GET') => compare(scanOf(['a.ts'], [['GET', p, 'a.ts']]), scanOf(['a.ts'], [[m, q, 'a.ts']])).parts[0].files[0].eps[0].s;
  for (const q of ['/o/:orderId', '/o/{id}', '/o/[id]', '/o/<int:id>']) assert.equal(s('/o/:id', q), 'built', q);
  assert.equal(s('/o/:id', '/o/:id', 'ANY'), 'built');
  assert.equal(s('/o/:id', '/o/:id', 'POST'), 'missing');
  assert.equal(s('/o/:id', '/o'), 'missing');
});

test('tests are not listed as unplanned, and a map without a plan has no comparison or switch', () => {
  assert.equal(compare(scanOf(['a.ts']), scanOf(['a.ts', 'a.test.ts'])).extra.fileCount, 0);
  const root = makeProject(HALF, { arch: { project: { name: 'P', summary: 'A shop.' }, nodes: [{ id: 'all', label: 'All', kind: 'service', summary: 'It.', paths: ['**'] }] } });
  try {
    run('scan.mjs', root); run('build.mjs', root, '--no-claude-md');
    assert.ok(!('gap' in readGraph(root)));
  } finally { cleanup(root); }
  assert.match(fs.readFileSync(path.join(SKILL, 'assets', 'ui', '47-plan-gap.js'), 'utf8'), /if \(!gap \|\|/);
});

test('the other side is a whole map: its files, endpoints and connections, under ids the map already uses', () => {
  const root = project();
  try {
    drawPlan(root);
    const plan = readGraph(root);
    run('refresh.mjs', root, '--from-code');
    const code = readGraph(root);
    for (const g of [plan, code]) {
      const { other } = g.gap, own = new Set(g.files.map((f) => f.p));
      const files = new Set([...own, ...other.files.map((f) => f.p)]);
      // 21 planned, and the 2 nobody planned; the moved file isn't counted twice
      assert.equal(files.size, 23);
      const numbers = new Set([...g.routes.keys(), ...other.routes.map((r) => r.i)]);
      assert.equal(numbers.size, 11);
      for (const l of other.links) for (const id of [l.a, l.b]) assert.ok(id.startsWith('n:') || files.has(id.slice(2)), id);
      // the graph itself is only its own side: refresh, Health, Ask and shared copies read these
      assert.ok(!g.files.some((f) => f.ghost));
    }
    assert.equal(plan.files.length, 21);
    assert.equal(code.files.length, 6);
    // the plan's connections are there for the Blueprint lens of a map of the code: a planned page calls the server
    assert.ok(code.gap.other.links.some((l) => l.k === 'http' && l.a.startsWith('f:web/app/bookings')));
    // and flows are whole there, with steps that aren't built yet
    assert.equal(code.gap.flows[0].steps.length, 5);
    assert.ok((code.flows[0]?.steps.length || 0) < 5);
  } finally { cleanup(root); }
});

test('refreshing a half-built map again reports no phantom changes from the plan', () => {
  const root = project();
  try {
    drawPlan(root);
    run('refresh.mjs', root, '--from-code');
    assert.match(run('refresh.mjs', root), /files {3}\+0 new · −0 deleted · 0 moved\/renamed/);
  } finally { cleanup(root); }
});

test('the map has two lenses and no full-screen list; pictures leave the comparison out', () => {
  const ui = (n) => fs.readFileSync(path.join(SKILL, 'assets', 'ui', n), 'utf8');
  const viewer = fs.readFileSync(path.join(SKILL, 'assets', 'viewer.html'), 'utf8');
  assert.match(ui('47-plan-gap.js'), /SC\.setLens\(ev\.target\.value\)/);
  assert.doesNotMatch(ui('47-plan-gap.js'), /plan-gap'|#plan-gap/);
  assert.match(viewer, /if \(GAP && lens !== GAP\.side\) p\.set\('lens', lens\);/);
  assert.match(ui('60-export.js'), /'\.gap-b, \.node\[data-ghost\]'/);
});

test('planned files that no part claims still get a place, and never stop the map of the code', () => {
  const root = project();
  try {
    drawPlan(root);
    writeJson(path.join(root, 'floorplan', 'architecture.json'), { project: { name: 'P', summary: 'A shop.' }, nodes: [{ id: 'api', label: 'Main server', kind: 'service', summary: 'It.', paths: ['api/**', 'web/**'] }] });
    run('refresh.mjs', root, '--from-code');
    const g = readGraph(root);
    assert.ok(!g.meta.blueprint, 'the map is of the code');
    assert.ok(!g.nodes.some((n) => n.id === 'unassigned'), 'its own parts are unchanged');
    assert.deepEqual(g.gap.nodes.map((n) => n.id), ['unassigned']);
    assert.equal(g.gap.other.files.find((f) => f.p === 'jobs/reminders.ts').n, 'unassigned');
  } finally { cleanup(root); }
});

test('a file card with two marks gives them the room its size would take', () => {
  assert.match(fs.readFileSync(path.join(SKILL, 'assets', 'viewer.html'), 'utf8'), /\.card\.file \.foot:has\(\.gap-b \+ \.gap-b\) \.meta \{ display: none; \}/);
});
