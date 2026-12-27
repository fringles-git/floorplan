// Imports that lead to a file of the project and used to be lost: SvelteKit's $lib when only the generated tsconfig
// spells it out (upstream #230), and another crate of the same Rust workspace (#194). And a refresh has to read the
// same files as the scan it follows (#163).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { makeProject, scanAndBuild, run, readGraph, readJson, cleanup } from './helpers.mjs';

const arch = { project: { name: 'P', summary: 'Test fixture.' }, nodes: [{ id: 'a', label: 'A', kind: 'service', summary: 'All.', paths: ['**'] }] };
const linksOf = (files) => {
  const root = makeProject(files, { arch });
  try { scanAndBuild(root); return readGraph(root).links.filter((l) => l.a.startsWith('f:') && l.b.startsWith('f:')).map((l) => `${l.a.slice(2)} > ${l.b.slice(2)}`).sort(); } finally { cleanup(root); }
};

test('$lib leads to src/lib of the SvelteKit app the file is in', () => {
  assert.deepEqual(linksOf({
    'web/package.json': '{"devDependencies":{"@sveltejs/kit":"2"}}', 'web/tsconfig.json': '{"extends":"./.svelte-kit/tsconfig.json"}',
    'web/src/routes/+page.svelte': `<script>\nimport Card from '$lib/ui/Card.svelte'\nimport { a } from '$lib'\nimport { m } from '$lib/missing'\n</script>\n`,
    'web/src/lib/ui/Card.svelte': '<p/>\n', 'web/src/lib/index.ts': `export const a = 1\n`,
    'other/package.json': '{"name":"other"}', 'other/src/x.ts': `import { a } from '$lib/y'\n`, 'other/src/lib/y.ts': 'export const a = 1\n',
  }), ['web/src/routes/+page.svelte > web/src/lib/index.ts', 'web/src/routes/+page.svelte > web/src/lib/ui/Card.svelte']);
});

test("a path into another crate of the workspace leads to its module, or to its library file", () => {
  assert.deepEqual(linksOf({
    'Cargo.toml': '[workspace]\nmembers = ["crates/*"]\n',
    'crates/app/Cargo.toml': '[package]\nname = "app"\n[dependencies]\njob-file = { path = "../job-file" }\nstore = { package = "job-store", path = "../store" }\nserde = "1"\n',
    'crates/app/src/main.rs': 'use job_file::format::Job;\nuse job_file::Reader;\nuse store::db::Pool;\nuse serde::Serialize;\nuse std::fs;\nuse app::run;\n',
    'crates/app/src/lib.rs': 'pub fn run() {}\n',
    'crates/app/tests/it.rs': 'use app::run;\n',
    'crates/job-file/Cargo.toml': '[package]\nname = "job-file"\n', 'crates/job-file/src/lib.rs': 'pub mod format;\npub struct Reader;\n', 'crates/job-file/src/format.rs': 'pub struct Job;\n',
    'crates/store/Cargo.toml': '[package]\nname = "job-store"\n[lib]\npath = "lib/mod.rs"\n', 'crates/store/lib/mod.rs': 'pub mod db;\n', 'crates/store/lib/db.rs': 'pub struct Pool;\n',
  }), ['crates/app/src/main.rs > crates/app/src/lib.rs', 'crates/app/src/main.rs > crates/job-file/src/format.rs', 'crates/app/src/main.rs > crates/job-file/src/lib.rs', 'crates/app/src/main.rs > crates/store/lib/db.rs',
    'crates/app/tests/it.rs > crates/app/src/lib.rs', 'crates/job-file/src/lib.rs > crates/job-file/src/format.rs', 'crates/store/lib/mod.rs > crates/store/lib/db.rs']);
});

test('every module in a Rust use group is linked', () => {
  assert.deepEqual(linksOf({
    'Cargo.toml': '[package]\nname = "app"\n', 'src/main.rs': 'use crate::{\n  orders::{Order, list as all},\n  db::{self, pool::Pool},\n  users::*,\n};\nfn main() {}\n',
    'src/orders.rs': 'pub struct Order;\n', 'src/db/mod.rs': '\n', 'src/db/pool.rs': 'pub struct Pool;\n', 'src/users.rs': '\n',
  }), ['src/main.rs > src/db/mod.rs', 'src/main.rs > src/db/pool.rs', 'src/main.rs > src/orders.rs', 'src/main.rs > src/users.rs']);
});

test('a refresh keeps the size limit the map was scanned with, or takes a new one', () => {
  const root = makeProject({ 'a.py': 'x = 1\n'.repeat(3000) }, { arch });
  const tooLarge = () => !!readJson(path.join(root, 'floorplan', '.cache', 'scan.json')).files.find((f) => f.path === 'a.py').tooLarge;
  try {
    run('scan.mjs', root, '--max-file-kb', '8'); run('build.mjs', root, '--no-claude-md');
    assert.equal(tooLarge(), true);
    run('refresh.mjs', root); assert.equal(tooLarge(), true, 'kept');
    run('refresh.mjs', root, '--max-file-kb', '64'); assert.equal(tooLarge(), false, 'asked for now');
    run('scan.mjs', root); run('refresh.mjs', root); assert.equal(tooLarge(), false);
  } finally { cleanup(root); }
});
