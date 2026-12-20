// Symfony: endpoints from #[Route] attributes (and legacy @Route docblocks) on controller methods and
// invokable classes, under the prefixes of the route imports that load them (config/routes.yaml,
// config/routes/*.yaml and *.php, or an overridden Kernel::configureRoutes()), following Symfony's own
// rules: a controller no import loads, an abstract class, or a dev-only import serves nothing. The
// front controller isn't a page, and the website's requests reach the controller that answers them
// (Symfony sample in fixtures/). Health doesn't judge Symfony sign-in yet, and says so.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, makeProject, run, readJson, readGraph, routeKeys, openEndpoints, cleanup, timedMs, controlMs, benignText, assertWithinBudget } from './helpers.mjs';

const ARCH = { arch: {
  project: { name: 'shop', summary: 'Test fixture.' },
  nodes: [
    { id: 'server', label: 'Server', kind: 'service', summary: 'The Symfony app.', paths: ['src/**', 'config/**', 'public/**'] },
    { id: 'client', label: 'Phone app', kind: 'ui', summary: 'The phone app.', paths: ['client/**'] },
  ],
} };

let root, graph, scanOut;
before(() => {
  root = makeProject({}, ARCH);
  fs.cpSync(path.join(REPO, 'tests', 'fixtures', 'symfony-app'), root, { recursive: true });
  scanOut = run('scan.mjs', root);
  run('build.mjs', root, '--no-claude-md');
  graph = readGraph(root);
});
after(() => cleanup(root));

const at = (k) => graph.routes.find((r) => `${r.m} ${r.p}` === k);

/** A small Symfony app written by the test: its endpoints, and what the scan printed. */
function symfony(files) {
  const dir = makeProject({ 'composer.json': JSON.stringify({ autoload: { 'psr-4': { 'App\\': 'src/' } } }), ...files }, ARCH);
  try {
    const out = run('scan.mjs', dir);
    run('build.mjs', dir, '--no-claude-md');
    return { keys: routeKeys(readGraph(dir)), out };
  } finally { cleanup(dir); }
}
const controller = (ns, cls, body) => `<?php\nnamespace ${ns};\n\nuse Symfony\\Component\\Routing\\Attribute\\Route;\n\nclass ${cls}\n{\n${body}\n}\n`;

test("endpoints follow Symfony's rules: what the route imports load, under their prefixes, and nothing else", () => {
  assert.deepEqual(routeKeys(graph), [
    'ANY /',
    'GET /about', 'GET /admin/reports', 'GET /api/products', 'GET /api/products/{slug}', 'GET /health', 'GET /legacy/cart',
    'GET /orders', 'GET /orders/{id}', 'GET /ping', 'GET /status', 'GET /team',
    'PATCH /orders/{id}/address',
    'POST /checkout', 'POST /orders',
    'PUT /orders/{id}/address',
  ]);
  // left out on purpose, each for the reason Symfony has:
  //   /base           an abstract class
  //   /menu           the app's own Route attribute, not Symfony's
  //   /admin/ping     admin.php adds /ping itself: the prefix is only on its import
  //   /api/status     StatusController is excluded from the /api import and loaded again without the prefix
  //   /profiler       the Debug folder is only imported in dev (when@dev, and $routes->env() in admin.php)
  //   /webhooks/…     no import loads the Webhook folder
  //   public/index.php  the front controller (it loads vendor/autoload_runtime.php)
});

test('an endpoint sits at the method that answers it, with its doc comment; an invokable class at the class', () => {
  const where = (k) => [at(k).f, at(k).l, at(k).h];
  assert.deepEqual(where('ANY /'), ['src/Controller/HomeController.php', 12, 'index'], 'not the front controller');
  assert.deepEqual(where('GET /orders/{id}'), ['src/Controller/OrderController.php', 23, 'show']);
  assert.deepEqual(where('PUT /orders/{id}/address'), ['src/Controller/OrderController.php', 40, 'address'], 'a Route attribute over several lines');
  assert.equal(at('PUT /orders/{id}/address').doc, 'Changes where an order is delivered, until it ships.');
  assert.deepEqual(where('POST /checkout'), ['src/Controller/CheckoutController.php', 11, '__invoke']);
  assert.equal(at('POST /checkout').doc, 'Turns the cart into an order and starts the payment.');
  assert.deepEqual(where('GET /status'), ['src/Api/StatusController.php', 9, '__invoke']);
  // two Route attributes on one method: two endpoints, same place, same doc
  assert.deepEqual(where('GET /about'), where('GET /team'));
  assert.equal(at('GET /team').doc, "The shop's story and the people behind it.");
  assert.deepEqual(where('GET /legacy/cart'), ['src/Controller/LegacyController.php', 15, 'cart']);
});

