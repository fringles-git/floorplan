// Vercel serverless functions: each file under a Vercel project's api/ folder is an endpoint at its own address,
// with the methods its handler branches on; _ folders and files that export no handler aren't endpoints, a
// vercel.json rewrite adds an address, the website's requests reach the functions, and Health judges each by its own
// code. A Next.js project, or an api/ folder of a project that isn't on Vercel, is left alone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { lib, makeProject, run, readGraph, routeKeys, openEndpoints, cleanup, timedMs, controlMs, benignText, assertWithinBudget } from './helpers.mjs';

const { vercelRoutes } = await lib('vercel.mjs');
const ARCH = { arch: { project: { name: 'goals', summary: 'Test fixture.' }, nodes: [
  { id: 'api', label: 'API', kind: 'service', summary: 'The functions.', paths: ['api/**'] },
  { id: 'web', label: 'Website', kind: 'ui', summary: 'The site.', paths: ['src/**'] },
] } };

let root, graph, out;
before(() => {
  root = makeProject({
    'package.json': JSON.stringify({ name: 'goals' }),
    'vercel.json': JSON.stringify({ rewrites: [
      { source: '/g/:id', destination: '/api/goals/:id' },
      { source: '/v2/(.*)', destination: '/api/legacy.js?from=v2' },
      { source: '/(.*)', destination: '/index.html' },
    ] }),
    'src/goals.js': "export const load = () => fetch('/api/goals');\nexport const save = (id, g) => fetch(`/api/goals/${id}`, { method: 'PUT', body: JSON.stringify(g) });\n",
    'api/goals.js': "import { requireUser } from './_lib/auth.js';\nimport { db } from './_lib/db.js';\n\nexport default async function handler(req, res) {\n  if (req.method !== 'GET') return res.status(405).end();\n  const user = await requireUser(req, res);\n  res.json(await db.query('select 1', [user.id]));\n}\n",
    'api/goals/[id].js': "import { db } from '../_lib/db.js';\nexport default async function handler(req, res) {\n  switch (req.method) {\n    case 'PUT': return res.json(await db.query('update'));\n    case 'DELETE': return res.json(await db.query('delete'));\n    default: return res.status(405).end();\n  }\n}\n",
    'api/team/index.ts': "import { withAuth } from '../_lib/auth.js';\nimport { db } from '../_lib/db.js';\nexport default withAuth(async (req, res) => {\n  if (req.method === 'OPTIONS') return res.end();\n  res.json(await db.query('team'));\n});\n",
    'api/web.ts': "import { db } from './_lib/db.js';\nexport async function POST(request: Request) {\n  // if (!request.headers.get('authorization')) return new Response('', { status: 401 });\n  return Response.json(await db.query('insert'));\n}\n",
    'api/legacy.js': "module.exports = (req, res) => { res.setHeader('x-a', '1'); res.end(process.env.LEGACY_NAME); };\n",
    'api/shared.js': 'export const limit = 10;\n',
    'api/_lib/auth.js': "export async function requireUser(req, res) { if (!req.headers.authorization) { res.status(401).end(); } return { id: 1 }; }\nexport default function withAuth(h) { return h; }\n",
    'api/_lib/db.js': 'export const db = { query: async () => [] };\nexport default db;\n',
    'api/goals.test.js': 'export default function handler() {}\n',
  }, ARCH);
  out = run('scan.mjs', root);
  run('build.mjs', root, '--no-claude-md');
  graph = readGraph(root);
});
after(() => cleanup(root));

test('each file under api/ is an endpoint at its own address, with the methods it answers', () => {
  assert.deepEqual(routeKeys(graph), [
    'ANY /api/legacy', 'ANY /api/team', 'ANY /v2/[...path]',
    'DELETE /api/goals/[id]', 'DELETE /g/[id]',
    'GET /api/goals',
    'POST /api/web',
    'PUT /api/goals/[id]', 'PUT /g/[id]',
  ]);
  assert.match(out, /VERCEL FUNCTIONS {2}5 function\(s\), 9 endpoint\(s\)/);
});

