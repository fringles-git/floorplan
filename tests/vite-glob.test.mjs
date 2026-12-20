// Vite's import.meta.glob links the importing file to every file its patterns match: relative to the file,
// from the Vite root for a leading '/', several patterns in an array, '!' patterns left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { lib, makeProject, scanAndBuild, readGraph, cleanup, timedMs, controlMs, benignText, assertWithinBudget } from './helpers.mjs';

const ARCH = { project: { name: 'App', summary: 'A sample app.' }, nodes: [{ id: 'app', label: 'App', kind: 'service', summary: 'The app.', paths: ['**'] }] };

test('import.meta.glob: each pattern links to the files it matches', () => {
  const root = makeProject({
    'package.json': JSON.stringify({ name: 'workspace', private: true }),
    'web/package.json': JSON.stringify({ name: 'web' }),
    'web/src/main.js': [
      "const pages = import.meta.glob('/src/pages/**/*.vue');",
      "const api = import.meta.glob('./api/*Client.js', { eager: true });",
      "const widgets = import.meta.glob(['./widgets/*.vue', '!./widgets/Legacy*.vue']);",
      "const panels = import.meta.glob<{ default: object }>(['./panels/{Left,Right}.vue', './*.js']);",
      "const mixed = import.meta.glob(['./api/helpers.js', name]);",
      "const computed = import.meta.glob(`./${'x'}/*.js`);",
      'console.log(pages, api, widgets, computed);',
    ].join('\n'),
    'web/src/pages/Home.vue': '<template><p>home</p></template>',
    'web/src/pages/orders/List.vue': '<template><p>orders</p></template>',
    'web/src/pages/notes.md': 'not a page',
    'web/src/api/ordersClient.js': 'export const orders = 1;',
    'web/src/api/helpers.js': 'export const helper = 1;',
    'web/src/panels/Left.vue': '<template><p>left</p></template>',
    'web/src/panels/Top.vue': '<template><p>top</p></template>',
    'web/src/widgets/Clock.vue': '<template><p>clock</p></template>',
    'web/src/widgets/LegacyClock.vue': '<template><p>old clock</p></template>',
    'src/pages/Elsewhere.vue': '<template><p>outside the Vite root</p></template>',
  }, { repos: ['.'], arch: ARCH });
  try {
    scanAndBuild(root);
    const imports = readGraph(root).links.filter((l) => l.k === 'import').map((l) => `${l.a.slice(2)} -> ${l.b.slice(2)}`).sort();
    assert.deepEqual(imports, [
      'web/src/main.js -> web/src/api/ordersClient.js',
      'web/src/main.js -> web/src/pages/Home.vue',
      'web/src/main.js -> web/src/pages/orders/List.vue',
      'web/src/main.js -> web/src/panels/Left.vue',
      'web/src/main.js -> web/src/widgets/Clock.vue',
    ]);
    const scan = JSON.parse(fs.readFileSync(path.join(root, 'floorplan/.cache/scan.json'), 'utf8'));
    const lazy = Object.fromEntries(scan.edges.filter((e) => e.from === 'web/src/main.js').map((e) => [e.to, !!e.dynamic]));
    assert.equal(lazy['web/src/api/ordersClient.js'], false);
    assert.equal(lazy['web/src/pages/Home.vue'], true);
  } finally {
    cleanup(root);
  }
});

test('brackets are a set of characters unless escaped, and base moves where relative patterns start', () => {
  const page = '<template><p>page</p></template>';
  const root = makeProject({
    'package.json': '{}',
    'src/main.js': "import.meta.glob('./pages/[ab].vue');\nimport.meta.glob('./pages/\\\\[id\\\\].vue');\n",
    'src/based.js': "import.meta.glob(['./**/*.js', '!**/*.test.js'], { base: './lib' });\nimport.meta.glob('./*.vue', { base: name });\n",
    'src/pages/a.vue': page, 'src/pages/b.vue': page, 'src/pages/i.vue': page, 'src/pages/[id].vue': page, 'src/Top.vue': page,
    'src/lib/one.js': 'export {};', 'src/lib/deep/two.js': 'export {};', 'src/lib/one.test.js': 'export {};', 'src/other.js': 'export {};',
  }, { repos: ['.'], arch: ARCH });
  try {
    scanAndBuild(root);
    const to = (from) => readGraph(root).links.filter((l) => l.k === 'import' && l.a === `f:${from}`).map((l) => l.b.slice(2)).sort();
    assert.deepEqual(to('src/main.js'), ['src/pages/[id].vue', 'src/pages/a.vue', 'src/pages/b.vue']);
    assert.deepEqual(to('src/based.js'), ['src/lib/deep/two.js', 'src/lib/one.js']);
  } finally { cleanup(root); }
});

