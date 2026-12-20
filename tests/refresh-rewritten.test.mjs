// A refresh asks for a file's description to be checked when the code behind its unchanged exports was rewritten
// (upstream #193), and leaves small edits, reformatting and moved lines alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { lib, makeProject, run, readJson, readGraph, writeJson, cleanup, timedMs, controlMs, benignText, assertWithinBudget } from './helpers.mjs';

const { sketch, likeness, rewritten } = await lib('sketch.mjs');
const ARCH = { project: { name: 'Parts', summary: 'Reads part lists.' }, nodes: [{ id: 'lib', label: 'Library', kind: 'library', summary: 'Reads parts.', paths: ['src/**', 'scripts/**'] }] };
const CSV = "//! Part list import.\n\n/// Reads the part names in `path`.\npub fn read(path: &str) -> Vec<String> {\n    let text = std::fs::read_to_string(path).unwrap_or_default();\n    text.lines().map(|line| line.split(',').next().unwrap_or(\"\").to_string()).collect()\n}\n";
const JSON_ = "//! Part list import.\n\n/// Reads the part names in `path`.\npub fn read(path: &str) -> Vec<String> {\n    let text = std::fs::read_to_string(path).unwrap_or_default();\n    let mut names: Vec<String> = serde_json::from_str(&text).unwrap_or_default();\n    names.sort();\n    names.dedup();\n    names\n}\n";
const body = (from, to, word) => Array.from({ length: to - from }, (_, i) => `  step${from + i}('${word}');`).join('\n');
const long = (changed) => `/** Runs every step. */\nexport function runAll() {\n${body(0, changed, 'new')}\n${body(changed, 40, 'old')}\n}\n`;

/** A described project: edit(files) writes files and refreshes; review() gives each file's review note. */
function mapped(files) {
  const root = makeProject(files, { arch: ARCH });
  const described = path.join(root, 'floorplan/descriptions/lib.json');
  writeJson(described, { files: Object.fromEntries(Object.keys(files).map((p) => [p, { name: 'A file', description: 'Does what it did first.' }])) });
  run('scan.mjs', root); run('build.mjs', root, '--no-claude-md');
  return {
    root,
    edit(changes) { for (const [p, t] of Object.entries(changes)) fs.writeFileSync(path.join(root, p), t); return JSON.parse(run('refresh.mjs', root, '--json')); },
    review: () => Object.fromEntries(Object.entries(readJson(described).files).filter(([, v]) => v.review).map(([p, v]) => [p, v.review])),
  };
}

test('code rewritten behind the same exports is queued for review; a small edit is not', () => {
  const p = mapped({
    'src/import.rs': CSV, 'src/all.js': long(0), 'src/limit.js': 'export const LIMIT = 10;\n',
    'scripts/build.ps1': "#Requires -Version 7.4\n<#\n.SYNOPSIS\nBuilds the release binary.\n#>\nparam([string] $Profile = 'release')\n\nfunction Invoke-Build {\n    cargo build --profile $Profile\n}\n\nInvoke-Build\n",
  });
  try {
    const r = p.edit({
      'src/import.rs': JSON_, 'src/all.js': long(2), 'src/limit.js': 'export const LIMIT = 20;\n',
      'scripts/build.ps1': "#Requires -Version 7.4\n<#\n.SYNOPSIS\nRuns the tests and publishes the documentation.\n#>\nparam([string] $Site = 'docs')\n\nfunction Invoke-Test {\n    cargo test --workspace\n}\n\nInvoke-Test\n",
    });
    assert.deepEqual(Object.keys(p.review()).sort(), ['scripts/build.ps1', 'src/import.rs']);
    assert.match(p.review()['src/import.rs'], /rewritten behind the same exports/);
    assert.deepEqual([r.changes.files.edited, r.changes.files.digestChanged, r.changes.files.rewritten, r.changes.descriptions.flagged], [4, 0, 2, 2]);
    assert.ok(r.next.some((n) => n.code === 'describe'), 'the describe step comes back');
    const sheets = JSON.parse(run('describe.mjs', p.root, '--json'));
    assert.equal(sheets.worksheets.reduce((n, w) => n + w.files, 0), 2);
  } finally { cleanup(p.root); }
});

test('a rewrite spread over several refreshes is noticed in the end', () => {
  const p = mapped({ 'src/all.js': long(0) });
  try {
    for (const n of [2, 3]) { p.edit({ 'src/all.js': long(n) }); assert.deepEqual(p.review(), {}); }
    let flaggedAt = 0;
    for (let n = 4; n <= 20 && !flaggedAt; n++) {
      p.edit({ 'src/all.js': long(n) });
      if (p.review()['src/all.js']) flaggedAt = n;
      p.edit({}); // a refresh with nothing changed in between doesn't start the count again
    }
    assert.ok(flaggedAt > 3, `flagged at ${flaggedAt} of 40 steps`);
  } finally { cleanup(p.root); }
});

test('a map made before sketches refreshes as it did', () => {
  const p = mapped({ 'src/import.rs': CSV });
  try {
    const file = path.join(p.root, 'floorplan/graph.json');
    const graph = readGraph(p.root);
    for (const f of graph.files) delete f.sk;
    fs.writeFileSync(file, JSON.stringify(graph));
    p.edit({ 'src/import.rs': JSON_ });
    assert.deepEqual(p.review(), {});
    assert.equal(typeof readGraph(p.root).files[0].sk, 'string');
  } finally { cleanup(p.root); }
});