test("the website's requests reach the functions", () => {
  const http = graph.links.filter((l) => l.k === 'http').map((l) => `${l.a.slice(2)} -> ${l.b.slice(2)}`).sort();
  assert.deepEqual(http, ['src/goals.js -> api/goals.js', 'src/goals.js -> api/goals/[id].js']);
});

test('Health judges each function by its own code, and a live function is not an unused file', () => {
  // goals.js calls requireUser, team is wrapped in withAuth; web.ts's check is commented out
  const open = openEndpoints(graph);
  for (const k of ['PUT /api/goals/[id]', 'DELETE /api/goals/[id]', 'POST /api/web']) assert.ok(open.includes(k), k);
  for (const k of ['GET /api/goals', 'ANY /api/team']) assert.ok(!open.includes(k), k);
  assert.ok(graph.health.checked.find((c) => c.check === 'endpoints').ok !== false);
  const unused = graph.health.issues.filter((i) => i.kind === 'unused-file').flatMap((i) => i.items).join(' ');
  assert.doesNotMatch(unused, /api\/(goals|web|legacy|team)/);
});

/** vercelRoutes on files given as { path: text }. */
function routesOf(files, declared = []) {
  const routes = [...declared];
  vercelRoutes(Object.keys(files).map((path) => ({ path })), routes, (p) => files[p] ?? '');
  return routes.filter((r) => r.framework === 'vercel').map((r) => `${r.method} ${r.path}`).sort();
}
const FN = 'export default function handler(req, res) { res.end(); }\n';

test('only Vercel projects: not Next.js, not any api/ folder, not a sample in a test folder', () => {
  assert.deepEqual(routesOf({ 'api/a.js': FN }), []);
  assert.deepEqual(routesOf({ 'package.json': '{"dependencies":{"express":"4"}}', 'api/a.js': FN }), []);
  assert.deepEqual(routesOf({ 'package.json': '{"devDependencies":{"@vercel/node":"5"}}', 'api/a.js': FN }), ['ANY /api/a']);
  assert.deepEqual(routesOf({ 'vercel.json': '{}', 'package.json': '{"dependencies":{"next":"16"}}', 'api/a.js': FN }), []);
  assert.deepEqual(routesOf({ 'tests/app/vercel.json': '{}', 'tests/app/api/a.js': FN }), []);
  assert.deepEqual(routesOf({ 'site/vercel.json': 'not json', 'site/api/index.mjs': FN, 'other/api/b.js': FN }), ['ANY /api']);
});

test('a function running a router keeps its own routes; rewrites only add addresses that lead to a function', () => {
  assert.deepEqual(routesOf({ 'vercel.json': '{}', 'api/index.js': FN }, [{ file: 'api/index.js', method: 'GET', path: '/api/x' }]), []);
  const vercel = JSON.stringify({ rewrites: [
    { source: '/(.*)', destination: '/api/a' }, { source: '/x/:path*', destination: '/api/a' }, { source: '/y', destination: 'https://example.com/api/a' },
    { source: '/z/(\\d+)', destination: '/api/a' }, { source: '/api/a', destination: '/api/a' }, null, 4,
  ] });
  assert.deepEqual(routesOf({ 'vercel.json': vercel, 'api/a.js': FN }), ['ANY /api/a', 'ANY /x/[...path]']);
});

test('methods: the ones named when the others are refused, any when only one is singled out', () => {
  const m = (body) => routesOf({ 'vercel.json': '{}', 'api/a.js': `export default (req, res) => {\n${body}\n};\n` });
  assert.deepEqual(m("if (req.method === 'GET') return res.end(); save();"), ['ANY /api/a']);
  assert.deepEqual(m("if (req.method === 'GET') return list(); if (req.method === 'POST') return save();"), ['GET /api/a', 'POST /api/a']);
  assert.deepEqual(m("if (!['POST', 'PATCH'].includes(req.method)) return res.end();"), ['PATCH /api/a', 'POST /api/a']);
  assert.deepEqual(m("const { method } = req; switch (method) { case 'POST': return save(); case 'DELETE': return drop(); }"), ['DELETE /api/a', 'POST /api/a']);
});