test('a route defined in route config (YAML path and controller, PHP add()) sits at the controller method it names', () => {
  const where = (k) => [at(k).f, at(k).l, at(k).h];
  assert.deepEqual(where('GET /health'), ['src/Controller/HealthController.php', 10, '__invoke']);
  assert.equal(at('GET /health').doc, 'Tells the load balancer the shop is up.');
  assert.deepEqual(where('GET /ping'), ['src/Admin/ReportController.php', 17, 'ping']);
});

test('route names: the class name prefix and the import name prefix', () => {
  const scan = JSON.parse(fs.readFileSync(path.join(root, 'floorplan', '.cache', 'scan.json'), 'utf8'));
  const name = (m, p) => scan.routes.find((r) => r.method === m && r.path === p)?.routeName;
  assert.equal(name('GET', '/orders/{id}'), 'order_show');
  assert.equal(name('GET', '/api/products/{slug}'), 'api_product_show');
  assert.equal(name('GET', '/admin/reports'), 'admin_reports');
  assert.equal(name('GET', '/status'), 'status');
});

test("the phone app's requests reach the controllers that answer them", () => {
  const http = graph.links.filter((l) => l.k === 'http').map((l) => `${l.a.slice(2)} -> ${l.b.slice(2)} ${[...l.labels].sort().join(', ')}`).sort();
  assert.deepEqual(http, [
    'client/src/api.ts -> src/Api/ProductController.php GET /api/products, GET /api/products/{slug}',
    'client/src/api.ts -> src/Controller/OrderController.php GET /orders/{id}',
  ]);
});

test('the scan says how many Symfony endpoints it found and where their imports are', () => {
  assert.match(scanOut, /SYMFONY {2}16 endpoints/);
});

