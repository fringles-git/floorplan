// Endpoints that name their address once for several methods (Express's .route(), upstream #136), by where their file
// sits (SvelteKit and Nuxt, #138), or not at all (a Spring mapping under its controller's, #165). What Health says
// about each has to be right as well: a new endpoint with a sign-in check must not come up as open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeProject, scanAndBuild, readGraph, cleanup, openEndpoints, lib, timedMs } from './helpers.mjs';

const arch = { project: { name: 'P', summary: 'Test fixture.' }, nodes: [{ id: 'a', label: 'A', kind: 'service', summary: 'All.', paths: ['**'] }] };
const graphOf = (files) => { const root = makeProject(files, { arch }); try { scanAndBuild(root); return readGraph(root); } finally { cleanup(root); } };
const routesOf = (g) => g.routes.map((r) => `${r.m} ${r.p}`).sort();
const express = (body) => graphOf({ 'package.json': '{"dependencies":{"express":"5"}}', 'app.ts': `import express from 'express'\nimport { requireAuth } from './auth'\nconst app = express()\nconst router = express.Router()\napp.use('/api', router)\n${body}\n`, 'auth.ts': `export function requireAuth(req, res, next) { if (!req.headers.authorization) return res.status(401).end(); next() }\n` });
const { routeChains } = await lib('js-chains.mjs');
const { springRoutes } = await lib('spring-routes.mjs');

test('Express: every method of a chained route is an endpoint, under its router', () => {
  const g = express(`router.route('/orders').get(list).post(requireAuth, create)
router.route('/orders/:id')
  .all(requireAuth)
  .get(async (req, res) => { res.json({ a: [1, 2] }) })
  .delete(remove)
app.route('/last').get(last)
page.route('/not-a-router').get(x)
app.route('/nothing')`);
  assert.deepEqual(routesOf(g), ['DELETE /api/orders/:id', 'GET /api/orders', 'GET /api/orders/:id', 'GET /last', 'POST /api/orders']);
});

test('Express: Health reads each chained method on its own', () => {
  const refuse = 'if (!req.headers.authorization) return res.status(401).end(); next()';
  const open = (body) => openEndpoints(express(body));
  assert.deepEqual(open(`router.route('/a').post((req, res) => { res.end() }).delete(requireAuth, (req, res) => { res.end() })`), ['POST /api/a']);
  assert.deepEqual(open(`router.route('/a').all(requireAuth).post((req, res) => { res.end() })`), []);
  assert.deepEqual(open(`router.route('/a')\n  .all((req, res, next) => { ${refuse} })\n  .post((req, res) => { res.end() })`), []);
  assert.deepEqual(open(`router.route('/a')\n  .post((req, res) => { res.end() })\n  .delete((req, res) => { if (!req.headers.authorization) return res.status(401).end(); res.end() })`), ['POST /api/a']);
  // a check further down the file isn't this route's
  assert.deepEqual(open(`router.route('/a').post((req, res) => { res.end() })\nrouter.use((req, res, next) => { ${refuse} })`), ['POST /api/a']);
});

test('SvelteKit: +server files answer at their folder, one endpoint per exported method', () => {
  const g = graphOf({
    'package.json': '{"devDependencies":{"@sveltejs/kit":"2"}}',
    'src/routes/(app)/api/items/+server.ts': `export async function GET() { return json([]) }\nexport const POST: RequestHandler = async ({ locals }) => { if (!locals.user) error(401); return json(1) }\n`,
    'src/routes/api/items/[id=uuid]/+server.js': `function save() {}\nexport { save as PUT, save as fallback }\n`,
    'src/routes/[[lang]]/files/[...path]/+server.ts': `export const GET = () => new Response('')\n`,
    'src/routes/feed/[name].json/+server.ts': `export const GET = () => new Response('')\n`,
    'src/routes/+server.ts': `export const GET = () => new Response('')\n`,
    'src/routes/api/items/+page.ts': `export const GET = 1\n`,
  });
  assert.deepEqual(routesOf(g), ['ANY /api/items/[id]', 'GET /', 'GET /[lang]/files/[...path]', 'GET /api/items', 'GET /feed/{name}.json', 'POST /api/items', 'PUT /api/items/[id]']);
  assert.ok(!openEndpoints(g).includes('POST /api/items'));
});

