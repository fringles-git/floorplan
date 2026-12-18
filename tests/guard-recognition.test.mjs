// Sign-in checks that sit somewhere other than on the route: a Fastify plugin's hooks, a secret compared through a
// variable, a Nest guard registered for the whole app under a name that doesn't say what it does, ASP.NET Core
// filters and groups. Each is paired with look-alikes that check nothing, which must still be reported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeProject, scanAndBuild, readGraph, openEndpoints, cleanup } from './helpers.mjs';

const ARCH = { project: { name: 'App', summary: 'A sample app.' }, nodes: [{ id: 'app', label: 'App', kind: 'service', summary: 'The app.', paths: ['**'] }] };
function health(files) {
  const root = makeProject(files, { arch: ARCH });
  try {
    scanAndBuild(root);
    const graph = readGraph(root);
    const custom = graph.health.issues.filter((i) => i.id.startsWith('custom-guard:'));
    const listed = new Set(custom.flatMap((i) => i.items));
    const open = openEndpoints({ ...graph, health: { issues: graph.health.issues.filter((i) => !custom.includes(i)) } });
    return { graph, open, custom: custom.map((i) => [i.severity, i.id.split(':').pop(), listed.size]) };
  } finally { cleanup(root); }
}
const PKG = { 'package.json': JSON.stringify({ name: 'api', dependencies: { fastify: '5' } }) };

test('Fastify: a hook added to a plugin guards every route of that plugin (upstream #188, #189, #190)', () => {
  const { open } = health({ ...PKG,
    'src/gantt.ts': "import { requireAuth } from './auth';\nexport default async function gantt(app) {\n  app.addHook('preHandler', requireAuth);\n  app.post('/gantt', save);\n  app.delete<{ Params: { id: string } }>('/gantt/:id', drop);\n}\n",
    'src/inline.ts': "export default async function inline(app) {\n  app.addHook('onRequest', async (req, reply) => { if (!req.user) return reply.code(401).send(); });\n  app.put('/inline', save);\n}\n",
    'src/late.ts': "export default async function late(app) {\n  app.post('/late', save);\n  app.addHook('onRequest', app.authenticate);\n}\n",
    // encapsulation: the hook belongs to the first plugin only
    'src/two.ts': "export async function priv(app) {\n  app.addHook('onRequest', requireUser);\n  app.post('/private', save);\n}\nexport async function pub(app) {\n  app.post('/open', save);\n}\n",
    // hooks that check no one
    'src/log.ts': "export default async function log(app) {\n  app.addHook('onRequest', logRequest);\n  app.addHook('preHandler', async (req) => { req.start = 1; });\n  app.addHook('onSend', requireAuth);\n  // app.addHook('onRequest', requireAuth);\n  app.post('/log', save);\n}\n",
  });
  assert.deepEqual(open, ['POST /log', 'POST /open']);
});

test('Fastify: a hook on the instance itself guards the plugins registered on it, in its own package only', () => {
  const { open } = health({
    'api/package.json': '{"name":"api"}',
    'api/src/app.ts': "import Fastify from 'fastify';\nexport async function build() {\n  const app = Fastify({ logger: true });\n  app.addHook('onRequest', app.authenticate);\n  app.register(import('./orders'));\n  return app;\n}\n",
    'api/src/orders.ts': "export default async function orders(app) {\n  app.post('/orders', save);\n}\n",
    'admin/package.json': '{"name":"admin"}',
    'admin/src/users.ts': "export default async function users(app) {\n  app.post('/users', save);\n}\n",
  });
  assert.deepEqual(open, ['POST /users']);
});