test("Health doesn't judge Symfony sign-in yet, says so, and no longer calls #[Route] unreadable", () => {
  assert.deepEqual(openEndpoints(graph), []);
  const endpoints = graph.health.checked.find((c) => c.check === 'endpoints');
  assert.match(endpoints.text, /Symfony/);
  assert.doesNotMatch(JSON.stringify(graph.health), /declares routes with #\[Route\]/);
});

test('path parameters: requirements and defaults written inline are left out of the address', () => {
  const { keys } = symfony({
    'config/routes.yaml': 'c:\n    resource: ../src/Controller/\n    type: attribute\n',
    'src/Controller/BlogController.php': controller('App\\Controller', 'BlogController',
      "    #[Route('/blog/{page<\\d+>?1}', methods: ['GET'])]\n    public function list() {}\n\n" +
      "    #[Route('/blog/{year<\\d{4}>}/{slug}', methods: ['GET'])]\n    public function show() {}"),
  });
  assert.deepEqual(keys, ['GET /blog/{page}', 'GET /blog/{year}/{slug}']);
});

test("a route path written without its leading slash still gets one before the import's prefix", () => {
  const { keys } = symfony({
    'config/routes.yaml': 'c:\n    resource: ../src/Controller/\n    type: attribute\n    prefix: /api\n',
    'src/Controller/FilesController.php': controller('App\\Controller', 'FilesController', "    #[Route(path: 'orders/files', methods: ['GET'])]\n    public function list() {}"),
  });
  assert.deepEqual(keys, ['GET /api/orders/files']);
});

test('a route name loaded twice: the later import wins, as in Symfony', () => {
  const { keys } = symfony({
    'config/routes.yaml': [
      'site:', '    resource: ../src/Controller/', '    type: attribute',
      'beta:', '    resource: App\\Beta\\HomeController', '    type: attribute', '    prefix: /beta',
    ].join('\n') + '\n',
    'src/Controller/HomeController.php': controller('App\\Controller', 'HomeController', "    #[Route('/', name: 'home')]\n    public function index() {}"),
    'src/Beta/HomeController.php': controller('App\\Beta', 'HomeController', "    #[Route('/', name: 'home')]\n    public function index() {}"),
  });
  assert.deepEqual(keys, ['ANY /beta']);
});

test("a Kernel that overrides configureRoutes() loads only what it imports, from the project's folder", () => {
  const { keys } = symfony({
    'src/Kernel.php': [
      '<?php', 'namespace App;', '',
      'use Symfony\\Bundle\\FrameworkBundle\\Kernel\\MicroKernelTrait;',
      'use Symfony\\Component\\HttpKernel\\Kernel as BaseKernel;',
      'use Symfony\\Component\\Routing\\Loader\\Configurator\\RoutingConfigurator;', '',
      'class Kernel extends BaseKernel', '{', '    use MicroKernelTrait;', '',
      '    protected function configureRoutes(RoutingConfigurator $routes): void',
      '    {',
      "        $routes->import($this->getProjectDir().'/src/Controller/', 'attribute')->prefix('/shop');",
      '    }', '}',
    ].join('\n') + '\n',
    // never read: the Kernel no longer imports config/routes.yaml
    'config/routes.yaml': 'c:\n    resource: ../src/Controller/\n    type: attribute\n    prefix: /ignored\n',
    'src/Controller/CartController.php': controller('App\\Controller', 'CartController', "    #[Route('/cart', methods: ['GET'])]\n    public function show() {}"),
  });
  assert.deepEqual(keys, ['GET /shop/cart']);
});

test('the Kernel of a Symfony 4 app: imports built from a variable, a class constant and the environment', () => {
  const { keys } = symfony({
    'src/Kernel.php': [
      '<?php', 'namespace App;', '',
      'use Symfony\\Bundle\\FrameworkBundle\\Kernel\\MicroKernelTrait;',
      'use Symfony\\Component\\HttpKernel\\Kernel as BaseKernel;',
      'use Symfony\\Component\\Routing\\RouteCollectionBuilder;', '',
      'class Kernel extends BaseKernel', '{', '    use MicroKernelTrait;', '',
      "    private const CONFIG_EXTS = '.{php,xml,yaml,yml}';", '',
      '    protected function configureRoutes(RouteCollectionBuilder $routes): void',
      '    {',
      "        $confDir = $this->getProjectDir().'/config';",
      "        $routes->import($confDir.'/{routes}/'.$this->environment.'/**/*'.self::CONFIG_EXTS, '/', 'glob');",
      "        $routes->import($confDir.'/{routes}/*'.self::CONFIG_EXTS, '/', 'glob');",
      "        $routes->import($confDir.'/{routes}'.self::CONFIG_EXTS, '/', 'glob');",
      '    }', '}',
    ].join('\n') + '\n',
    'config/routes/annotations.yaml': 'controllers:\n    resource: ../../src/Controller/\n    type: annotation\n    prefix: /api\n',
    'config/routes/prod/shop.yaml': 'shop:\n    path: /shop\n    controller: App\\Controller\\CartController::show\n',
    'config/routes/dev/debug.yaml': 'debug:\n    path: /debug\n    controller: App\\Controller\\CartController::show\n',
    'src/Controller/CartController.php': controller('App\\Controller', 'CartController', "    #[Route('/cart', methods: ['GET'])]\n    public function show() {}"),
  });
  assert.deepEqual(keys, ['ANY /shop', 'GET /api/cart']);
});

test("Sensio's @Route and @Method; API Platform's and bundles' imports aren't the app's files, and aren't unreadable", () => {
  const { keys, out } = symfony({
    'config/routes.yaml': [
      'controllers:', '    resource: ../src/Controller/', '    type: annotation',
      'api_platform:', '    resource: .', '    type: api_platform', '    prefix: /api',
      'errors:', "    resource: '@FrameworkBundle/Resources/config/routing/errors.xml'", '    prefix: /_error',
    ].join('\n') + '\n',
    'src/Controller/CartController.php': [
      '<?php', 'namespace App\\Controller;', '',
      'use Sensio\\Bundle\\FrameworkExtraBundle\\Configuration\\Method;',
      'use Sensio\\Bundle\\FrameworkExtraBundle\\Configuration\\Route;', '',
      '/**', ' * @Route("/cart")', ' */',
      'class CartController', '{',
      '    /**', '     * @Route("/items/{id}", name="cart_item")', '     * @Method({"PUT", "DELETE"})', '     */',
      '    public function item() {}', '}',
    ].join('\n') + '\n',
  });
  assert.deepEqual(keys, ['DELETE /cart/items/{id}', 'PUT /cart/items/{id}']);
  assert.doesNotMatch(out, /couldn't read/);
});

test('route config that imports itself in circles, or is very large, is read quickly', () => {
  const cart = { 'src/Controller/CartController.php': controller('App\\Controller', 'CartController', "    #[Route('/cart', methods: ['GET'])]\n    public function show() {}") };
  // twelve files each importing all of them (themselves included): Symfony refuses a file already being read
  const circles = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`config/routes/r${i}.yaml`, 'all:\n    resource: ./*.yaml\n    prefix: /x\nc:\n    resource: ../../src/Controller/\n    type: attribute\n']));
  let a;
  const ms = timedMs(() => { a = symfony({ ...circles, ...cart }); });
  assert.ok(a.keys.includes('GET /cart'), a.keys.slice(0, 3).join(', '));
  const benignCircles = Object.fromEntries(Object.entries(circles).map(([file, text]) => [file, benignText(text.length, (i) => `k${i}: v\n`)]));
  const control = controlMs(() => symfony({ ...benignCircles, ...cart }));
  assertWithinBudget('circular imports', ms, control, 40);
  // a megabyte of routes
  // scaling: 20000 routes must not cost much more than ten times 2000
  const routesYaml = (n) => Array.from({ length: n }, (_, i) => `r${i}:\n    path: /r${i}\n    controller: App\\Controller\\CartController::show\n`).join('');
  const bigYaml = routesYaml(20000), smallYaml = routesYaml(2000);
  let b;
  const big = timedMs(() => { b = symfony({ 'config/routes.yaml': bigYaml, ...cart }); });
  assert.equal(b.keys.length, 20000);
  const small = controlMs(() => symfony({ 'config/routes.yaml': smallYaml, ...cart }));
  assertWithinBudget('20000 routes against 2000', big, small, 50);
});

