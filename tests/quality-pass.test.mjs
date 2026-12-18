// The 0.12.0 quality pass: services that start a flow (Stripe webhooks, pg_cron) lead the layout instead of trailing it,
// the Health toggle and its three action buttons are laid out and coloured on purpose, and a map of Markdown notes talks
// about notes, headings and links. The page's own code runs here (no browser): the real layout engine, the page's layer
// rule, and the CSS it ships.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { SKILL, shopApp, makeProject, run, readGraph, readJson, writeJson, cleanup } from './helpers.mjs';

const roots = [];
after(() => roots.forEach(cleanup));
const viewer = fs.readFileSync(path.join(SKILL, 'assets', 'viewer.html'), 'utf8');
const healthJs = fs.readFileSync(path.join(SKILL, 'assets', 'ui', '20-health.js'), 'utf8');
const ELK = createRequire(import.meta.url)(path.join(SKILL, 'assets', 'vendor', 'elk.bundled.js'));

const externalLayer = (() => {
  const a = viewer.indexOf('// ---------- layer rules ----------'), b = viewer.indexOf('// ---------- end: layer rules ----------');
  assert.ok(a > 0 && b > a, 'the page has its layer rule between the expected markers');
  return vm.runInNewContext(viewer.slice(a, b) + '\n;externalLayer');
})();

/** The same options the page gives the layout engine, with its layer rule applied to outside services. */
async function place(nodes, edges) {
  const sent = new Map(), got = new Map();
  for (const [a, b] of edges) { sent.set(a, (sent.get(a) || 0) + 1); got.set(b, (got.get(b) || 0) + 1); }
  const res = await new ELK().layout({
    id: 'g',
    children: nodes.map(([id, external]) => {
      const layer = external ? externalLayer(sent.get(id), got.get(id)) : null;
      return { id, width: 200, height: 80, ...(layer ? { layoutOptions: { 'elk.layered.layering.layerConstraint': layer } } : {}) };
    }),
    edges: edges.map(([a, b], i) => ({ id: `e${i}`, sources: [a], targets: [b] })),
    layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL' },
  });
  return Object.fromEntries(res.children.map((c) => [c.id, c.x]));
}

test('an outside service that only starts things leads; one that only receives trails; one that does both is left to the layout', () => {
  assert.equal(externalLayer(2, undefined), 'FIRST');
  assert.equal(externalLayer(undefined, 3), 'LAST');
  assert.equal(externalLayer(undefined, undefined), 'LAST');
  assert.equal(externalLayer(1, 1), null);
});

test('Stripe webhooks and pg_cron sit before the server they start, the database after it, and no layout is rejected', async () => {
  const x = await place(
    [['web'], ['api'], ['stripe', true], ['pgcron', true], ['db', true]],
    [['web', 'api'], ['stripe', 'api'], ['pgcron', 'api'], ['api', 'db']],
  );
  assert.ok(x.stripe < x.api, `Stripe (${x.stripe}) starts the webhook flow, so it sits left of the server (${x.api})`);
  assert.ok(x.pgcron < x.api, `pg_cron (${x.pgcron}) starts the job, so it sits left of the server (${x.api})`);
  assert.ok(x.db > x.api, 'the database still trails the server');
  // Stripe also gets charged by the server: sending and receiving at once is a cycle the engine must still accept
  const both = await place([['api'], ['stripe', true]], [['stripe', 'api'], ['api', 'stripe']]);
  assert.equal(typeof both.stripe, 'number');
});

test('flows that begin at an outside service or a scheduler build, and keep that start', () => {
  const root = shopApp();
  roots.push(root);
  const file = path.join(root, 'floorplan', 'architecture.json');
  const arch = readJson(file);
  arch.nodes.push(
    { id: 'stripe', label: 'Stripe', kind: 'external', summary: 'Takes card payments.', hosts: ['api.stripe.com'] },
    { id: 'pgcron', label: 'pg_cron', kind: 'external', summary: 'Runs the nightly clean-up.' },
  );
  arch.edges = [
    { from: 'stripe', to: 'api', kind: 'http', label: 'webhooks' },
    { from: 'pgcron', to: 'api', kind: 'call', label: 'nightly job' },
    { from: 'api', to: 'stripe', kind: 'http', label: 'charges' },
  ];
  arch.flows = [
    { id: 'pay', title: 'A payment comes in', steps: [{ node: 'stripe', note: 'Sends the webhook' }, { node: 'api', note: 'Marks it paid' }] },
    { id: 'nightly', title: 'Nightly clean-up', steps: [{ node: 'pgcron', note: 'Fires at 2am' }, { node: 'api', note: 'Runs it' }] },
  ];
  writeJson(file, arch);
  run('scan.mjs', root);
  run('build.mjs', root, '--no-claude-md');
  const g = readGraph(root);
  assert.deepEqual(g.flows.map((f) => f.steps[0].ref), ['n:stripe', 'n:pgcron']);
  assert.ok(g.links.some((l) => l.a === 'n:stripe' && l.b === 'n:api') && g.links.some((l) => l.a === 'n:pgcron' && l.b === 'n:api'), 'the edges out of both start at the outside service');
  assert.match(fs.readFileSync(path.join(root, 'floorplan', 'index.html'), 'utf8'), /layer rules/);
});

