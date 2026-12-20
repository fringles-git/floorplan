// Sign-in checks that sit somewhere other than on the route: a Fastify plugin's hooks, a secret compared through a
// variable, a Nest guard registered for the whole app under a name that doesn't say what it does, ASP.NET Core
// filters and groups. Each is paired with look-alikes that check nothing, which must still be reported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lib, makeProject, scanAndBuild, readGraph, openEndpoints, cleanup, timedMs, controlMs, benignText, assertWithinBudget } from './helpers.mjs';

const { findIssues } = await lib('health.mjs');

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

test('Fastify: a hook covers its own instance only, not another server in the package (Codex review of #27)', () => {
  const { open } = health({ ...PKG,
    'tsconfig.json': '{"compilerOptions":{"baseUrl":".","paths":{"@/*":["src/*"]}}}',
    'src/app.ts': "import Fastify from 'fastify';\nimport orders from './routes/orders.js';\nimport { all } from '@/routes';\nconst app = Fastify();\nconst other = Fastify();\napp.addHook('onRequest', app.authenticate);\napp.register(orders, { prefix: '/v1' });\napp.register(all);\napp.register(async (server) => {\n  server.post('/nested', save);\n});\napp.register(local);\nasync function local(fastify) {\n  fastify.post('/local', save);\n}\nother.register(async (server) => {\n  server.post('/other-nested', save);\n});\nother.post('/other', save);\n",
    'src/routes/orders.ts': "export default async function orders(fastify) {\n  fastify.post('/orders', save);\n}\n",
    'src/routes/index.ts': "import users from './users';\nexport async function all(fastify) {\n  fastify.register(users);\n}\n",
    'src/routes/users.ts': "export default async function users(fastify) {\n  fastify.post('/users', save);\n}\n",
    'src/routes/unregistered.ts': "export default async function un(fastify) {\n  fastify.post('/unregistered', save);\n}\n",
    'src/web.ts': "import express from 'express';\nconst web = express();\nweb.post('/express', save);\n",
  });
  assert.deepEqual(open, ['POST /express', 'POST /other', 'POST /other-nested', 'POST /unregistered']);
});

test('Fastify: an index file passes on the plugin that is registered, not everything it exports', () => {
  const plugin = (name) => `export async function ${name}(fastify) {\n  fastify.post('/${name}', save);\n}\n`;
  const { open } = health({ ...PKG,
    'src/app.ts': "import Fastify from 'fastify';\nimport { orders as o, items } from './plugins/index.js';\nconst app = Fastify();\napp.addHook('onRequest', app.authenticate);\napp.register(o);\napp.register(items);\n",
    'src/plugins/index.ts': "import { items } from './items';\nexport { orders } from './orders';\nexport { server } from './independent';\nexport { items };\n",
    'src/plugins/orders.ts': plugin('orders'), 'src/plugins/items.ts': plugin('items'),
    'src/plugins/independent.ts': "import Fastify from 'fastify';\nexport const server = Fastify();\nserver.post('/independent', save);\n",
  });
  assert.deepEqual(open, ['POST /independent']);
});

test('Fastify: only the registered plugin of a file is behind the hook, with what it registers or calls', () => {
  const plugin = (name) => `export default async function ${name}(fastify) {\n  fastify.post('/${name}', save);\n}\n`;
  const { open } = health({ ...PKG,
    'src/app.ts': "import Fastify from 'fastify';\nimport { orders } from './orders';\nimport wrapped from './wrapped';\nconst app = Fastify();\napp.addHook('onRequest', app.authenticate);\napp.register(orders);\napp.register(wrapped);\n",
    'src/orders.ts': "import Fastify from 'fastify';\nimport inner from './inner';\nimport outer from './outer';\nfunction more(app) {\n  app.post('/more', save);\n}\nexport async function orders(app) {\n  app.post('/orders', save);\n  app.register(inner);\n  app.register(async (child) => {\n    child.post('/child', save);\n  });\n  more(app);\n}\nexport async function other(app) {\n  app.post('/other', save);\n}\nconst server = Fastify();\nserver.post('/independent', save);\nserver.register(outer);\n",
    'src/wrapped.ts': "import fp from 'fastify-plugin';\nconst wrapped = async (fastify, opts) => {\n  fastify.post('/wrapped', save);\n};\nexport default fp(wrapped);\n",
    'src/inner.ts': plugin('inner'), 'src/outer.ts': plugin('outer'),
  });
  assert.deepEqual(open, ['POST /independent', 'POST /other', 'POST /outer']);
});