test('a large or hostile function file is read quickly', () => {
  for (const unit of ['export {', '["GET"', "req.method === 'GET' ", 'export default ', 'module.exports =', 'a(']) {
    const src = unit.repeat(Math.ceil((512 * 1024) / unit.length));
    const ms = timedMs(() => routesOf({ 'vercel.json': '{}', 'api/a.js': src }));
    const control = controlMs(() => routesOf({ 'vercel.json': '{}', 'api/a.js': benignText(src.length) }));
    assertWithinBudget(unit, ms, control, 100);
  }
});

const DB = "import { db } from './_lib/db.js';\nimport { requireUser } from './_lib/auth.js';\n";
function project(files, config = {}) {
  const dir = makeProject({
    'package.json': '{"name":"goals"}', 'vercel.json': JSON.stringify(config),
    'api/_lib/auth.js': 'export async function requireUser(req, res) { if (!req.headers.authorization) res.status(401).end(); }\n',
    'api/_lib/db.js': 'export const db = { query: async () => [] };\n',
    'api/safe.js': `${DB}export default async function handler(req, res) {\n  if (req.method !== 'POST') return res.status(405).end();\n  await requireUser(req, res);\n  res.json(await db.query('insert'));\n}\n`,
    ...files,
  }, ARCH);
  try { run('scan.mjs', dir); run('build.mjs', dir, '--no-claude-md'); const g = readGraph(dir); return { keys: routeKeys(g), open: openEndpoints(g) }; } finally { cleanup(dir); }
}

test('a check in one method\'s branch protects that method only', () => {
  const write = "return res.json(await db.query('insert'));";
  const { open } = project({
    'api/branch.js': `${DB}export default async function handler(req, res) {\n  if (req.method === 'GET') {\n    await requireUser(req, res);\n    return res.json({});\n  }\n  if (req.method === 'POST') { ${write} }\n  return res.status(405).end();\n}\n`,
    'api/cases.js': `${DB}export default async function handler(req, res) {\n  switch (req.method) {\n    case 'GET': await requireUser(req, res); return res.json({});\n    case 'PUT':\n    case 'DELETE': ${write}\n    default: return res.status(405).end();\n  }\n}\n`,
    'api/both.js': `${DB}export default async function handler(req, res) {\n  await requireUser(req, res);\n  if (req.method === 'GET') { return res.json({}); } else if (req.method === 'PATCH') { ${write} }\n  res.status(405).end();\n}\n`,
    'api/web.js': `${DB}export async function GET(request) {\n  await requireUser(request);\n  return Response.json({});\n}\nexport async function POST(request) {\n  return Response.json(await db.query('insert'));\n}\n`,
  });
  assert.deepEqual(open.filter((k) => !k.startsWith('GET')), ['DELETE /api/cases', 'POST /api/branch', 'POST /api/web', 'PUT /api/cases']);
});

test('a method singled out to be refused is not one the function answers', () => {
  const { keys } = project({
    'api/logout.js': "export default function handler(req, res) {\n  if (req.method === 'GET') return res.status(405).end();\n  res.end();\n}\n",
    'api/listed.js': "export default function handler(req, res) {\n  if (['GET', 'PUT'].includes(req.method)) return res.status(405).end();\n  res.end();\n}\n",
    'api/allowed.js': "export default function handler(req, res) {\n  if (!['GET', 'PUT'].includes(req.method)) return res.status(405).end();\n  res.end();\n}\n",
  });
  assert.deepEqual(keys, ['ANY /api/listed', 'ANY /api/logout', 'GET /api/allowed', 'POST /api/safe', 'PUT /api/allowed']);
});

test('a handler passed on from another file, and a rewrite of the home page', () => {
  const { keys, open } = project({
    'api/orders.js': "export { default } from '../src/orders.js';\n",
    'api/home.js': "export default function handler(req, res) { res.end('home'); }\n",
    'src/orders.js': "import { db } from '../api/_lib/db.js';\nexport default async function handler(req, res) {\n  if (req.method !== 'DELETE') return res.status(405).end();\n  res.json(await db.query('delete'));\n}\n",
  }, { rewrites: [{ source: '/', destination: '/api/home' }, { source: '/(.*)', destination: '/api/home' }] });
  assert.deepEqual(keys, ['ANY /', 'ANY /api/home', 'DELETE /api/orders', 'POST /api/safe']);
  assert.ok(open.includes('DELETE /api/orders'));
});