test('Nuxt: files under server/api and server/routes, only when they hand over a handler', () => {
  const h = 'export default defineEventHandler(() => 1)\n';
  const g = graphOf({
    'package.json': '{"dependencies":{"nuxt":"4"}}', 'server/api/index.ts': h, 'server/api/items/index.get.ts': h, 'server/api/items/[id].delete.ts': h, 'server/api/files/[...slug].ts': h,
    'server/routes/feed.xml.get.ts': `export default defineCachedEventHandler(() => 1)\n`, 'server/api/helper.ts': 'export default function helper() {}\n', 'server/utils/x.ts': h,
  });
  assert.deepEqual(routesOf(g), ['ANY /api', 'ANY /api/files/[...slug]', 'DELETE /api/items/[id]', 'GET /api/items', 'GET /feed.xml']);
  assert.ok(openEndpoints(g).includes('DELETE /api/items/[id]'));
});

test('a page built ahead of time, or a Nuxt handler that only answers, is not an open endpoint', () => {
  assert.deepEqual(openEndpoints(graphOf({
    'package.json': '{"dependencies":{"nuxt":"4"}}', 'server/api/index.ts': `export default defineHandler(() => 'My API')\n`, 'server/api/save.ts': `export default defineEventHandler(async (e) => db.insert(await readBody(e)))\n`,
    'site/src/routes/content.json/+server.ts': `import { db } from '$lib/db'\nexport const prerender = true;\nexport const GET = async () => json(await db.query('x'))\n`,
    'site/src/routes/live.json/+server.ts': `import { db } from '$lib/db'\nexport const GET = async () => json(await db.query('x'))\n`,
  })), ['ANY /api/save', 'GET /live.json']);
});

test('a SvelteKit hook or Nuxt middleware protects the endpoints it covers, and only those', () => {
  const kit = (check) => openEndpoints(graphOf({
    'package.json': '{"devDependencies":{"@sveltejs/kit":"2"}}', 'src/routes/api/a/+server.ts': `export const POST = async () => new Response('')\n`, 'src/routes/(in)/b/+server.ts': `export const POST = async () => new Response('')\n`,
    'src/hooks.server.ts': `export async function handle({ event, resolve }) {\n  event.locals.user = event.cookies.get('session')\n  ${check}\n  return resolve(event)\n}\n`,
  }));
  assert.deepEqual(kit(''), ['POST /api/a', 'POST /b'], 'reading the cookie turns nobody away');
  assert.deepEqual(kit(`if (!event.locals.user) error(401)`), []);
  assert.deepEqual(kit(`if (event.url.pathname.startsWith('/api') && !event.locals.user) error(401)`), ['POST /b']);
  assert.deepEqual(kit(`if (!event.url.pathname.startsWith('/api') && !event.locals.user) redirect(303, '/login')`), ['POST /api/a']);
  assert.deepEqual(kit(`if (event.route.id?.startsWith('/(in)') && !event.locals.user) redirect(303, '/login')`), ['POST /api/a']);
  assert.deepEqual(kit(`if (event.url.pathname === '/account' && !event.locals.user) error(401)`), ['POST /api/a', 'POST /b'], 'one page only');
  const nuxt = (check) => openEndpoints(graphOf({ 'package.json': '{"dependencies":{"nuxt":"4"}}', 'server/api/a.post.ts': 'export default defineEventHandler(() => 1)\n', 'server/middleware/auth.ts': `export default defineEventHandler(async (event) => { const s = await getUserSession(event)\n ${check} })\n` }));
  assert.deepEqual(nuxt('if (!s.user) throw createError({ statusCode: 401 })'), []);
  assert.deepEqual(nuxt(''), ['POST /api/a']);
  // leaving early for some addresses means the check is for the others
  assert.deepEqual(kit(`if (event.url.pathname.startsWith('/api')) return resolve(event)\n  if (!event.locals.user) error(401)`), ['POST /api/a']);
  assert.deepEqual(kit(`if (!event.url.pathname.startsWith('/api')) { return resolve(event) }\n  if (!event.locals.user) error(401)`), ['POST /b']);
  assert.deepEqual(kit(`if (event.url.pathname.startsWith('/api')) {\n    if (!event.locals.user) error(401)\n  }`), ['POST /b']);
  assert.deepEqual(kit(`const open = event.url.pathname.startsWith('/api')\n  if (!open && !event.locals.user) error(401)`), ['POST /api/a', 'POST /b'], "can't tell");
  const admin = (check) => openEndpoints(graphOf({ 'package.json': '{"dependencies":{"nuxt":"4"}}', 'server/api/a.post.ts': 'export default defineEventHandler(() => 1)\n', 'server/api/admin/b.post.ts': 'export default defineEventHandler(() => 1)\n', 'server/middleware/auth.ts': `export default defineEventHandler(async (event) => {\n  ${check}\n  await requireUserSession(event)\n})\n` }));
  assert.deepEqual(admin(`if (!event.path.startsWith('/api/admin')) return`), ['POST /api/a']);
});