test('dollar signs, groups and function types in a glob call', () => {
  const page = 'export {};';
  const root = makeProject({
    'package.json': '{}',
    'src/a.js': "import.meta.glob('./routes/$*.tsx');\nimport.meta.glob(`./routes/${name}.tsx`);\n",
    'src/b.js': "import.meta.glob(['./routes/*.tsx', '!./routes/*.@(test|spec).tsx']);\n",
    'src/c.ts': "import.meta.glob<{ default: (a: Array<string>) => unknown }>('./routes/home.tsx');\n",
    'src/d.js': "import.meta.glob(['./routes/*.tsx', '!./routes/!(home).tsx']);\n",
    'src/routes/$id.tsx': page, 'src/routes/home.tsx': page, 'src/routes/home.test.tsx': page,
  }, { repos: ['.'], arch: ARCH });
  try {
    scanAndBuild(root);
    const to = (from) => readGraph(root).links.filter((l) => l.k === 'import' && l.a === `f:src/${from}`).map((l) => l.b.slice(13)).sort();
    assert.deepEqual([to('a.js'), to('b.js'), to('c.ts'), to('d.js')], [['$id.tsx'], ['$id.tsx', 'home.tsx'], ['home.tsx'], []]);
  } finally { cleanup(root); }
});

test("a glob call's own options, hidden files, and an importer in a [param] folder", () => {
  const page = 'export {};';
  const root = makeProject({
    'package.json': '{}',
    'src/a.js': "import.meta.glob('./pages/*.js', { query: { base: 'preview', eager: true } });\n",
    'src/b.js': "import.meta.glob('./pages/**/*.js', { exhaustive: true });\n",
    'src/c.js': "import.meta.glob('./pages/**/*.js');\n",
    'src/d.js': "import.meta.glob('./pages/.draft/*.js');\n",
    'src/f.js': "import.meta.glob('./*.js', { base: './pages' + '/nested' });\n",
    'src/[id]/e.js': "import.meta.glob('./parts/*.js');\n", 'src/[id]/parts/one.js': page,
    'src/pages/a.js': page, 'src/preview/pages/b.js': page, 'src/pages/.hidden.js': page, 'src/pages/.draft/c.js': page,
  }, { repos: ['.'], arch: ARCH });
  try {
    scanAndBuild(root);
    const to = (from) => readGraph(root).links.filter((l) => l.k === 'import' && l.a === `f:src/${from}`).map((l) => l.b.slice(6)).sort();
    assert.deepEqual(to('a.js'), ['pages/a.js']);
    assert.deepEqual(to('b.js'), ['pages/.draft/c.js', 'pages/.hidden.js', 'pages/a.js']);
    assert.deepEqual(to('c.js'), ['pages/a.js']);
    assert.deepEqual(to('d.js'), ['pages/.draft/c.js']);
    assert.deepEqual(to('[id]/e.js'), ['[id]/parts/one.js']);
    assert.deepEqual(to('f.js'), []);
  } finally { cleanup(root); }
});

test('a project glob matches what its tool would, and never slowly', async () => {
  const { projectGlob } = await lib('common.mjs');
  const g = (p, f) => projectGlob(p)(f);
  for (const [p, yes, no] of [
    ['src/**', ['src/a', 'src/a/b.js'], ['src', 'lib/a']], ['src/**/x.js', ['src/x.js', 'src/a/b/x.js'], ['src/ax.js']],
    ['a/*.{js,{c,m}ts}', ['a/b.js', 'a/b.mts'], ['a/b.ts', 'a/b/c.js']], ['a/[!a-c]?.js', ['a/dz.js'], ['a/bz.js', 'a/d.js']],
    ['a/*.@(test|spec).js', ['a/b.test.js', 'a/b.spec.js'], ['a/b.js']], ['a/b?(.min|.{x,y}).js', ['a/b.js', 'a/b.min.js', 'a/b.y.js'], ['a/b.z.js']],
    ['(app)/(a|b(c|d)).js', ['(app)/a.js', '(app)/bd.js'], ['app/a.js', '(app)/b.js']],
    ['a/\\{b\\}.js', ['a/{b}.js'], ['a/b.js']], ['a*b*c', ['abc', 'aXbbXc'], ['acb']],
  ]) { for (const f of yes) assert.ok(g(p, f), `${p} ~ ${f}`); for (const f of no) assert.ok(!g(p, f), `${p} !~ ${f}`); }
  assert.equal(projectGlob('a/{b,c'), null);
  assert.equal(projectGlob('a/[b'), null);
  for (const p of ['a/!(b).js', 'a/+(b|c).js', 'a/*(b|c).js']) assert.equal(projectGlob(p), null, p);
  assert.equal(projectGlob('{a,b}'.repeat(40)), null);
  const ms = timedMs(() => {
    for (let i = 0; i < 200; i++) assert.equal(g('src/*a*a*a*a*a*a*a*ab.js', `src/${'a'.repeat(250)}.js`), false);
    assert.equal(g('**/a/'.repeat(50) + 'b.js', 'a/'.repeat(2000) + 'c.js'), false);
  });
  const benignName = `src/${benignText(250, (i) => String.fromCharCode(98 + (i % 20)))}.js`;
  const benignPath = benignText('a/'.repeat(2000).length + 5, (i) => `${String.fromCharCode(98 + (i % 20))}/`);
  const control = controlMs(() => {
    for (let i = 0; i < 200; i++) g('src/*a*a*a*a*a*a*a*ab.js', benignName);
    g('**/a/'.repeat(50) + 'b.js', benignPath);
  });
  assertWithinBudget('wildcards in a pattern and a long path', ms, control, 100);
});