test('only a default export is a handler, a rewrite can name one record, and an app elsewhere guards nothing here', () => {
  const { keys, open } = project({
    'api/shared.js': "export { default as database } from '../src/database.js';\n",
    'src/database.js': 'export default { query() {} };\n',
    'api/users/[id].js': "export default function handler(req, res) { if (req.method !== 'GET') return res.status(405).end(); res.end(); }\n",
    'api/users/me.js': "export default function handler(req, res) { if (req.method !== 'PUT') return res.status(405).end(); res.end(); }\n",
    'api/update.js': "import { db } from './_lib/db.js';\nexport default async function handler(req, res) {\n  if (req.method !== 'PATCH') return res.status(405).end();\n  res.json(await db.query('update'));\n}\n",
    'server.js': "import express from 'express';\nconst app = express();\napp.use(requireUser);\napp.post('/app', save);\napp.listen(3000);\n",
  }, { rewrites: [{ source: '/featured', destination: '/api/users/123' }, { source: '/me', destination: '/api/users/me' }, { source: '/none', destination: '/api/users/1/2' }] });
  assert.deepEqual(keys.filter((k) => !/safe/.test(k)).sort(), ['GET /api/users/[id]', 'GET /featured', 'PATCH /api/update', 'POST /app', 'PUT /api/users/me', 'PUT /me']);
  assert.ok(open.includes('PATCH /api/update'));
  assert.ok(!open.includes('POST /app'));
});

test('a method compared without turning the others away leaves every method open, and an unused require checks no one', () => {
  const save = "const { db } = require('./_lib/db.js');\nconst { requireUser } = require('./_lib/auth.js');\nmodule.exports = async (req, res) => {\n  if (req.method !== 'POST') {\n    res.setHeader('Allow', 'POST');\n    return res.status(405).end();\n  }\n";
  const { keys, open } = project({
    'api/extra.js': `${DB}export default async function handler(req, res) {\n  if (req.method !== 'GET') await requireUser(req, res);\n  res.json(await db.query('x'));\n}\n`,
    'api/keyed.js': `${DB}export default async function handler(req, res) {\n  if (req.method !== 'GET' && !req.query.id) return res.status(400).end();\n  res.json(await db.query('x'));\n}\n`,
    'api/unused.js': `${save}  res.json(await db.query('insert'));\n};\n`,
    'api/used.js': `${save}  await requireUser(req, res);\n  res.json(await db.query('insert'));\n};\n`,
  });
  assert.deepEqual(keys.sort(), ['ANY /api/extra', 'ANY /api/keyed', 'POST /api/safe', 'POST /api/unused', 'POST /api/used']);
  assert.ok(open.includes('POST /api/unused') && !open.includes('POST /api/used'));
});

test('a list of methods narrows a function only when the others are refused', () => {
  const fn = (body) => `${DB}export default async function handler(req, res) {\n  ${body}\n  res.json(await db.query('x'));\n}\n`;
  const { keys } = project({
    'api/extra.js': fn("if (['GET'].includes(req.method)) res.setHeader('Cache-Control', 'max-age=60');"),
    'api/signed.js': fn("if (!['GET'].includes(req.method)) await requireUser(req, res);"),
    'api/two.js': fn("if (!['GET', 'POST'].includes(req.method)) return res.status(405).end();"),
    'api/wrapped.js': fn("if (!(['PUT'].includes(req.method))) { return res.status(405).end(); }"),
    'api/known.js': fn("const ok = ['PATCH'].includes(req.method);\n  if (!ok) return res.status(405).end();"),
  });
  assert.deepEqual(keys.filter((k) => !k.includes('/safe')).sort(), ['ANY /api/extra', 'ANY /api/signed', 'GET /api/two', 'PATCH /api/known', 'POST /api/two', 'PUT /api/wrapped']);
});

