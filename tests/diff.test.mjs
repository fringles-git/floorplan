import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { buildDiffOverlay, summarizeDiffOverlay } from '../skills/floorplan/scripts/lib/diff.mjs';
import { makeProject, run, readJson, cleanup } from './helpers.mjs';

test('diff overlay follows transitive imports and matched HTTP routes to endpoints and screens', () => {
  const root = makeProject({
    'README.md': 'Shop\n',
    'api/package.json': JSON.stringify({ name: 'shop-api', type: 'module', dependencies: { express: '^4' } }),
    'api/src/orders.ts': 'export function listOrders() { return []; }\n',
    'api/src/routes.ts': [
      `import express from 'express';`,
      `import { listOrders } from './orders.js';`,
      `const app = express();`,
      `app.get('/api/orders', (req, res) => res.json(listOrders()));`,
    ].join('\n'),
    'web/package.json': JSON.stringify({ name: 'shop-web', type: 'module', dependencies: { next: '^14', react: '^18' } }),
    'web/src/api.ts': `export const listOrders = () => fetch('/api/orders').then((r) => r.json());\n`,
    'web/app/orders/page.tsx': [
      `import { listOrders } from '../../src/api';`,
      `export default function OrdersPage() { return <button onClick={listOrders}>Orders</button>; }`,
    ].join('\n'),
  }, { repos: ['.'], arch: {
    project: { name: 'Shop', summary: 'A sample shop.', entrypoints: ['web/app/orders/page.tsx'] },
    nodes: [
      { id: 'api', label: 'Shop server', kind: 'service', summary: 'The shop server.', paths: ['api/**'] },
      { id: 'web', label: 'Shop website', kind: 'ui', summary: 'The shop website.', paths: ['web/**'] },
    ],
  } });

  try {
    execFileSync('git', ['add', 'README.md', 'api', 'web'], { cwd: root });
    execFileSync('git', ['-c', 'user.name=Floorplan tests', '-c', 'user.email=floorplan@example.test', 'commit', '-qm', 'fixture baseline'], { cwd: root });
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(root, 'README.md'), 'Shop\nstaged change\n');
    execFileSync('git', ['add', 'README.md'], { cwd: root });
    fs.writeFileSync(path.join(root, 'api/src/orders.ts'), 'export function listOrders() { return ["changed"]; }\n');

    run('scan.mjs', root);
    const report = run('build.mjs', root, '--diff', '--no-claude-md');
    const overlay = readJson(path.join(root, 'floorplan/diff-overlay.json'));

    assert.deepEqual(overlay.changedFiles, ['README.md', 'api/src/orders.ts']);
    assert.ok(overlay.impactedNodes.some((item) => item.id === 'f:api/src/routes.ts' && item.depth === 1));
    assert.ok(overlay.impactedNodes.some((item) => item.id === 'f:web/src/api.ts' && item.depth === 2));
    assert.ok(overlay.impactedNodes.some((item) => item.id === 'f:web/app/orders/page.tsx' && item.depth === 3));
    assert.deepEqual(overlay.affectedEndpoints.map(({ method, path: routePath, depth }) => [method, routePath, depth]), [['GET', '/api/orders', 1]]);
    assert.equal(overlay.affectedScreens.length, 1);
    assert.equal(overlay.affectedScreens[0].url, '/orders');
    assert.equal(overlay.affectedScreens[0].depth, 3);
    assert.equal(overlay.topRiskEntrypoints[0].file, 'web/app/orders/page.tsx');
    assert.match(report, /DIFF IMPACT/);
    assert.match(fs.readFileSync(path.join(root, 'floorplan/index.html'), 'utf8'), /Diff overlay/);
    assert.equal(execFileSync('git', ['check-ignore', 'floorplan/diff-overlay.json'], { cwd: root, encoding: 'utf8' }).trim(), 'floorplan/diff-overlay.json');

    run('build.mjs', root, '--diff', '--base', base, '--no-claude-md');
    assert.deepEqual(readJson(path.join(root, 'floorplan/diff-overlay.json')).changedFiles, overlay.changedFiles);
  } finally {
    cleanup(root);
  }
});
test('deleted files and renamed-away paths are reported as not on the map', () => {
  const overlay = buildDiffOverlay({ files: [{ p: 'new.js' }], links: [] }, ['old.js', 'new.js', 'gone.js']);
  assert.deepEqual(overlay.unmappedFiles, ['gone.js', 'old.js']);
  assert.match(summarizeDiffOverlay(overlay).join('\n'), /not on the map .*gone\.js, old\.js/);
});

test('a single-HTML copy to share leaves the diff overlay out', () => {
  const root = makeProject({ 'src/a.js': 'export const a = 1;\n' }, { repos: ['.'], arch: {
    project: { name: 'Tiny', summary: 'Tiny.' },
    nodes: [{ id: 'app', label: 'App', kind: 'service', summary: 'The app.', paths: ['src/**'] }],
  } });
  try {
    const git = (...args) => execFileSync('git', ['-c', 'user.name=Floorplan tests', '-c', 'user.email=floorplan@example.test', ...args], { cwd: root });
    git('add', 'src'); git('commit', '-qm', 'base');
    fs.writeFileSync(path.join(root, 'src/a.js'), 'export const a = 2;\n');
    run('scan.mjs', root);
    run('build.mjs', root, '--diff', '--no-claude-md');
    assert.match(fs.readFileSync(path.join(root, 'floorplan/index.html'), 'utf8'), /"diffOverlay":/);
    const out = path.join(root, 'floorplan', 'shared.html');
    execFileSync(process.execPath, [path.join(root, 'floorplan/serve.mjs'), '--export', out], { stdio: 'pipe' });
    assert.doesNotMatch(fs.readFileSync(out, 'utf8'), /"diffOverlay":/);
  } finally {
    cleanup(root);
  }
});