test('a pattern stuffed with wildcards, or a file full of globs, is read quickly', () => {
  const files = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`src/${'aaaa/'.repeat(8)}a${i}.js`, 'export {};']));
  const project = (mainJs) => makeProject({ 'package.json': '{}', 'src/main.js': mainJs, ...files }, { repos: ['.'], arch: ARCH });
  const hostileMain = `import.meta.glob('./${'**/'.repeat(60)}b.js');\nimport.meta.glob('./${'*a'.repeat(60)}b.js');\nimport.meta.glob('./${'{a,a}'.repeat(50)}b.js');\n` + "import.meta.glob('./**/*.js', ".repeat(20000);
  const root = project(hostileMain);
  const control = project(benignText(hostileMain.length));
  try {
    const base = timedMs(() => scanAndBuild(control));
    const ms = timedMs(() => scanAndBuild(root));
    assertWithinBudget('a file full of globs', ms, base, 100);
  } finally { cleanup(root); cleanup(control); }
});

test('what a glob leaves out, its root and its type assertions are read as Vite 8 reads them', () => {
  const page = 'export default 1;\n', call = (args) => `export default import.meta.glob(${args});\n`;
  const root = makeProject({
    'package.json': '{}', 'web/package.json': '{}', 'web/vite.config.js': page, 'web/src/package.json': '{"type":"module"}',
    'shared/a.js': page, 'shared/a.test.js': page, 'web/src/views/v.js': page, 'web/lib/s.js': page,
    'web/app/pages/a.js': page, 'web/app/pages/old.js': page, 'web/app/pages/legacy/b.js': page, 'web/app/hid/.env.js': page, 'web/app/hid/h.js': page,
    'web/app/outside.js': call("['../../shared/*.js', '!**/*.test.js']"),
    'web/app/folder.js': call("['./pages/**/*.js', '!./pages/legacy']"),
    'web/app/slash.js': call("['./pages/**/*.js', '!**/legacy/']"),
    'web/app/alias.js': call("['./pages/*.js', '!@/pages/old.js']"),
    'web/app/brace.js': call("'./{pages,../lib}/*.js'"),
    'web/app/dot.js': call("['./hid/.env.js', './hid/*.js', '!./hid/*.js']"),
    'web/src/root.js': call("'/src/views/*.js'"),
    'web/app/const.ts': call("['./pages/*.js'] as const"),
    'web/app/string.ts': call("'./pages/*.js' as string"),
  }, { repos: ['.'], arch: ARCH });
  try {
    scanAndBuild(root);
    const links = readGraph(root).links.filter((l) => l.k === 'import'), to = (from) => links.filter((l) => l.a === `f:web/${from}`).map((l) => l.b.slice(2)).sort();
    const pages = ['web/app/pages/a.js', 'web/app/pages/old.js'];
    assert.deepEqual(to('app/outside.js'), ['shared/a.js']);
    for (const f of ['folder.js', 'slash.js', 'const.ts', 'string.ts']) assert.deepEqual(to(`app/${f}`), pages, f);
    for (const f of ['alias.js', 'brace.js']) assert.deepEqual(to(`app/${f}`), [], f); // an alias isn't followed: left unlinked
    assert.deepEqual(to('app/dot.js'), ['web/app/hid/.env.js']);
    assert.deepEqual(to('src/root.js'), ['web/src/views/v.js']);
  } finally { cleanup(root); }
});
