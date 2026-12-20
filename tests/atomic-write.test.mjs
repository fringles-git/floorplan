import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeFilesAtomic } from '../skills/floorplan/scripts/lib/atomic-write.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'floorplan-atomic-'));
const leftovers = (dir) => fs.readdirSync(dir).filter((n) => /\.(tmp|old)$/.test(n));

test('writes every file, replacing the old ones, and leaves no temp files', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'graph.json'), 'old graph');
  writeFilesAtomic(new Map([
    [path.join(dir, 'graph.json'), 'new graph'],
    [path.join(dir, 'index.html'), '<html></html>'],
    [path.join(dir, '.cache', 'skill.json'), '{}'],
  ]));
  assert.equal(fs.readFileSync(path.join(dir, 'graph.json'), 'utf8'), 'new graph');
  assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), '<html></html>');
  assert.equal(fs.readFileSync(path.join(dir, '.cache', 'skill.json'), 'utf8'), '{}');
  assert.deepEqual(leftovers(dir), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an interrupted write changes nothing: the old files stay and no temp file is left', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'graph.json'), 'old graph');
  fs.writeFileSync(path.join(dir, 'index.html'), 'old page');
  let calls = 0;
  const write = (file, data) => {
    if (++calls === 2) throw new Error('disk full');   // the second file fails while still being staged
    fs.writeFileSync(file, data);
  };
  assert.throws(() => writeFilesAtomic(new Map([
    [path.join(dir, 'graph.json'), 'new graph'],
    [path.join(dir, 'index.html'), 'new page'],
  ]), { write }), /disk full/);
  assert.equal(fs.readFileSync(path.join(dir, 'graph.json'), 'utf8'), 'old graph');
  assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), 'old page');
  assert.deepEqual(leftovers(dir), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a failure while swapping puts the files already swapped back', () => {
  const dir = tmp();
  const graph = path.join(dir, 'graph.json'), page = path.join(dir, 'index.html');
  fs.writeFileSync(graph, 'old graph');
  fs.writeFileSync(page, 'old page');
  let renames = 0;
  const rename = (from, to) => {
    // the first two renames are the swap of graph.json (aside, then in); the third is index.html moving aside: fail it
    if (++renames === 3) throw new Error('file in use');
    fs.renameSync(from, to);
  };
  assert.throws(() => writeFilesAtomic(new Map([[graph, 'new graph'], [page, 'new page']]), { rename }), /file in use/);
  assert.equal(fs.readFileSync(graph, 'utf8'), 'old graph');
  assert.equal(fs.readFileSync(page, 'utf8'), 'old page');
  assert.deepEqual(leftovers(dir), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a target that is a folder is refused before any file is swapped', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'graph.json'), 'old graph');
  fs.mkdirSync(path.join(dir, 'index.html'));
  assert.throws(() => writeFilesAtomic(new Map([
    [path.join(dir, 'graph.json'), 'new graph'],
    [path.join(dir, 'index.html'), 'new page'],
  ])), (e) => e.code === 'EISDIR');
  assert.equal(fs.readFileSync(path.join(dir, 'graph.json'), 'utf8'), 'old graph');
  assert.deepEqual(leftovers(dir), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a temp file that fails half-way through its write is removed', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'graph.json'), 'old graph');
  const write = (file, data) => { fs.writeFileSync(file, data.slice(0, 3)); throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' }); };
  assert.throws(() => writeFilesAtomic(new Map([[path.join(dir, 'graph.json'), 'new graph']]), { write }), /ENOSPC/);
  assert.equal(fs.readFileSync(path.join(dir, 'graph.json'), 'utf8'), 'old graph');
  assert.deepEqual(leftovers(dir), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a file that did not exist before is removed when a later swap fails', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'graph.json'), 'old graph');
  const brandNew = path.join(dir, 'artifact.html');
  let renames = 0;
  const rename = (from, to) => { if (++renames === 3) throw new Error('file in use'); fs.renameSync(from, to); };
  // order: graph.json (aside, in), then artifact.html (new: in) and a third file that fails
  assert.throws(() => writeFilesAtomic(new Map([
    [path.join(dir, 'graph.json'), 'new graph'],
    [brandNew, 'new artifact'],
    [path.join(dir, 'index.html'), 'new page'],
  ]), { rename }), /file in use/);
  assert.equal(fs.readFileSync(path.join(dir, 'graph.json'), 'utf8'), 'old graph');
  assert.equal(fs.existsSync(brandNew), false, 'the new file is not left behind');
  assert.deepEqual(leftovers(dir), []);
  fs.rmSync(dir, { recursive: true, force: true });
});