test("Fastify: a plugin's hook reaches the plugins it registers from other files", () => {
  const { open } = health({ ...PKG,
    'src/api.ts': "import orders from './orders';\nimport open from './open';\nexport async function priv(app) {\n  app.addHook('onRequest', requireUser);\n  app.register(orders);\n}\nexport async function pub(app) {\n  app.register(open);\n}\n",
    'src/orders.ts': "export default async function orders(fastify) {\n  fastify.post('/orders', save);\n}\n",
    'src/open.ts': "export default async function open(fastify) {\n  fastify.post('/open', save);\n  fastify.post('/guarded', { preHandler: requireUser }, save);\n}\n",
  });
  assert.deepEqual(open, ['POST /open']);
});

test('Fastify: a folder of autoloaded plugins is behind the hook too', () => {
  const { open } = health({ ...PKG,
    'src/app.ts': "import Fastify from 'fastify';\nimport AutoLoad from '@fastify/autoload';\nconst app = Fastify();\napp.addHook('onRequest', app.authenticate);\napp.register(AutoLoad, { dir: join(__dirname, 'routes') });\n",
    'src/routes/orders.ts': "export default async function orders(fastify) {\n  fastify.post('/orders', save);\n}\n",
    'src/independent.ts': "import Fastify from 'fastify';\nconst server = Fastify();\nserver.post('/independent', save);\n",
    'src/web.ts': "import express from 'express';\nconst web = express();\nweb.post('/express', save);\n",
  });
  assert.deepEqual(open, ['POST /express', 'POST /independent']);
});

test('a secret\'s name reused for something the caller sent is not a check', () => {
  const { open } = health({ ...PKG,
    'src/app.ts': "export default async function app(fastify) {\n  fastify.post('/cron', async (req, reply) => {\n    const expected = process.env.CRON_SECRET;\n    if (req.headers['x-cron'] !== expected) return reply.send(0);\n  });\n  fastify.post('/orders', async (req, reply) => {\n    const expected = req.body.version;\n    if (req.headers['x-version'] !== expected) return reply.send(0);\n  });\n}\n",
  });
  assert.deepEqual(open, ['POST /orders']);
});