test('a sketch is small, ignores layout, order and imports, and holds no text of the file', () => {
  const s = sketch(long(0));
  assert.ok(s.length <= 128);
  // a formatter's work: quotes, semicolons, indents, wrapped calls and trailing commas
  assert.equal(sketch(long(0).replace(/^ {2}/gm, '\t\t').replace(/;/g, '').replace(/'/g, '"').replace(/\((".*?")\)/g, '(\n$1,\n)')), s);
  // a function moved elsewhere in the file
  const two = [long(0), long(0).replace(/runAll/, 'runMore').replace(/step/g, 'part')];
  assert.equal(rewritten(sketch(two.join('')), sketch(two.reverse().join(''))), false);
  assert.equal(sketch("import { a } from './a';\n\n" + long(0)), s);
  assert.equal(likeness(s, s), 1);
  // what a function returns is what it does: only a bare return is left out
  const answers = (w) => `def answer(kind):\n${[1, 2, 3, 4, 5].map((i) => `    if kind == ${i}:\n        return '${w} ${i}'`).join('\n')}\n    return\n`;
  assert.equal(rewritten(sketch(answers('accepted')), sketch(answers('refused'))), true);
  assert.equal(rewritten(s, sketch(long(40))), true);
  assert.equal(rewritten(undefined, s), false);
  const inputs = ['import '.repeat(300000), 'a\n'.repeat(500000), Array.from({ length: 50000 }, (_, i) => `x${i}`).join('\n')];
  for (const text of inputs) {
    const ms = timedMs(() => sketch(text));
    const control = controlMs(() => sketch(benignText(text.length)));
    assertWithinBudget(`sketch of ${text.length} characters`, ms, control, 100);
  }
});

test("a Python import doesn't take the code after it out of the sketch", () => {
  const py = (body, word) => `import os\n\ndef run(rows):\n${body}\n    return '${word}'\n`;
  const totals = py('    total = 0\n    for row in rows:\n        total += row.price * row.count\n    average = total / len(rows)\n    print(total, average)', 'accepted');
  const sorts = py('    seen = set()\n    kept = []\n    for row in sorted(rows, key=os.path.getsize):\n        if row not in seen:\n            seen.add(row)\n            kept.append(row)', 'refused');
  assert.ok(sketch(totals).length > 40);
  assert.equal(rewritten(sketch(totals), sketch(sorts)), true);
  // JavaScript imports still don't count
  assert.equal(sketch("import a, {\n  b,\n} from './x';\nimport './y.css';\nrun(a, b);\n"), sketch('run(a, b);\n'));
});

test("comments don't count, and text in strings does", () => {
  const js = "const url = 'https://example.com/a';\nfunction mean(list) {\n  return list.reduce((a, b) => a + b, 0) / list.length;\n}\n";
  const said = js.replace('  return', '  /*\n   * Adds the numbers up and divides\n   * by how many there are\n   */\n  // (an empty list gives NaN)\n  return');
  assert.equal(sketch(said, 'javascript'), sketch(js, 'javascript'));
  assert.notEqual(sketch(js.replace('example.com/a', 'example.com/b'), 'javascript'), sketch(js, 'javascript'));
  const py = 'def mean(rows):\n    half = len(rows) // 2\n    return rows[half], "# not a comment"\n';
  assert.equal(sketch(py.replace('    half', '    """Middle row."""\n    # sorted already\n    half'), 'python'), sketch(py, 'python'));
  assert.notEqual(sketch(py.replace('not a', 'still no'), 'python'), sketch(py, 'python'));
  const sql = 'select a, b from t where a > 1;\n';
  assert.equal(sketch('-- the rows we need\n' + sql, 'sql'), sketch(sql, 'sql'));
  for (const [unit, lang] of[['/*', 'javascript'], ['"""', 'python'], ['<!--', 'html'], ['`', 'javascript'], [' #', 'python'], ["'\\\\", 'javascript']]) {
    const text = unit.repeat(250000);
    const ms = timedMs(() => sketch(text, lang));
    const control = controlMs(() => sketch(benignText(text.length), lang));
    assertWithinBudget(JSON.stringify(unit), ms, control, 100);
  }
});

test('the tables a query reads, and code after an escaped slash, count in the sketch; a lifetime opens no string', () => {
  const sql = (t) => `select id, name\nfrom ${t} c\njoin orders o on o.cid = c.id\nwhere o.total > 100\n`;
  assert.notEqual(sketch(sql('customers'), 'sql'), sketch(sql('invoices'), 'sql'));
  const js = (w) => `const a = one(two, three);\nx = s.replace(/\\//g, ${w});\nreturn a + x;\n`;
  assert.notEqual(sketch(js('first'), 'javascript'), sketch(js('second'), 'javascript'));
  const rust = "fn f<'a>(x: &'a str) -> &'a str { x }";
  assert.equal(sketch(`${rust} // why it lives\n`, 'rust'), sketch(`${rust}\n`, 'rust'));
});

test('a long import list stays out of the sketch, and many unfinished imports are read in time', () => {
  const src = (word) => `import {\n${Array.from({ length: 60 }, (_, i) => `  ${word}Component${i},`).join('\n')}\n} from './ui';\nexport const total = (a, b) => a + b * 2;\n`;
  assert.equal(sketch(src('old'), 'typescript'), sketch(src('new'), 'typescript'));
  const text = 'import a\n'.repeat(200000);
  const ms = timedMs(() => sketch(text, 'javascript'));
  const control = controlMs(() => sketch(benignText(text.length), 'javascript'));
  assertWithinBudget('many unfinished imports', ms, control, 100);
});