test('a secret read into a variable and compared with what the caller sent is a check (upstream #191)', () => {
  const route = (name, check) => `const expected = process.env.CRON_SECRET;\nexport default async function cron(app) {\n  app.post('/${name}', async (req, reply) => {\n    const got = req.headers['x-cron'];\n    ${check}\n    await run();\n  });\n}\n`;
  const { open } = health({ ...PKG,
    'src/guarded.ts': "export default async function g(app) {\n  app.post('/guarded', { preHandler: requireAuth }, save);\n}\n",
    'src/a.ts': route('a', 'if (got !== expected) return reply.send({ ok: false });'),
    'src/b.ts': route('b', 'if (req.headers.authorization !== `Bearer ${expected}`) return reply.send({ ok: false });'),
    'src/c.ts': route('c', 'if (expected === undefined) return reply.send({ ok: false });'),
  });
  assert.deepEqual(open, ['POST /c']);
});

const nest = (guard, body) => ({
  'package.json': JSON.stringify({ dependencies: { '@nestjs/common': '11' } }),
  'src/access/access.module.ts': `import { APP_GUARD } from '@nestjs/core';\n@Module({ providers: [{ provide: APP_GUARD, useClass: ${guard} }] })\nexport class AccessModule {}\n`,
  ...(body ? { 'src/access/guard.ts': `import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';\n@Injectable()\nexport class ${guard} implements CanActivate {\n  canActivate(context: ExecutionContext): boolean {\n${body}\n  }\n}\n` } : {}),
  'src/products.controller.ts': "import { Controller, Post, Delete } from '@nestjs/common';\n@Controller('admin/products')\nexport class ProductsController {\n  @RequireArea('products', 'manage')\n  @Post()\n  create() { return this.s.create(); }\n\n  @SuperAdminOnly()\n  @Delete(':id')\n  remove() { return this.s.remove(); }\n}\n",
  'src/orders.controller.ts': "import { Controller, Post, UseGuards } from '@nestjs/common';\n@Controller('orders')\n@UseGuards(JwtAuthGuard)\nexport class OrdersController {\n  @Post()\n  create() { return 1; }\n}\n",
});

test('NestJS: an app-wide guard is judged by its own code when its name does not say (upstream #192)', () => {
  const checks = "    const { user } = context.switchToHttp().getRequest().user;\n    if (!user) throw new UnauthorizedException();\n    return true;";
  assert.deepEqual(health(nest('AccessGuard', checks)).open, []);
  // one that checks something else doesn't clear anything
  const down = health(nest('MaintenanceGuard', '    if (this.config.down) throw new ServiceUnavailableException();\n    return true;'));
  assert.deepEqual([down.open, down.custom], [['DELETE /admin/products/:id', 'POST /admin/products'], []]);
  const rate = health(nest('AppThrottlerGuard', "    if (!context.user) return false;\n    return true;"));
  assert.equal(rate.open.length, 2);
  // one from a package can't be read: said once, at low severity
  const unread = health(nest('AccessGuard'));
  assert.deepEqual([unread.open, unread.custom], [[], [['low', 'AccessGuard', 2]]]);
});

test('NestJS: a decorator that applies a guard itself counts', () => {
  const files = nest('MaintenanceGuard');
  files['src/auth.decorator.ts'] = "export const RequireArea = (...a: string[]) => applyDecorators(SetMetadata('area', a), UseGuards(JwtAuthGuard));\n";
  assert.deepEqual(health(files).open, ['DELETE /admin/products/:id']);
});

const cs = (files) => ({ 'App.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web"></Project>', ...files });
const controller = (name, attr = '') => `using Microsoft.AspNetCore.Mvc;\nnamespace App;\n[ApiController]\npublic class ${name}Controller : ControllerBase\n{\n    [HttpPost("${name.toLowerCase()}")${attr}]\n    public IActionResult Create() => Ok();\n}\n`;
const filter = (name, base, body) => `namespace App;\npublic class ${name} : ${base}\n{\n    public void OnActionExecuting(ActionExecutingContext context)\n    {\n        ${body}\n    }\n}\n`;
const secured = { 'Safe.cs': controller('Safe', ', Authorize') };