test("an import whose path can't be read: its routes are kept at their own address, and the scan says why", () => {
  const { keys, out } = symfony({
    'config/routes.php': "<?php\nuse Symfony\\Component\\Routing\\Loader\\Configurator\\RoutingConfigurator;\n\nreturn static function (RoutingConfigurator $routes): void {\n    $routes->import(CONTROLLERS_DIR, 'attribute')->prefix('/v2');\n};\n",
    'src/Controller/CartController.php': controller('App\\Controller', 'CartController', "    #[Route('/cart', methods: ['GET'])]\n    public function show() {}"),
  });
  assert.deepEqual(keys, ['GET /cart']);
  assert.match(out, /SYMFONY[\s\S]*config\/routes\.php[\s\S]*(?:can't|couldn't) read/);
});

// ---------- the finer points of Symfony's own loaders ----------

const ALL = { 'config/routes.yaml': 'c:\n    resource: ../src/Controller/\n    type: attribute\n' };

test('a path per language is an endpoint per language, under the matching prefix', () => {
  const body = "    #[Route(path: ['en' => '/about', 'fr' => '/a-propos'], name: 'about', methods: ['GET'])]\n    public function about() {}";
  assert.deepEqual(symfony({ ...ALL, 'src/Controller/A.php': controller('App\\Controller', 'A', body) }).keys.sort(), ['GET /a-propos', 'GET /about']);
  assert.deepEqual(symfony({
    'config/routes.yaml': 'c:\n    resource: ../src/Controller/\n    type: attribute\n    prefix:\n        en: /en\n        fr: /fr\nhelp:\n    path:\n        en: /help\n        fr: /aide\n    controller: App\\Controller\\A::plain\n    methods: GET\n',
    'src/Controller/A.php': controller('App\\Controller', 'A', body + "\n\n    #[Route('/plain', name: 'plain', methods: ['GET'])]\n    public function plain() {}"),
  }).keys.sort(), ['GET /aide', 'GET /en/about', 'GET /en/plain', 'GET /fr/a-propos', 'GET /fr/plain', 'GET /help']);
});

test("a method's route with no path answers at the class's path; one that can't be read isn't guessed", () => {
  const { keys } = symfony({ ...ALL, 'src/Controller/A.php': controller('App\\Controller', 'A',
    "    #[Route(name: 'index', methods: ['GET'])]\n    public function index() {}\n\n    #[Route(self::PATH, name: 'other', methods: ['GET'])]\n    public function other() {}").replace('class A', "#[Route('/api')]\nclass A") });
  assert.deepEqual(keys, ['GET /api']);
});