test('the Health toggle sets its own padding, and the first-child rule leaves it alone', () => {
  assert.match(viewer, /\.sec:first-child:not\(\.hc-tabs\) \{ padding-top: 22px; \}/);
  assert.match(healthJs, /\.sec\.hc-tabs \{[^}]*margin: 14px 20px 14px; padding: 4px;/);
  assert.doesNotMatch(healthJs, /\n\s+\.hc-tabs \{/, 'the old rule lost to .sec:first-child and left 22px of dead space above the buttons');
});

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const over = ([r, g, b, a], base) => [r, g, b].map((v, i) => v * a + base[i] * (1 - a));

test('Show on map, Fix with Claude and Not a problem each have their own colour, and every one is readable in light and dark', () => {
  for (const sel of ['data-hc-show', 'data-hc-fix', 'data-hc-dismiss']) assert.match(healthJs, new RegExp(`\\.hc-a \\.btn\\[${sel}\\][^{]*\\{ background: `), `${sel} has its own rule`);
  const pick = (re, from = healthJs) => { const m = re.exec(from); assert.ok(m, String(re)); return m; };
  const darkInfo = pick(/:root \{ --hc-info-bg: rgba\((\d+), (\d+), (\d+), ([\d.]+)\); --hc-info-text: (#[0-9a-f]{6});/);
  const lightInfo = pick(/\[data-theme="light"\] \{ --hc-info-bg: rgba\((\d+), (\d+), (\d+), ([\d.]+)\); --hc-info-text: (#[0-9a-f]{6});/);
  const rgba = (m) => [+m[1], +m[2], +m[3], +m[4]];
  assert.ok(contrast(hex(darkInfo[5]), over(rgba(darkInfo), hex('#191919'))) >= 4.5, 'info buttons read on the dark surface');
  assert.ok(contrast(hex(lightInfo[5]), over(rgba(lightInfo), hex('#ffffff'))) >= 4.5, 'info buttons read on the light surface');
  // the amber button borrows the page's warning tokens: check what the page defines
  const darkWarn = pick(/--warn-bg: rgba\((\d+), (\d+), (\d+), ([\d.]+)\); --warn-text: (#[0-9a-f]{6});/, viewer);
  const lightRoot = viewer.slice(viewer.indexOf(':root[data-theme="light"] {'));
  const lightWarn = pick(/--warn-bg: rgba\((\d+), (\d+), (\d+), ([\d.]+)\); --warn-text: (#[0-9a-f]{6});/, lightRoot);
  const mk = (m) => [+m[1], +m[2], +m[3], +m[4]];
  assert.ok(contrast(hex(darkWarn[5]), over(mk(darkWarn), hex('#191919'))) >= 4.5);
  assert.ok(contrast(hex(lightWarn[5]), over(mk(lightWarn), hex('#ffffff'))) >= 4.5);
  // the action button is the solid one every primary button uses
  assert.match(healthJs, /data-hc-fix\][^{]*\{ background: var\(--on\); color: var\(--on-text\); \}/);
});

test('a map of Markdown notes counts notes, headings and links in its panel, never files, lines and endpoints', () => {
  assert.match(viewer, /const NOTES = !!G\.meta\.knowledge;/);
  assert.match(viewer, /PLAN \? 'Blueprint' : NOTES \? 'Notes' : 'Codebase'/);
  for (const word of ["'notes'", '<span>headings</span>', '<span>links</span>', "'linked from'"]) assert.ok(viewer.includes(word), `${word} is shown for notes`);
  const root = makeProject({
    'wiki/index.md': '---\ntags: [guide]\n---\n# Home\n\nSee [[Setup]] and [[Missing]].\n\n## Next\n',
    'wiki/Setup.md': '# Setup\n\nBack to [[Home]]. [Docs](docs/Usage.md)\n',
    'wiki/docs/Usage.md': '# Usage\n\n## Tips\n',
  });
  roots.push(root);
  run('build.mjs', path.join(root, 'wiki'), '--knowledge', path.join(root, 'wiki'), '--no-claude-md');
  const g = readJson(path.join(root, 'wiki', 'floorplan', 'graph.json'));
  assert.ok(g.meta.knowledge.pages >= 3 && g.meta.knowledge.links >= 3, 'the page has the numbers its panel shows');
  assert.ok(g.files.reduce((n, f) => n + (f.s || []).length, 0) >= 4, 'and the headings to count');
});

test('outside services connected to each other are still laid out', async () => {
  const cases = {
    'one way': [['a', 'b']],
    'both ways': [['a', 'b'], ['b', 'a']],
    'a chain': [['a', 'b'], ['b', 'c']],
    'a loop of three': [['a', 'b'], ['b', 'c'], ['c', 'a']],
  };
  for (const [name, edges] of Object.entries(cases)) {
    const ids = [...new Set(edges.flat())];
    const x = await place(ids.map((id) => [id, true]), edges);
    for (const id of ids) assert.equal(typeof x[id], 'number', `${name}: ${id} is placed`);
  }
});