test('a secret read into a variable and compared with what the caller sent is a check (upstream #191)', () => {
  const route = (name, check) => `const expected = process.env.CRON_SECRET;\nexport default async function cron(app) {\n  app.post('/${name}', async (req, reply) => {\n    const got = req.headers['x-cron'];\n    ${check}\n    await run();\n  });\n}\n`;
  const { open } = health({ ...PKG,
    'src/guarded.ts': "export default async function g(app) {\n  app.post('/guarded', { preHandler: requireAuth }, save);\n}\n",
    'src/a.ts': route('a', 'if (got !== expected) return reply.send({ ok: false });'),
    'src/b.ts': route('b', 'if (req.headers.authorization !== `Bearer ${expected}`) return reply.send({ ok: false });'),
    'src/d.ts': route('d', 'if (got !== expected) return reply.send({ ok: false });').replace('SECRET;', "SECRET ? 'v2' : 'v1';"),
    'src/e.ts': route('e', 'if (got !== expected) return reply.send({ ok: false });').replace('SECRET;', "SECRET ?? '';"),
    'src/f.ts': route('f', 'expected = req.body.version;\n    if (got !== expected) return reply.send({ ok: false });').replace('const expected', 'let expected'),
    'src/g.ts': route('g', 'if (req.headers.expected !== req.body.version) return reply.send({ ok: false });'),
    'src/c.ts': route('c', 'if (expected === undefined) return reply.send({ ok: false });'),
  });
  assert.deepEqual(open, ['POST /c', 'POST /d', 'POST /f', 'POST /g']);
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

test('NestJS: a guard is judged by its own class, not the next one in the file', () => {
  const files = nest('AccessGuard');
  files['src/access/guard.ts'] = "import { CanActivate } from '@nestjs/common';\nexport class AccessGuard implements CanActivate { canActivate() { return true; } }\nexport class OtherGuard implements CanActivate {\n  canActivate(c) { if (!c.user) throw new UnauthorizedException(); return true; }\n}\n";
  const { custom } = health(files);
  assert.deepEqual(custom, [['low', 'AccessGuard', 2]], 'said to be unconfirmed, not taken for a check');
});

test('NestJS: every guard given to useGlobalGuards is looked at', () => {
  const files = nest('AccessGuard', '    if (!context.user) throw new UnauthorizedException();\n    return true;');
  files['src/access/access.module.ts'] = "const app = await NestFactory.create(AppModule);\napp.useGlobalGuards(new MaintenanceGuard(), new AccessGuard());\n";
  assert.deepEqual(health(files).open, []);
});

test('NestJS: a guard only an example registers protects nothing', () => {
  const files = nest('AccessGuard', '    if (!context.user) throw new UnauthorizedException();\n    return true;');
  files['examples/demo.ts'] = files['src/access/access.module.ts'];
  delete files['src/access/access.module.ts'];
  assert.equal(health(files).open.length, 2);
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

test('ASP.NET Core: a filter that only notices a 403 to log it checks no one', () => {
  const { open } = health(cs({ ...secured, 'Orders.cs': controller('Orders'),
    'Program.cs': 'var builder = WebApplication.CreateBuilder(args);\nbuilder.Services.AddControllers(o => o.Filters.Add<ResponseLoggingFilter>());\nbuilder.Build().Run();\n',
    'F.cs': filter('ResponseLoggingFilter', 'IActionFilter', 'if (context.HttpContext.Response.StatusCode == 403) log.Warn("refused");') }));
  assert.deepEqual(open, ['POST /orders']);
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

test('ASP.NET Core: a filter has to refuse callers before the action runs', () => {
  const run = (body) => health(cs({ ...secured, 'Orders.cs': controller('Orders'),
    'Program.cs': 'var builder = WebApplication.CreateBuilder(args);\nbuilder.Services.AddControllers(o => o.Filters.Add<CheckLoginFilter>());\nbuilder.Build().Run();\n',
    'F.cs': `namespace App;\npublic class CheckLoginFilter : IAsyncActionFilter\n{\n${body}\n}\n` })).custom.length;
  const refuse = 'context.Result = new UnauthorizedResult();', method = (inner) => `    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)\n    {\n        ${inner}\n    }`;
  // 1: said to be unconfirmed; 0: a check
  assert.equal(run(`    public void OnActionExecuting(ActionExecutingContext context) { }\n    public void OnActionExecuted(ActionExecutedContext context) { ${refuse} }`), 1);
  assert.equal(run(method(`await next();\n        ${refuse}`)), 1);
  assert.equal(run(method(`if (!Known(context)) { ${refuse} return; }\n        await next();`)), 0);
  assert.equal(run(method(`if (Known(context)) { await next(); return; }\n        ${refuse}`)), 0);
  // an async filter that only sets the status has to leave the action out too
  const status = 'context.HttpContext.Response.StatusCode = 401;';
  for (const goesOn of [`${status}\n        await next();`, `if (!Known(context)) { ${status} }\n        await next();`, `if (!Known(context)) { ${status} await next(); return; }\n        await next();`,
    `if (!Known(context)) ${status}\n        if (Quiet) return;\n        await next();`, `${status}\n        return next();`]) assert.equal(run(method(goesOn)), 1, goesOn);
  for (const stops of [`if (!Known(context)) { ${status} return; }\n        await next();`, `if (!Known(context)) { ${status} } else { await next(); }`, `if (!Known(context)) ${status} else await next();`,
    `if (Known(context)) { await next(); return; }\n        ${status}`, `if (!Known(context)) { ${status} await context.HttpContext.Response.WriteAsync("no"); return; }\n        await next();`]) assert.equal(run(method(stops)), 0, stops);
});

test('ASP.NET Core: filters of the same name in two projects are judged apart', () => {
  const api = { 'Api/Api.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web"></Project>', 'Admin/Admin.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web"></Project>',
    'Api/Safe.cs': controller('Safe', ', Authorize'), 'Api/Orders.cs': controller('Orders'), 'Api/Tagged.cs': controller('Tagged', ', Stamp'),
    'Api/Program.cs': 'var builder = WebApplication.CreateBuilder(args);\nbuilder.Services.AddControllers(o => o.Filters.Add<AccessFilter>());\nbuilder.Build().Run();\n',
    'Api/AccessFilter.cs': filter('AccessFilter', 'IActionFilter', 'log.Info("call");'), 'Api/Stamp.cs': filter('StampAttribute', 'ActionFilterAttribute', 'log.Info("call");'),
    'Admin/AccessFilter.cs': filter('AccessFilter', 'IActionFilter', 'context.Result = new UnauthorizedResult();'), 'Admin/Stamp.cs': filter('StampAttribute', 'ActionFilterAttribute', 'context.Result = new UnauthorizedResult();') };
  const { custom } = health(api);
  assert.deepEqual(custom, [['low', 'AccessFilter', 2]]);
  delete api['Api/Program.cs'];
  assert.deepEqual(health(api).open, ['POST /orders', 'POST /tagged']);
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

test("NestJS: a decorator is the one the controller imports, not another repo's of the same name", () => {
  const wraps = "import { applyDecorators, UseGuards } from '@nestjs/common';\nexport const Access = () => applyDecorators(UseGuards(JwtAuthGuard));\n";
  const ctl = (path, from) => `import { Controller, Post } from '@nestjs/common';\nimport { Access } from '${from}';\n@Controller('${path}')\nexport class C${path} {\n  @Access()\n  @Post()\n  create() { return 1; }\n}\n`;
  const pkg = JSON.stringify({ dependencies: { '@nestjs/common': '11' } });
  const root = makeProject({
    'apps/admin/package.json': pkg, 'apps/admin/src/access.ts': wraps, 'apps/admin/src/auth/index.ts': "export { Access } from '../access';\n",
    'apps/admin/src/users.controller.ts': ctl('users', './access'), 'apps/admin/src/teams.controller.ts': ctl('teams', './auth'),
    'apps/api/package.json': pkg, 'apps/api/src/access.ts': "import { SetMetadata } from '@nestjs/common';\nexport const Access = () => SetMetadata('access', true);\n",
    'apps/api/src/orders.controller.ts': ctl('orders', './access'),
  }, { repos: ['apps/admin', 'apps/api'], arch: ARCH });
  try {
    scanAndBuild(root);
    assert.deepEqual(openEndpoints(readGraph(root)), ['POST /orders']);
  } finally { cleanup(root); }
});

test('Fastify: a hook that checks some addresses only is said to be there, not counted as a check', () => {
  const hook = "app.addHook('onRequest', async (req, reply) => {\n    if (!req.url.startsWith('/admin')) return;\n    if (!req.user) return reply.code(401).send();\n  });";
  const { open, custom } = health({ ...PKG,
    'src/app.ts': `import Fastify from 'fastify';\nimport orders from './orders';\nexport function build() {\n  const app = Fastify();\n  ${hook}\n  app.register(orders);\n  app.post('/here', save);\n  app.post('/own', { preHandler: requireAuth }, save);\n  return app;\n}\n`,
    'src/orders.ts': "export default async function orders(app) {\n  app.post('/orders', save);\n}\n",
    'src/other.ts': "export default async function other(app) {\n  app.post('/other', save);\n}\n",
  });
  assert.deepEqual(open, ['POST /other']);
  assert.equal(custom.length, 1);
  assert.equal(custom[0][0], 'low');
  assert.equal(custom[0][2], 2);
});

test('ASP.NET Core: an [Authorize] that is also a filter still checks; an authorization filter that cannot be read is not called open', () => {
  const controller = (name, attr) => `using Microsoft.AspNetCore.Mvc;\n[ApiController]\n[Route("${name.toLowerCase()}")]\npublic class ${name}Controller : ControllerBase\n{\n    [HttpPost]\n    [${attr}]\n    public IActionResult Save() => Ok();\n}\n`;
  const { open, custom } = health({
    'Api.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web"></Project>',
    'AuditedAttribute.cs': 'public class AuditedAttribute : AuthorizeAttribute, IActionFilter\n{\n    public void OnActionExecuting(ActionExecutingContext context) { Log.Write(context); }\n    public void OnActionExecuted(ActionExecutedContext context) { }\n}\n',
    'FeatureAttribute.cs': 'public class FeatureAttribute : Attribute, IAuthorizationFilter\n{\n    public void OnAuthorization(AuthorizationFilterContext context) { context.Result = Denied(context); }\n}\n',
    'TimedAttribute.cs': 'public class TimedAttribute : Attribute, IActionFilter\n{\n    public void OnActionExecuting(ActionExecutingContext context) { Log.Write(context); }\n    public void OnActionExecuted(ActionExecutedContext context) { }\n}\n',
    'Controllers/OrdersController.cs': controller('Orders', 'Audited'),
    'Controllers/ItemsController.cs': controller('Items', 'Feature'),
    'Controllers/NotesController.cs': controller('Notes', 'Timed'),
  });
  assert.deepEqual(open, ['POST /notes']);
  assert.deepEqual(custom, [['low', 'Feature', 1]]);
});

test('a file with thousands of routes is checked in time', () => {
  const src = "app.get('/a', (req, res) => res.json(list(req.query)));\n".repeat(6000);
  const routes = Array.from({ length: 6000 }, (_, i) => ({ method: 'GET', path: '/a', var: 'app', line: i + 1, framework: 'express' }));
  const ms = timedMs(() => findIssues(src, { path: 'src/app.js', lang: 'javascript', category: 'code', routes }));
  const control = controlMs(() => findIssues(benignText(src.length), { path: 'src/app.js', lang: 'javascript', category: 'code', routes }));
  assertWithinBudget('thousands of routes', ms, control, 100);
});

test('a secret compared with something the caller does not send checks no one', () => {
  const route = (check) => health({ ...PKG, 'src/a.ts': `const k = process.env.API_KEY;\nexport default async function p(app) {\n  app.post('/orders', async (req) => { const sent = req.headers['x-key']; if (${check}) return 1; return db.save(req.query.id); });\n}\n` }).open;
  for (const check of ['k === void 0', 'k === cfg.mode', 'k === 0', "cfg['headers'] !== k", "cfg.headers['x-key'] !== k", "cfg.get('headers') !== k", "cfg?.['headers'] !== k", "(req.headers['x-key'] ?? cfg.apiKey) !== k", "String(req.headers['x-key'] || cfg.apiKey) !== k", "(req.headers['x-key'] ? req.headers['x-key'] : cfg.apiKey) !== k"]) assert.deepEqual(route(check), ['POST /orders'], check);
  const alias = (given) => health({ ...PKG, 'src/a.ts': `const k = process.env.API_KEY;\nexport default async function p(app) {\n  app.post('/orders', async (req) => {\n    ${given}\n    if (mode !== k) return 1;\n    return db.save(req.query.id);\n  });\n}\n` }).open;
  assert.deepEqual(alias('const mode = cfg.mode;'), ['POST /orders']);
  assert.deepEqual(alias("const mode = req.headers['x-key'] ?? cfg.apiKey;"), ['POST /orders']);
  assert.deepEqual(alias("const mode = req.headers['x-key'] || req.query.key || '';"), []);
  assert.deepEqual(alias('const headers = cfg.headers;\n    const mode = headers.apiKey;'), ['POST /orders']);
  assert.deepEqual(alias('const headers = cfg.headers;\n    function helper(headers) { return headers; }\n    const mode = headers.apiKey;'), ['POST /orders']);
  assert.deepEqual(alias('const headers = req.headers;\n    const mode = headers.apiKey;'), []);
  for (const given of ["const mode = req.headers['x-key'];", "const { mode } = req.query;", "const auth = req.headers.authorization;\n    const mode = auth.split(' ')[1];", "const mode = readKey(\n      req,\n    );", "let mode;\n    mode = req.query.key;"]) assert.deepEqual(alias(given), [], given);
  for (const check of ['sent !== k', 'req.query.key !== k', "req.headers['x-key'] !== k", "req.headers?.['x-key'] !== k", "req.get('x-key') !== k", "(req.headers['x-key'] ?? req.query.key) !== k", "(cfg.useQuery ? req.query.key : req.headers['x-key']) !== k", "String(req.headers['x-key']) !== k", "(req.headers['x-key'] || '') !== k", "req\n  .headers['x-key'] !== k", "k !== req.headers['x-key']"]) assert.deepEqual(route(check), [], check);
});

test('Fastify: plugins nested on one line keep their depth', () => {
  const guard = (on) => {
    const src = `const app = Fastify();\nconst other = Fastify();\napp.addHook('onRequest', requireAuth);\n${on}.register(async (server) => { server.register(async (child) => { child.post('/orders', save); }); });\n`;
    return findIssues(src, { path: 'src/a.ts', lang: 'typescript', category: 'code', routes: [{ method: 'POST', path: '/orders', var: 'child', line: 4, framework: 'fastify' }] }).find((x) => x.k === 'route').guard;
  };
  assert.equal(guard('app'), 'requireAuth');
  assert.equal(guard('other'), undefined);
});

test("Fastify: a hook that reads the route's config, or a named one that looks at the address, is not confirmed", () => {
  const inline = health({ ...PKG, 'src/a.ts': "export default async function a(app) {\n  app.addHook('onRequest', async (req, reply) => {\n    if (req.context.config.public) return;\n    if (!req.user) return reply.code(401).send();\n  });\n  app.post('/orders', save);\n}\n" });
  assert.deepEqual([inline.open, inline.custom.length], [[], 1]);
  const named = health({ ...PKG, 'src/a.ts': "async function requireAuth(req, reply) {\n  if (req.url === '/health') return;\n  if (!req.user) return reply.code(401).send();\n}\nexport default async function a(app) {\n  app.addHook('onRequest', requireAuth);\n  app.post('/orders', save);\n}\n" });
  assert.deepEqual([named.open, named.custom.length], [[], 1]);
});

test('Fastify: a plugin also registered on a server without the hook, or a route on that server, is open', () => {
  const { open } = health({ ...PKG,
    'src/app.ts': "import Fastify from 'fastify';\nconst app = Fastify();\nconst other = Fastify();\napp.addHook('onRequest', app.authenticate);\nasync function orders(fastify) {\n  fastify.post('/orders', save);\n}\nasync function mine(fastify) {\n  fastify.post('/mine', save);\n}\nother.register(orders);\napp.register(orders);\napp.register(mine);\napp.register(async (server) => {\n  server.post('/inner', save);\n  other.post('/outer', save);\n});\n",
  });
  assert.deepEqual(open, ['POST /orders', 'POST /outer']);
});

test("ASP.NET Core: a status set by name refuses; one set after the action, whatever its delegate is called, doesn't", () => {
  const app = (filter) => health({
    'Api.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web"></Project>',
    'Program.cs': 'var builder = WebApplication.CreateBuilder(args);\nbuilder.Services.AddControllers(options => options.Filters.Add<GateFilter>());\n',
    'GateFilter.cs': filter,
    'OrdersController.cs': 'using Microsoft.AspNetCore.Mvc;\n[ApiController]\n[Route("orders")]\npublic class OrdersController : ControllerBase\n{\n    [HttpPost]\n    public IActionResult Save() => Ok();\n}\n',
  }).open;
  assert.deepEqual(app('public class GateFilter : IActionFilter\n{\n    public void OnActionExecuting(ActionExecutingContext c)\n    {\n        if (Known(c)) return;\n        c.HttpContext.Response.StatusCode = (int)HttpStatusCode.Unauthorized;\n        c.Result = new EmptyResult();\n    }\n    public void OnActionExecuted(ActionExecutedContext c) { }\n}\n'), []);
  // a status with no result lets the action run
  assert.deepEqual(app('public class GateFilter : IActionFilter\n{\n    public void OnActionExecuting(ActionExecutingContext c)\n    {\n        if (!Known(c)) c.HttpContext.Response.StatusCode = (int)HttpStatusCode.Unauthorized;\n    }\n    public void OnActionExecuted(ActionExecutedContext c) { }\n}\n'), ['POST /orders']);
  assert.deepEqual(app('public class GateFilter : IAsyncActionFilter\n{\n    public async Task OnActionExecutionAsync(ActionExecutingContext c, ActionExecutionDelegate go)\n    {\n        await go();\n        if (!Known(c)) c.Result = new UnauthorizedResult();\n    }\n}\n'), ['POST /orders']);
});

test('Fastify: many hooks, plugins and routes in one file are matched in time', () => {
  const lines = ["const app = Fastify();", 'const k = process.env.API_KEY;'];
  for (let i = 0; i < 200; i++) lines.push("app.addHook('onRequest', logRequest, requireAuth);".replace('logRequest, ', ''));
  for (let i = 0; i < 500; i++) lines.push('app.register(async (s) => {', "  s.get('/a', (req, res) => res.json(list(req.query)));", '});');
  const routes = [];
  for (let i = 0; i < 2500; i++) lines.push("other.get('/b', (req, res) => res.json(list(req.query)));");
  lines.forEach((l, i) => { const m = /(\w+)\.get\('([^']+)'/.exec(l); if (m) routes.push({ method: 'GET', path: m[2], var: m[1], line: i + 1, framework: 'express' }); });
  const src = lines.join('\n');
  const ms = timedMs(() => findIssues(src, { path: 'src/app.js', lang: 'javascript', category: 'code', routes }));
  const control = controlMs(() => findIssues(benignText(src.length), { path: 'src/app.js', lang: 'javascript', category: 'code', routes }));
  assertWithinBudget('many hooks, plugins and routes', ms, control, 100);
});