test('route config in PHP: the else of a production block is another environment', () => {
  const add = (p) => `$routes->add('${p}', '/${p}')->controller([A::class, 'go'])->methods(['GET']);`;
  const { keys } = symfony({
    'config/routes.php': `<?php\nuse Symfony\\Component\\Routing\\Loader\\Configurator\\RoutingConfigurator;\nuse App\\Controller\\A;\nreturn function (RoutingConfigurator $routes) {\n    if ($routes->env() === 'prod') { ${add('prod')} } elseif ($routes->env() === 'test') { ${add('test')} } else { ${add('debug')} }\n    if ($routes->env() === 'dev') { ${add('dev')} } else { ${add('live')} }\n};\n`,
    'src/Controller/A.php': controller('App\\Controller', 'A', '    public function go() {}'),
  });
  assert.deepEqual(keys.sort(), ['GET /live', 'GET /prod']);
});

test("an import's methods replace those of the routes it brings in", () => {
  const { keys } = symfony({
    'config/routes.yaml': ALL['config/routes.yaml'] + '    methods: [GET]\n',
    'src/Controller/A.php': controller('App\\Controller', 'A', "    #[Route('/any', name: 'any')]\n    public function any() {}\n\n    #[Route('/post', name: 'post', methods: ['POST'])]\n    public function post() {}"),
  });
  assert.deepEqual(keys.sort(), ['GET /any', 'GET /post']);
});

test('actions inherited from a base controller are served under each class that extends it', () => {
  const list = "    #[Route('/list', name: 'list', methods: ['GET'])]\n    public function list() {}\n\n    #[Route('/drop', name: 'drop', methods: ['DELETE'])]\n    public function drop() {}";
  const { keys } = symfony({ ...ALL,
    'src/Base/Crud.php': controller('App\\Base', 'Crud', list).replace('class Crud', 'abstract class Crud'),
    'src/Controller/Products.php': controller('App\\Controller', 'Products', '    public function drop() {}').replace('class Products', "#[Route('/products', name: 'products_')]\nclass Products extends \\App\\Base\\Crud"),
    'src/Controller/Orders.php': controller('App\\Controller', 'Orders', '').replace('class Orders', "#[Route('/orders', name: 'orders_')]\nclass Orders extends \\App\\Base\\Crud"),
    'src/Controller/Bare.php': '<?php\nnamespace App\\Controller;\nclass Bare extends \\App\\Base\\Single {}\n',
    'src/Base/Single.php': controller('App\\Base', 'Single', "    #[Route('/single', name: 'single', methods: ['GET'])]\n    public function single() {}").replace('class Single', 'abstract class Single'),
  });
  // (Products declares drop() again, with no route)
  assert.deepEqual(keys.sort(), ['DELETE /orders/drop', 'GET /orders/list', 'GET /products/list', 'GET /single']);
});

test('annotations written through an imported namespace or another name', () => {
  const { keys } = symfony({ ...ALL,
    'src/Controller/A.php': "<?php\nnamespace App\\Controller;\n\nuse Symfony\\Component\\Routing\\Annotation as Routing;\nuse Symfony\\Component\\Routing\\Annotation\\Route as Address;\n\nclass A\n{\n    /**\n     * @Routing\\Route(\"/products\", methods={\"GET\"})\n     */\n    public function products() {}\n\n    /**\n     * @Address({\"en\"=\"/hi\", \"fr\"=\"/salut\"}, name=\"hi\", methods={\"GET\"})\n     */\n    public function hi() {}\n\n    /** @Other(\"/nothing\") */\n    public function other() {}\n}\n" });
  assert.deepEqual(keys.sort(), ['GET /hi', 'GET /products', 'GET /salut']);
});

test("a route without a name gets FrameworkBundle's, so config can replace it", () => {
  const { keys } = symfony({
    'config/routes.yaml': ALL['config/routes.yaml'] + 'app_product_list:\n    path: /catalog\n    controller: App\\Controller\\ProductController::list\n    methods: GET\n',
    'src/Controller/ProductController.php': controller('App\\Controller', 'ProductController', "    #[Route('/products', methods: ['GET'])]\n    public function list() {}"),
  });
  assert.deepEqual(keys, ['GET /catalog']);
});