const functionsOf = (files) => {
  const all = { 'vercel.json': '{}', ...files }, routes = [];
  for (const p of Object.keys(all)) for (const m of all[p].matchAll(/\bapp\.(get|post)\('([^']+)'/g)) routes.push({ file: p, method: m[1].toUpperCase(), path: m[2], line: 1 });
  const before = routes.length;
  vercelRoutes(Object.keys(all).map((p) => ({ path: p })), routes, (p) => all[p] ?? '');
  return routes.slice(before).map((r) => `${r.method} ${r.path} ${r.file}:${r.line}`).sort();
};

test('a function that only runs an app made elsewhere is not an endpoint itself', () => {
  const app = "const express = require('express');\nconst app = express();\napp.post('/orders', save);\nmodule.exports = app;\n";
  for (const entry of ["const app = require('../src/app');\nmodule.exports = app;\n", "module.exports = require('../src/app');\n", "import app from '../src/app.js';\nexport default app;\n", "import app from '../src/app.js';\nexport default (req, res) => app(req, res);\n", "export { default } from '../src/app.js';\n"]) {
    assert.deepEqual(functionsOf({ 'src/app.js': app, 'api/index.js': entry }), [], entry);
  }
  assert.deepEqual(functionsOf({ 'src/routes.js': "app.get('/x', h);\n", 'api/index.ts': "import express from 'express';\nimport routes from '../src/routes.js';\nconst app = express();\napp.use(routes);\nexport default app;\n" }), []);
  // a handler kept elsewhere, or one that uses other code of the project, still is
  assert.deepEqual(functionsOf({ 'src/save.js': 'export default (req, res) => res.end();\n', 'api/save.js': "import save from '../src/save.js';\nexport default save;\n" }), ['ANY /api/save api/save.js:2']);
});

test('methods exported through a list are endpoints, whether kept here or in another file', () => {
  const orders = "export async function GET() {}\nexport async function POST() {}\nexport async function DELETE() {}\n";
  assert.deepEqual(functionsOf({ 'src/orders.ts': orders, 'api/orders.ts': "// orders\nexport { GET, POST } from '../src/orders.js';\n" }), ['GET /api/orders api/orders.ts:2', 'POST /api/orders api/orders.ts:2']);
  assert.deepEqual(functionsOf({ 'api/a.ts': 'const run = () => {};\nconst limit = 1;\nexport { run as GET, run as POST, limit };\n' }), ['GET /api/a api/a.ts:3', 'POST /api/a api/a.ts:3']);
  assert.deepEqual(functionsOf({ 'api/b.ts': 'const GET_ALL = 1;\nexport { GET_ALL };\n' }), []);
});

test('an app is told from a handler by what is exported, through re-exports, wrappers and factories', () => {
  const app = "import express from 'express';\nconst app = express();\napp.use(routes);\nexport default app;\n";
  const left = (files) => assert.deepEqual(functionsOf(files), [], JSON.stringify(files));
  left({ 'src/b.js': app, 'src/a.js': "export { default } from './b.js';\n", 'api/a.js': "export { default } from '../src/a.js';\n" });
  left({ 'api/a.js': "import express from 'express';\nimport serverless from 'serverless-http';\nconst app = express();\nconst handler = serverless(app);\nexport default handler;\n" });
  left({ 'src/app.js': app, 'api/a.js': "import app from '../src/app.js';\nexport default function handler(req, res) {\n  return app(req, res);\n}\n" });
  left({ 'src/app.js': "import express from 'express';\nexport function createApp() {\n  const app = express();\n  return app;\n}\n", 'api/a.js': "import { createApp } from '../src/app.js';\nexport default createApp();\n" });
  // a factory that's the default export, with routers from other files
  for (const factory of ['export default function createApp() {', 'const createApp = () => {']) left({ 'src/orders.js': "import { Router } from 'express';\nexport default Router();\n", 'src/app.js': `import express from 'express';\nimport orders from './orders.js';\n${factory}\n  const app = express();\n  app.use('/orders', orders);\n  return app;\n}\n${factory.startsWith('const') ? 'export default createApp;\n' : ''}`, 'api/index.js': "import createApp from '../src/app.js';\nexport default createApp();\n" });
  // a handler with a name of its own that hands the request over
  for (const handler of ['const handler = (req, res) => app(req, res);', 'const handler = (req, res) => app(req, res)\n', 'const handler = async (req, res) => {\n  await app(req, res);\n};', 'function handler(req, res) {\n  return app(req, res);\n}']) {
    left({ 'src/app.js': app, 'api/a.js': `import app from '../src/app.js';\n${handler}\nexport default handler;\n` });
    left({ 'src/app.js': app, 'api/a.js': `import app from '../src/app.js';\n${handler}\nmodule.exports = handler;\n` });
  }
  // (what another function in the file does isn't the handler's)
  assert.deepEqual(functionsOf({ 'src/app.js': app, 'api/a.js': "import app from '../src/app.js';\nconst handler = (req, res) => res.end()\nfunction local(req, res) {\n  return app(req, res);\n}\nexport default handler;\n" }), ['ANY /api/a api/a.js:6']);
  // a helper kept beside a server isn't one
  assert.deepEqual(functionsOf({ 'src/auth.js': "import express from 'express';\nexport const dev = express();\nexport const withAuth = (f) => f;\n", 'api/a.js': "import { withAuth } from '../src/auth.js';\nexport default withAuth(function h(req, res) { res.end(); });\n" }), ['ANY /api/a api/a.js:2']);
});

test('export * and longer re-export chains are followed', () => {
  assert.deepEqual(functionsOf({ 'src/h.js': 'export async function GET() {}\nexport async function POST() {}\n', 'api/a.js': "\nexport * from '../src/h.js';\n" }), ['GET /api/a api/a.js:2', 'POST /api/a api/a.js:2']);
  assert.deepEqual(functionsOf({ 'src/b.js': "export default (req, res) => {\n  if (req.method !== 'POST') return res.status(405).end();\n};\n", 'src/a.js': "export { default } from './b.js';\n", 'api/a.js': "export { default } from '../src/a.js';\n" }), ['POST /api/a api/a.js:1']);
  assert.deepEqual(functionsOf({ 'src/x.js': "export * from './y.js';\n", 'src/y.js': "export * from './x.js';\n", 'api/a.js': "export * from '../src/x.js';\n" }), []);
});

test('imports written to be slow to read are read in time', () => {
  const src = `import { ${'a, '.repeat(160)}b }\n`.repeat(2000) + `export default a(${Array.from({ length: 60 }, (_, i) => 'a' + i).join(', ')});\n`;
  const ms = timedMs(() => functionsOf({ 'api/a.js': src }));
  const control = controlMs(() => functionsOf({ 'api/a.js': benignText(src.length) }));
  assertWithinBudget('imports written to be slow to read', ms, control, 100);
});

test('only the code of the handler itself is read through a file that passes on others (Codex review of #30)', () => {
  assert.deepEqual(functionsOf({
    'src/h.js': 'export default (req, res) => res.end();\n',
    'src/db.js': "export default (req, res) => { if (req.method !== 'POST') return res.status(405).end(); };\n",
    'src/index.js': "export { default } from './h.js';\nexport { default as database } from './db.js';\n",
    'api/a.js': "export { default } from '../src/index.js';\n",
  }), ['ANY /api/a api/a.js:1']);
});

test('a handler that makes a router but answers itself is an endpoint; one that hands the request over is not', () => {
  const entry = (last) => functionsOf({ 'api/a.js': `import express from 'express';\nexport default function handler(req, res) {\n  const app = express();\n  ${last}\n}\n` });
  assert.deepEqual(entry('res.json({ ok: true });'), ['ANY /api/a api/a.js:2']);
  for (const last of ['return app(req, res);', 'app.handle(req, res);', 'return serverless(app)(req, res);']) assert.deepEqual(entry(last), [], last);
});

test('files that require each other do not stop the scan', () => {
  assert.deepEqual(functionsOf({ 'src/b.js': "module.exports = require('../api/a.js');\n", 'api/a.js': "module.exports = require('../src/b.js');\n" }), ['ANY /api/a api/a.js:1']);
});