test('ASP.NET Core: filters registered for every controller (upstream #195)', () => {
  const program = (add) => ({ 'Program.cs': `var builder = WebApplication.CreateBuilder(args);\nbuilder.Services.AddControllersWithViews(options =>\n{\n    ${add}\n});\nvar app = builder.Build();\napp.MapPost("/minimal", () => Results.Ok());\napp.Run();\n` });
  const login = { 'CheckLoginFilter.cs': filter('CheckLoginFilter', 'IActionFilter', 'if (Session(context) == null) context.Result = new RedirectResult("/Login");') };
  const base = { ...secured, 'Orders.cs': controller('Orders') };
  for (const add of ['options.Filters.Add<CheckLoginFilter>();', 'options.Filters.Add(new CheckLoginFilter());', 'options.Filters.Add(typeof(CheckLoginFilter));'])
    assert.deepEqual(health(cs({ ...base, ...login, ...program(add) })).open, ['POST /minimal'], add);
  // its class isn't in the project: named, not called open
  const unknown = health(cs({ ...base, ...program('options.Filters.Add<CheckLoginFilter>();') }));
  assert.deepEqual([unknown.open, unknown.custom], [['POST /minimal'], [['low', 'CheckLoginFilter', 1]]]);
  // a filter about something else, or one that's commented out
  assert.deepEqual(health(cs({ ...base, ...program('options.Filters.Add<TimingFilter>();') })).open, ['POST /minimal', 'POST /orders']);
  assert.deepEqual(health(cs({ ...base, ...login, ...program('// options.Filters.Add<CheckLoginFilter>();') })).open, ['POST /minimal', 'POST /orders']);
});

test('ASP.NET Core: an attribute that is a resource or action filter counts when it turns callers away (upstream #200)', () => {
  const { open, custom } = health(cs({ ...secured,
    'ResourceKey.cs': filter('ResourceKeyAttribute', 'Attribute, IAsyncResourceFilter', 'if (!Has(context)) context.Result = new UnauthorizedResult();'),
    'Cached.cs': filter('CachedAttribute', 'ActionFilterAttribute', 'context.Result = cache.Get(context);'),
    'TenantAccess.cs': filter('TenantAccessAttribute', 'ActionFilterAttribute', 'gate.Run(context);'),
    'A.cs': controller('Keyed', ', ResourceKey'), 'B.cs': controller('Stored', ', Cached'), 'C.cs': controller('Tenant', ', TenantAccess'),
  }));
  assert.deepEqual([open, custom], [['POST /stored'], [['low', 'TenantAccess', 1]]]);
});

test('ASP.NET Core: RequireAuthorization on a group whose prefix is not a literal (upstream #186)', () => {
  const api = (prefix, auth) => cs({
    'Program.cs': 'var app = WebApplication.CreateBuilder(args).Build();\napp.MapAgentApi();\napp.MapGet("/me", () => Results.Ok()).RequireAuthorization();\napp.Run();\n',
    'AgentApi.cs': `public static class AgentApi\n{\n    public static IEndpointRouteBuilder MapAgentApi(this IEndpointRouteBuilder app)\n    {\n        var group = app.MapGroup("/api/agent");\n        var authenticated = group.MapGroup(${prefix})${auth};\n        authenticated.MapAgentJobEndpoints();\n        return app;\n    }\n}\n`,
    'Jobs.cs': 'public static class Jobs\n{\n    public static RouteGroupBuilder MapAgentJobEndpoints(this RouteGroupBuilder group)\n    {\n        group.MapPost("/jobs", ClaimAsync);\n        return group;\n    }\n}\n',
  });
  for (const prefix of ['""', 'string.Empty', 'Routes.Jobs']) {
    assert.deepEqual(health(api(prefix, '.RequireAuthorization(Policies.Agent)')).open, [], prefix);
    assert.deepEqual(health(api(prefix, '')).open, ['POST /api/agent/jobs'], prefix);
  }
});