test("an XML import isn't read, so the controllers it might load are still listed", () => {
  const { keys } = symfony({
    'config/routes.yaml': 'x:\n    resource: routes.xml\n    type: xml\n', 'config/routes.xml': '<routes/>',
    'src/Controller/A.php': controller('App\\Controller', 'A', "    #[Route('/a', methods: ['GET'])]\n    public function a() {}"),
  });
  assert.deepEqual(keys, ['GET /a']);
});

test('actions a controller takes from traits, its own and its base class\'s', () => {
  const trait = (name, body, use = '') => controller('App\\Shared', name, `${use}${body}`).replace(`class ${name}`, `trait ${name}`);
  const { keys } = symfony({ ...ALL,
    'src/Shared/Common.php': trait('Common', "    #[Route('/a', methods: ['GET'])]\n    public function a() {}", '    use Deeper;\n\n'),
    'src/Shared/Deeper.php': trait('Deeper', "    #[Route('/b', methods: ['GET'])]\n    public function b() {}"),
    'src/Controller/One.php': controller('App\\Controller', 'One', '    use \\App\\Shared\\Common;').replace('class One', "#[Route('/api')]\nclass One"),
    'src/Controller/Plain.php': '<?php\nnamespace App\\Controller;\nuse App\\Shared\\Deeper;\nclass Plain\n{\n    use Deeper;\n}\n',
  });
  assert.deepEqual(keys.sort(), ['GET /api/a', 'GET /api/b', 'GET /b']);
});

test('PHP route config chained through several add() calls, and methods joined with |', () => {
  const { keys } = symfony({
    'config/routes.php': "<?php\nuse Symfony\\Component\\Routing\\Loader\\Configurator\\RoutingConfigurator;\nuse App\\Controller\\A;\nreturn function (RoutingConfigurator $routes) {\n    $routes->add('first', '/first')->controller([A::class, 'one'])->methods(['GET'])\n        ->add('second', '/second')->controller([A::class, 'two'])->methods(['PUT|PATCH']);\n    $routes->import('../src/Controller/', 'attribute');\n};\n",
    'src/Controller/A.php': controller('App\\Controller', 'A', "    public function one() {}\n\n    public function two() {}\n\n    #[Route('/items', methods: 'GET|POST')]\n    public function items() {}"),
  });
  assert.deepEqual(keys.sort(), ['GET /first', 'GET /items', 'PATCH /second', 'POST /items', 'PUT /second']);
});

test("a route on a class whose __invoke() is inherited, and the standard recipe's routing.controllers", () => {
  const { keys } = symfony({
    'config/routes.yaml': 'controllers:\n    resource: routing.controllers\n',
    'src/Base/Page.php': controller('App\\Base', 'Page', '    public function __invoke() {}').replace('class Page', 'abstract class Page'),
    'src/Controller/Home.php': controller('App\\Controller', 'Home', '').replace('class Home', "#[Route('/home', methods: ['GET'])]\nclass Home extends \\App\\Base\\Page"),
    'src/Elsewhere/Items.php': controller('App\\Elsewhere', 'Items', "    #[Route('/items', methods: ['GET'])]\n    public function items() {}"),
  });
  assert.deepEqual(keys.sort(), ['GET /home', 'GET /items']);
});

test('PHP route config giving the controller as a default', () => {
  const root = makeProject({
    'composer.json': '{"require":{"symfony/framework-bundle":"^7"}}',
    'config/routes.php': "<?php\nuse Symfony\\Component\\Routing\\Loader\\Configurator\\RoutingConfigurator;\nuse App\\Controller\\A;\nreturn function (RoutingConfigurator $routes) {\n    $routes->add('items', '/items')->defaults(['_controller' => [A::class, 'items']])->methods(['GET']);\n};\n",
    'src/Controller/A.php': controller('App\\Controller', 'A', '    public function items() {}'),
  }, ARCH);
  try {
    run('scan.mjs', root); run('build.mjs', root, '--no-claude-md');
    assert.deepEqual(readGraph(root).routes.map((r) => `${r.m} ${r.p} ${r.f}`), ['GET /items src/Controller/A.php']);
  } finally { cleanup(root); }
});