test('a check in one method of a route file says nothing about the method beside it', () => {
  const both = (guard) => `${guard}\nexport async function DELETE({ params }) { await db.remove(params.id); return new Response('') }\n`;
  const kit = (code) => openEndpoints(graphOf({ 'package.json': '{"devDependencies":{"@sveltejs/kit":"2"}}', 'src/routes/x/+server.ts': code }));
  assert.deepEqual(kit(both(`export const POST: RequestHandler = async ({ locals }) => { if (!locals.user) { error(401) } return json({ a: 1 }) }`)), ['DELETE /x']);
  assert.deepEqual(kit(both(`export async function POST({ locals }: { locals: App }) { if (!locals.user) error(401) }`)), ['DELETE /x']);
  const next = (code) => openEndpoints(graphOf({ 'package.json': '{"dependencies":{"next":"16"}}', 'app/api/x/route.ts': code }));
  assert.deepEqual(next(both(`export async function POST(req: Request) { const s = await getServerSession(); if (!s) return new Response('', { status: 401 }); return Response.json({}) }`)), ['DELETE /api/x']);
  assert.deepEqual(next(both(`export const POST = withAuth(async (req) => { return Response.json({}) })`)), ['DELETE /api/x']);
  // a helper of the file, wherever it is, still counts for the method that has only that
  assert.deepEqual(next(`export async function DELETE() { await onlyStaff(); return Response.json({}) }\nasync function onlyStaff() { const s = await getServerSession(); if (!s) throw new Error('no') }\n`), []);
});

test('Spring: mappings with no address, several, or named after other settings, each under its own controller', () => {
  const of = (code) => springRoutes(code, () => 1).map((r) => `${r.method} ${r.path}`);
  assert.deepEqual(of(`@RestController
@RequestMapping(path = "/orders", produces = "application/json")
@Validated
public class OrdersController {
  @GetMapping
  List<Order> list() {}
  @PostMapping()
  Order create() {}
  @PutMapping(consumes = "application/json")
  Order put() {}
  static class Filter { String q; }
  @GetMapping("{id}")
  Order one() {}
  @DeleteMapping({"/a", "/b"})
  void remove() {}
  @RequestMapping(method = RequestMethod.PATCH, value = "/x")
  void patch() {}
  @GetMapping(Paths.CONST)
  void unknown() {}
}
@RestController
class HealthController {
  @GetMapping("/health")
  String ok() {}
}`), ['GET /orders', 'POST /orders', 'PUT /orders', 'GET /orders/{id}', 'DELETE /orders/a', 'DELETE /orders/b', 'PATCH /orders/x', 'GET /health']);
});

test('files built to be slow to read are read quickly', () => {
  const n = 20000;
  for (const [name, run] of Object.entries({
    chains: () => [...routeChains(`app.route('/a')${'.get(h)'.repeat(n)}`)], 'open chains': () => [...routeChains(`app.route('/a').get(`.repeat(n))],
    alls: () => [...routeChains(`app.route('/a')${'.all(h).get(h)'.repeat(n / 4)}`)], mappings: () => springRoutes('@GetMapping('.repeat(n), () => 1), classes: () => springRoutes('@RequestMapping("/a")\n'.repeat(n), () => 1), annotations: () => springRoutes('@RequestMapping("/a") ' + '@A('.repeat(n), () => 1),
  })) { const ms = timedMs(run); assert.ok(ms < 3000, `${name} took ${Math.round(ms)} ms`); }
});
