// A codebase root that is itself a git repo can hold other repos it doesn't track, such as clones it ignores (upstream
// #226): they are part of the codebase. Its submodules, worktrees and tool folders are not extra ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeProject, scanAndBuild, readGraph, cleanup, lib } from './helpers.mjs';

const arch = { project: { name: 'Home', summary: 'Test fixture.' }, nodes: [{ id: 'a', label: 'A', kind: 'service', summary: 'All.', paths: ['**'] }] };
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'protocol.file.allow=always', ...args], { stdio: 'pipe' });
const { discover } = await lib('common.mjs');
const found = (root) => discover(root).repos.map((r) => r.path).sort();

test('repos a root repo ignores, or has not added, are mapped with it (#226)', () => {
  const root = makeProject({
    '.gitignore': '/app/\n/clones/\n', 'main.js': 'export const a = 1;\n',
    'app/x.js': 'export const b = 1;\n', 'clones/deep/api/y.js': 'export const c = 1;\n', 'new/z.js': 'export const d = 1;\n',
    'clones/notes.txt': 'not in a repo\n',
  }, { repos: ['app', 'clones/deep/api', 'new', '.'], arch });
  try {
    scanAndBuild(root);
    const g = readGraph(root);
    assert.deepEqual(g.meta.repos.map((r) => r.path).sort(), ['.', 'app', 'clones/deep/api', 'new']);
    assert.deepEqual(g.files.map((f) => `${f.r}|${f.p}`).filter((f) => f.endsWith('.js')).sort(), ['.|main.js', 'app|app/x.js', 'clones/deep/api|clones/deep/api/y.js', 'new|new/z.js']);
    assert.ok(!g.files.some((f) => f.p === 'clones/notes.txt'), 'an ignored file outside those repos stays out');
  } finally { cleanup(root); }
});

test('installed packages, tool folders, submodules and worktrees of a root repo are not extra repos', () => {
  const root = makeProject({
    '.gitignore': 'node_modules/\nvendor/\n.tools/\nwt/\n', 'main.js': 'export const a = 1;\n',
    'node_modules/dep/i.js': 'x\n', 'vendor/lib/i.js': 'x\n', '.tools/t/i.js': 'x\n',
  }, { repos: ['node_modules/dep', 'vendor/lib', '.tools/t', '.'], arch });
  const other = makeProject({ 'lib.js': 'export const s = 1;\n' }, { repos: ['.'], arch });
  try {
    git(other, 'add', 'lib.js'); git(other, 'commit', '-qm', 'one');
    git(root, 'add', 'main.js', '.gitignore'); git(root, 'commit', '-qm', 'one');
    git(root, 'submodule', '--quiet', 'add', other, 'sub');
    git(root, 'worktree', 'add', '-q', path.join(root, 'wt', 'branch'));
    assert.ok(fs.existsSync(path.join(root, 'sub', '.git')) && fs.existsSync(path.join(root, 'wt', 'branch', '.git')));
    assert.deepEqual(found(root), ['.']);
  } finally { cleanup(root); cleanup(other); }
});