test("an import's controller answers every route it brings in", () => {
  const root = makeProject({
    'composer.json': JSON.stringify({ require: { 'symfony/framework-bundle': '^7' }, autoload: { 'psr-4': { 'App\\': 'src/' } } }),
    'config/routes.yaml': "a:\n    resource: child.yaml\n    controller: App\\Controller\\A::go\nb:\n    resource: more.yaml\n    defaults:\n        _controller: App\\Controller\\A::go\nc:\n    resource: more.php\n",
    'config/child.yaml': 'one:\n    path: /one\n    methods: GET\n',
    'config/more.yaml': 'two:\n    path: /two\n    methods: GET\n    controller: App\\Controller\\B::other\n',
    'config/more.php': "<?php\nuse Symfony\\Component\\Routing\\Loader\\Configurator\\RoutingConfigurator;\nuse App\\Controller\\A;\nreturn function (RoutingConfigurator $routes) {\n    $routes->import('last.yaml')->controller([A::class, 'go']);\n};\n",
    'config/last.yaml': 'three:\n    path: /three\n    methods: GET\n',
    'src/Controller/A.php': controller('App\\Controller', 'A', '    public function go() {}'),
    'src/Controller/B.php': controller('App\\Controller', 'B', '    public function other() {}'),
  }, ARCH);
  try {
    run('scan.mjs', root); run('build.mjs', root, '--no-claude-md');
    assert.deepEqual(readGraph(root).routes.map((r) => `${r.m} ${r.p} ${r.f}`).sort(), ['GET /one src/Controller/A.php', 'GET /three src/Controller/A.php', 'GET /two src/Controller/A.php']);
  } finally { cleanup(root); }
});

const symfonyApp = (files) => {
  const dir = makeProject({
    'composer.json': JSON.stringify({ require: { 'symfony/framework-bundle': '^7' }, autoload: { 'psr-4': { 'App\\': 'src/' } } }),
    'src/Kernel.php': "<?php\nnamespace App;\nuse Symfony\\Bundle\\FrameworkBundle\\Kernel\\MicroKernelTrait;\nuse Symfony\\Component\\HttpKernel\\Kernel as BaseKernel;\nclass Kernel extends BaseKernel\n{\n    use MicroKernelTrait;\n}\n",
    'src/Controller/BlogController.php': "<?php\nnamespace App\\Controller;\nuse Symfony\\Component\\Routing\\Attribute\\Route;\nclass BlogController\n{\n    #[Route('/posts', name: 'posts', methods: ['GET'])]\n    public function list() {}\n    public function show() {}\n}\n",
    ...files,
  });
  try {
    run('scan.mjs', dir);
    return readJson(path.join(dir, 'floorplan', '.cache', 'scan.json')).routes.map((r) => `${r.method} ${r.path}`).sort();
  } finally { cleanup(dir); }
};

test('a folder imported without a type is read for its attributes, in YAML and in PHP', () => {
  assert.deepEqual(symfonyApp({ 'config/routes.yaml': 'controllers:\n    resource: ../src/Controller/\n    prefix: /v1\n' }), ['GET /v1/posts']);
  assert.deepEqual(symfonyApp({ 'config/routes.php': "<?php\nuse Symfony\\Component\\Routing\\Loader\\Configurator\\RoutingConfigurator;\nreturn function (RoutingConfigurator $routes): void {\n    $routes->import('../src/Controller/');\n};\n" }), ['GET /posts']);
});

test('routes added to a collection get its prefix, in a chain or through the variable it is kept in', () => {
  assert.deepEqual(symfonyApp({ 'config/routes.php': [
    '<?php', 'use App\\Controller\\BlogController;', 'use Symfony\\Component\\Routing\\Loader\\Configurator\\RoutingConfigurator;',
    'return function (RoutingConfigurator $routes): void {',
    "    $blog = $routes->collection('blog_')->prefix('/blog');",
    "    $blog->add('list', '/')->controller([BlogController::class, 'list'])->methods(['GET']);",
    "    $blog->add('show', '/{id}')->controller([BlogController::class, 'show'])->methods(['GET']);",
    "    $admin = $blog->collection('admin_')->prefix('admin');",
    "    $admin->add('drop', '/drop')->controller([BlogController::class, 'show'])->methods(['DELETE']);",
    "    $routes->collection('shop_')->prefix('/shop')->methods(['POST'])->add('buy', '/buy')->controller([BlogController::class, 'show'])->add('pay', '/pay')->controller([BlogController::class, 'show']);",
    "    $routes->add('home', '/home')->controller([BlogController::class, 'list'])->methods(['GET']);",
    '};', ''].join('\n') }), ['DELETE /blog/admin/drop', 'GET /blog', 'GET /blog/{id}', 'GET /home', 'POST /shop/buy', 'POST /shop/pay']);
});

test('an environment check turned around with ! is read the right way', () => {
  const when = (cond) => symfonyApp({ 'config/routes.php': `<?php\nuse Symfony\\Component\\Routing\\Loader\\Configurator\\RoutingConfigurator;\nreturn function (RoutingConfigurator $routes): void {\n    if (${cond}) {\n        $routes->import('../src/Controller/');\n    }\n};\n` });
  assert.deepEqual(when("!in_array($routes->env(), ['dev', 'test'], true)"), ['GET /posts']);
  assert.deepEqual(when("!in_array($routes->env(), ['prod'], true)"), []);
  assert.deepEqual(when("in_array($routes->env(), ['prod'], true)"), ['GET /posts']);
  assert.deepEqual(when("in_array($routes->env(), ['dev'], true)"), []);
  // each part of a longer condition counts for itself
  assert.deepEqual(when("!in_array($routes->env(), ['dev', 'test'], true) && in_array($routes->env(), ['prod', 'staging'], true)"), ['GET /posts']);
  assert.deepEqual(when("'prod' !== $routes->env() && 'test' !== $routes->env()"), []);
  assert.deepEqual(when("'dev' === $routes->env() || 'prod' === $routes->env()"), ['GET /posts']);
  // compared with something only known at run time, it may be production
  for (const cond of ['$routes->env() === $environment', '$routes->env() !== $environment', "in_array($routes->env(), [$extra, 'dev'], true)", '$routes->env() === self::LIVE', "$routes->env() === $other || $routes->env() === 'dev'"]) assert.deepEqual(when(cond), ['GET /posts'], cond);
  assert.deepEqual(when("$environment === 'dev'"), []);
  // a group turned around is its own part of the condition
  for (const [cond, served] of [["$routes->env() === 'prod' && !(function_exists('x'))", 1], ["!($routes->env() === 'dev')", 1], ["!($routes->env() === 'prod')", 0], ["!($routes->env() === 'dev' || $routes->env() === 'test')", 1],
    ["($routes->env() === 'dev') && !(function_exists('x'))", 0], ["!($routes->env() !== 'prod') && ($debug || $routes->env() === 'prod')", 1]]) assert.deepEqual(when(cond), served ? ['GET /posts'] : [], cond);
});

test("a path written with the project folder's parameter is read; one with another parameter is said to be unread", () => {
  assert.deepEqual(symfonyApp({ 'config/routes.yaml': "c:\n    resource: '%kernel.project_dir%/src/Controller/'\n" }), ['GET /posts']);
  const dir = makeProject({ 'composer.json': '{"require":{"symfony/framework-bundle":"^7"}}', 'src/Kernel.php': "<?php\nnamespace App;\nuse Symfony\\Bundle\\FrameworkBundle\\Kernel\\MicroKernelTrait;\nuse Symfony\\Component\\HttpKernel\\Kernel as BaseKernel;\nclass Kernel extends BaseKernel\n{\n    use MicroKernelTrait;\n}\n", 'config/routes.yaml': "c:\n    resource: '%app.controllers%/'\n" });
  try { assert.match(run('scan.mjs', dir), /config\/routes\.yaml:1/); } finally { cleanup(dir); }
});

test("kernel.root_dir is the folder the Kernel is in", () => {
  assert.deepEqual(symfonyApp({ 'config/routes.yaml': "c:\n    resource: '%kernel.root_dir%/Controller/'\n" }), ['GET /posts']);
});

test("an exclude written with the project folder's parameter leaves its files out", () => {
  const files = (exclude) => ({
    'src/Controller/HiddenController.php': "<?php\nnamespace App\\Controller;\nuse Symfony\\Component\\Routing\\Attribute\\Route;\nclass HiddenController\n{\n    #[Route('/hidden', methods: ['GET'])]\n    public function hidden() {}\n}\n",
    'config/routes.yaml': `c:\n    resource: '%kernel.project_dir%/src/Controller/'\n    type: attribute\n    exclude: '${exclude}'\n`,
  });
  assert.deepEqual(symfonyApp(files('%kernel.project_dir%/src/Controller/HiddenController.php')), ['GET /posts']);
  assert.deepEqual(symfonyApp(files('%kernel.root_dir%/Controller/HiddenController.php')), ['GET /posts']);
});
