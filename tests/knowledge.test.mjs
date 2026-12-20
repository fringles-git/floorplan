// Step 8: a folder of Markdown notes, drawn as a map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { makeProject, cleanup, run, readGraph, lib, SKILL, timedMs, controlMs, assertWithinBudget } from './helpers.mjs';

const FAKE_KEY = 'sk_live_' + 'EXAMPLE'.repeat(4); // built at run time, plainly a placeholder
const wiki = {
  'wiki/Home.md': '---\ntitle: Home\ntags: [index, start]\ncategory: Hub\n---\n# Home\nWelcome. See [[Ada Lovelace]], [[ideas/Engines|the engine]] and [[Missing Page]].\n',
  'wiki/people/Ada.md': '---\ncategories:\n  - People\naliases: [Ada]\n---\n# Ada Lovelace\nWrote the first program. Worked with [Babbage](Charles%20Babbage.md) and [[Home]].\n\n```\n[[not a link]]\n```\n',
  'wiki/people/Charles Babbage.md': '# Charles Babbage\nDesigned the [[Engines]]. [dead](nope.md) [web](https://example.com/x.md)\n',
  'wiki/ideas/Engines.md': '# Engines\nMechanical computers. Back to [[Ada]].\n',
  'wiki/Lonely.md': '# Lonely\nNo links here.\n',
};
// the notes folder is the project folder, so the map is in wiki/floorplan
const build = (root, ...extra) => run('build.mjs', path.join(root, 'wiki'), '--knowledge', path.join(root, 'wiki'), '--no-claude-md', ...extra);
const mapOf = (root, ...f) => path.join(root, 'wiki', 'floorplan', ...f);
const withWiki = (files, fn) => { const root = makeProject(files); try { return fn(root); } finally { cleanup(root); } };

test('notes are parsed: frontmatter, headings, wikilinks and relative links, with line numbers', async () => {
  const { parseNote } = await lib('knowledge.mjs');
  const n = parseNote('\uFEFF---\r\ntitle: "Quoted"\r\ntags: [a, "b c"]\r\ncategories:\r\n  - X\r\n  - Y\r\n---\r\n# Top\r\ntext [[A]] ![[B#Sec|alias]] [[#Here]] `[[no]]`\r\n## Two\r\n[l](sub/x.md#h) [o](https://e.com/a.md) [i](#top) [img](p.png)\r\n```md\r\n[[code]] [c](c.md)\r\n```\r\n');
  assert.deepEqual(n.frontmatter, { title: 'Quoted', tags: ['a', 'b c'], categories: ['X', 'Y'] });
  assert.deepEqual(n.headings, [{ level: 1, text: 'Top', line: 8 }, { level: 2, text: 'Two', line: 10 }]);
  assert.deepEqual(n.wikilinks.map((w) => [w.target, w.heading, w.alias, w.line]), [['A', '', '', 9], ['B', 'Sec', 'alias', 9], ['', 'Here', '', 9]]);
  assert.deepEqual(n.links.map((l) => [l.href, l.line]), [['sub/x.md#h', 11], ['https://e.com/a.md', 11], ['#top', 11], ['p.png', 11]]);
});

test('the wiki becomes pages, communities and links, and Health names what is broken', () => {
  withWiki(wiki, (root) => {
    build(root);
    const g = readGraph(path.join(root, 'wiki'));
    assert.deepEqual(g.files.map((f) => f.p).sort(), ['Home.md', 'Lonely.md', 'ideas/Engines.md', 'people/Ada.md', 'people/Charles Babbage.md']);
    const label = (p) => g.nodes.find((n) => n.id === g.files.find((f) => f.p === p).n).label;
    // a note's own category beats its folder, and People and people are one group
    assert.equal(label('Home.md'), 'Hub');
    assert.equal(label('people/Ada.md'), 'People');
    assert.equal(label('people/Charles Babbage.md'), 'People');
    assert.equal(label('ideas/Engines.md'), 'ideas');
    const pair = (l) => `${l.a}>${l.b}`;
    const links = g.links.map(pair);
    for (const want of ['f:Home.md>f:people/Ada.md', 'f:Home.md>f:ideas/Engines.md', 'f:people/Ada.md>f:people/Charles Babbage.md', 'f:people/Charles Babbage.md>f:ideas/Engines.md', 'f:ideas/Engines.md>f:people/Ada.md']) assert.ok(links.includes(want), want);
    assert.ok(!links.some((l) => l.includes('Lonely')));
    const broken = g.health.issues.find((i) => i.id === 'knowledge-broken-links');
    assert.equal(broken.severity, 'medium');
    assert.match(broken.title, /^2 links/);
    assert.match(broken.fix, /\[\[Missing Page\]\]/);
    assert.match(broken.fix, /nope\.md/);
    assert.ok(!/example\.com|not a link/.test(broken.fix));
    const orphans = g.health.issues.find((i) => i.id === 'knowledge-orphans');
    assert.deepEqual(orphans.items, ['f:Lonely.md']);
    assert.deepEqual(g.health.summary, { high: 0, medium: 1, low: 1 });
    // the groups are also Domains, each with a flow through its notes
    assert.ok(g.domains.length >= 3 && g.domains.every((d) => d.flows[0].steps.length));
  });
});

test('the same notes give the same map, and the notes are never touched', () => {
  withWiki(wiki, (root) => {
    const hashes = () => Object.keys(wiki).map((f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex')).join();
    const before = hashes();
    const shape = (g) => JSON.stringify({ n: g.nodes, f: g.files, l: g.links, h: g.health, d: g.domains });
    build(root);
    const first = shape(readGraph(path.join(root, 'wiki')));
    build(root);
    assert.equal(shape(readGraph(path.join(root, 'wiki'))), first);
    assert.equal(hashes(), before);
  });
});

test('everything is written into floorplan/, which stays out of git', () => {
  withWiki(wiki, (root) => {
    build(root);
    assert.ok(fs.existsSync(mapOf(root, 'index.html')));
    assert.ok(fs.existsSync(mapOf(root, 'graph.json')));
    assert.ok(!fs.existsSync(path.join(root, 'floorplan')));
    assert.ok(!fs.existsSync(mapOf(root, 'architecture.json')));
    assert.match(fs.readFileSync(mapOf(root, '.gitignore'), 'utf8'), /\*/);
  });
});

test('a different project folder is refused: the notes folder is the project', () => {
  withWiki(wiki, (root) => {
    assert.throws(() => run('build.mjs', root, '--knowledge', path.join(root, 'wiki'), '--no-claude-md'), (e) => /the notes folder is the project/.test(String(e.stderr)));
    assert.ok(!fs.existsSync(path.join(root, 'floorplan')));
    execFileSync(process.execPath, [path.join(SKILL, 'scripts', 'build.mjs'), '--knowledge', path.join(root, 'wiki'), '--no-claude-md'], { encoding: 'utf8', stdio: 'pipe', cwd: root });
    assert.ok(fs.existsSync(mapOf(root, 'index.html')));
  });
});

test('refresh and status treat the map as notes and read them again', () => {
  withWiki(wiki, (root) => {
    build(root);
    const dir = path.join(root, 'wiki');
    assert.match(run('status.mjs', dir), /map of 5 Markdown notes/);
    fs.writeFileSync(path.join(dir, 'New.md'), '# New\nlinks to [[Home]]\n');
    const result = JSON.parse(run('refresh.mjs', dir, '--json'));
    assert.equal(result.ok, true);
    assert.equal(result.knowledge, true);
    assert.ok(readGraph(dir).files.some((f) => f.p === 'New.md'));
  });
});

test('links with spaces in <angle brackets> and double-backtick code', async () => {
  const { parseNote } = await lib('knowledge.mjs');
  const n = parseNote('[Other](<Other Note.md>) ``[[Shown]]`` and `[[also]]` [[Real]]\n');
  assert.deepEqual(n.links.map((l) => l.href), ['Other Note.md']);
  assert.deepEqual(n.wikilinks.map((w) => w.target), ['Real']);
});

test('the viewer is the same one page: offline, with the wiki in it', () => {
  withWiki(wiki, (root) => {
    build(root);
    const html = fs.readFileSync(mapOf(root, 'index.html'), 'utf8');
    assert.match(html, /Charles Babbage/);
    assert.match(html, /knowledge-broken-links/);
    assert.match(html, /http-equiv="Content-Security-Policy"/);
    assert.doesNotMatch(html, /\bsrc="https?:|href="https?:\/\/(?!github\.com)/);
    // the keys of the viewer are still wired: search, lens, reach, radar, styles, export
    for (const k of ["'/'", "'l'", "'r'", "'m'", "'s'", "'t'", "'e'"]) assert.ok(html.includes(`key === ${k}`) || html.includes(`case ${k}`), k);
  });
});

test('a secret in a note is masked, and markup in a title cannot run', () => {
  withWiki({ 'wiki/A.md': `# <script>alert(1)</script>\nThe key is ${FAKE_KEY} for now. See [[B]].\n`, 'wiki/B.md': '# B\nback to [[A]]\n' }, (root) => {
    build(root);
    const text = fs.readFileSync(mapOf(root, 'graph.json'), 'utf8') + fs.readFileSync(mapOf(root, 'index.html'), 'utf8');
    assert.ok(!text.includes(FAKE_KEY));
    assert.ok(!fs.readFileSync(mapOf(root, 'index.html'), 'utf8').includes('<script>alert(1)'));
  });
});

test('a folder with no notes, or no folder, stops with a plain message', () => {
  withWiki({ 'wiki/readme.txt': 'not a note' }, (root) => {
    assert.throws(() => build(root), (e) => /no Markdown notes/.test(String(e.stderr)));
    const out = (() => { try { build(root, '--json'); } catch (e) { return JSON.parse(e.stdout); } })();
    assert.equal(out.ok, false);
    assert.throws(() => run('build.mjs', root, '--knowledge', '--no-claude-md'), (e) => /needs the folder of notes/.test(String(e.stderr)));
  });
});

test('links resolve the way notes are written: by name, alias, title and relative path', async () => {
  const { readKnowledge } = await lib('knowledge.mjs');
  withWiki({
    'w/a/One.md': '[[two]] [[Second Title]] [[Alias Three]] [x](../b/Four.md) [[a/One]] [[../escape]]\n',
    'w/b/Two.md': '---\ntitle: Second Title\n---\nbody\n',
    'w/b/Three.md': '---\naliases: Alias Three\n---\nbody\n',
    'w/b/Four.md': 'body\n',
  }, (root) => {
    const kb = readKnowledge(path.join(root, 'w'));
    assert.deepEqual(kb.edges.map((e) => `${e.from}>${e.to}:${e.count}`), ['a/One.md>b/Four.md:1', 'a/One.md>b/Three.md:1', 'a/One.md>b/Two.md:2']);
    assert.deepEqual(kb.broken.map((b) => b.link), ['[[../escape]]']);
  });
});

test('a secret in a heading or a link is masked in the map', () => {
  withWiki({ 'wiki/A.md': `# Top\n## ${FAKE_KEY}\nSee [[${FAKE_KEY}]] and [${FAKE_KEY}](${FAKE_KEY}.md).\n`, 'wiki/B.md': '# B\n[[A]]\n' }, (root) => {
    build(root);
    const text = ['graph.json', 'index.html'].map((f) => fs.readFileSync(mapOf(root, f), 'utf8')).join('');
    assert.ok(!text.includes(FAKE_KEY));
  });
});

test('groups named with other alphabets, or "Unassigned", still make a map', () => {
  withWiki({ 'wiki/A.md': '---\ncategory: 日本語\n---\n# A\n[[B]]\n', 'wiki/B.md': '---\ncategory: Unassigned\n---\n# B\n[[A]]\n' }, (root) => {
    build(root);
    const g = readGraph(path.join(root, 'wiki'));
    assert.deepEqual(g.nodes.map((n) => n.label).sort(), ['Unassigned', '日本語']);
    assert.ok(g.nodes.every((n) => /^[A-Za-z0-9_.-]+$/.test(n.id) && n.id !== 'unassigned'));
  });
});

test('attachments are not reported as missing notes, but a missing note still is', async () => {
  const { readKnowledge } = await lib('knowledge.mjs');
  withWiki({ 'w/A.md': '![[diagram.png]] [[paper.pdf]] [[Node.js]] [[ghost]]\n', 'w/Node.js.md': 'x\n' }, (root) => {
    const kb = readKnowledge(path.join(root, 'w'));
    assert.deepEqual(kb.broken.map((b) => b.link), ['[[ghost]]']);
    assert.deepEqual(kb.edges.map((e) => e.to), ['Node.js.md']);
  });
});

test('./ and ../ wikilinks are read from the note’s own folder', async () => {
  const { readKnowledge } = await lib('knowledge.mjs');
  withWiki({ 'w/notes/Home.md': '[[./Sibling]] [[../Other]] [[../../out]] [[./nope]]\n', 'w/notes/Sibling.md': 'x\n', 'w/Other.md': 'x\n', 'w/deep/Sibling.md': 'x\n' }, (root) => {
    const kb = readKnowledge(path.join(root, 'w'));
    assert.deepEqual(kb.edges.map((e) => e.to).sort(), ['Other.md', 'notes/Sibling.md']);
    assert.deepEqual(kb.broken.map((b) => b.link).sort(), ['[[../../out]]', '[[./nope]]']);
  });
});

test('a link to a note past the limit is not called broken, and the map says it left notes out', async () => {
  const { readKnowledge } = await lib('knowledge.mjs');
  const root = makeProject({ 'w/0000.md': '[[5000]] [[ghost]]\n' });
  try {
    for (let i = 1; i <= 5000; i++) fs.writeFileSync(path.join(root, 'w', String(i).padStart(4, '0') + '.md'), '# n\n');
    const kb = readKnowledge(path.join(root, 'w'));
    assert.equal(kb.pages.length, 5000);
    assert.equal(kb.capped, true);
    assert.equal(kb.omitted, 1);
    assert.deepEqual(kb.broken.map((b) => b.link), ['[[ghost]]']);
    assert.deepEqual(kb.edges, []);
  } finally { cleanup(root); }
});

test('parentheses in a link, and a secret with underscores in a summary', async () => {
  const { parseNote } = await lib('knowledge.mjs');
  const n = parseNote(`[Draft](Proposal_(draft).md) [b](a(b)c.md "t")\n\nThe key is ${FAKE_KEY} for now.\n`);
  assert.deepEqual(n.links.map((l) => l.href), ['Proposal_(draft).md', 'a(b)c.md']);
  assert.ok(!n.summary.includes('sklive') && !n.summary.includes('a1B2c3D4'), n.summary);
});

test('reference-style links join notes, and a group named by a secret heading leaks nothing into ids', async () => {
  const { parseNote } = await lib('knowledge.mjs');
  const n = parseNote('Read [B][b], [c][] and [d].\n\n[b]: B.md\n[C]: <C note.md>\n[d]: D.md "title"\n[x] not a link\n');
  assert.deepEqual(n.links.map((l) => l.href), ['B.md', 'C note.md', 'D.md']);
  withWiki({ 'wiki/A.md': `# ${FAKE_KEY}\n[[B]]\n`, 'wiki/B.md': '# B\n[[A]]\n' }, (root) => {
    build(root);
    const text = ['graph.json', 'index.html'].map((f) => fs.readFileSync(mapOf(root, f), 'utf8')).join('').toLowerCase();
    assert.ok(!text.includes('a1b2c3d4e5f6g7h8'));
  });
});

test('a vault full of the same missing links resolves in time', async () => {
  const { readKnowledge } = await lib('knowledge.mjs');
  const files = {};
  const missing = Array.from({ length: 30 }, (_, i) => `[[ghost${i}]]`).join(' ');
  for (let i = 0; i < 1500; i++) files[`w/n${i}.md`] = `# n${i}\n${missing}\n`;
  withWiki(files, (root) => {
    const kb = readKnowledge(path.join(root, 'w'));
    assert.equal(kb.broken.length, 1500 * 30);
  });
  // the work grows in step with the vault: 10x the notes costs about 10x the time, not 100x (a quadratic blow-up).
  // Each size is timed three times and the best kept, which keeps load from deciding the ratio.
  const timeVault = (count) => {
    const files = {};
    for (let i = 0; i < count; i++) files[`w/n${i}.md`] = `# n${i}\n${missing}\n`;
    let best = Infinity;
    withWiki(files, (root) => {
      for (let r = 0; r < 3; r++) {
        const started = performance.now();
        readKnowledge(path.join(root, 'w'));
        best = Math.min(best, performance.now() - started);
      }
    });
    return best;
  };
  const small = timeVault(150), large = timeVault(1500);
  assert.ok(large < Math.max(25 * small, 400), `1500 notes took ${Math.round(large)} ms, 150 took ${Math.round(small)} ms`);
});

test('links inside an HTML comment are not links, and Health stays quick with many broken ones', async () => {
  const { parseNote, buildKnowledgeHealth } = await lib('knowledge.mjs');
  const n = parseNote('before [[A]] <!-- one [[Gone]] --> [[B]]\n<!--\n[[Deleted]] [Old](Old.md)\n-->\n[[C]] <!-- x --> [[D]]\n# After\n');
  assert.deepEqual(n.wikilinks.map((w) => [w.target, w.line]), [['A', 1], ['B', 1], ['C', 5], ['D', 5]]);
  assert.deepEqual(n.links, []);
  assert.deepEqual(n.headings, [{ level: 1, text: 'After', line: 6 }]);
  // Scaling, not a fixed limit: 300,000 broken links must not cost much more than 10 times 30,000.
  const healthInput = (pages) => {
    const broken = [];
    for (let i = 0; i < pages; i++) for (let j = 0; j < 100; j++) broken.push({ page: `p${i}.md`, line: j + 1, link: `[[g${j}]]` });
    return { graph: { files: Array.from({ length: pages }, (_, i) => ({ p: `p${i}.md` })) }, kb: { broken, orphans: [] } };
  };
  const big = healthInput(3000), small = healthInput(300);
  let health;
  const ms = timedMs(() => { health = buildKnowledgeHealth(big); });
  assert.equal(health.issues[0].items.length, 24);
  const control = controlMs(() => buildKnowledgeHealth(small));
  assertWithinBudget('300,000 broken links against 30,000', ms, control, 50);
});

test('indented code is not part of the note, and quoted commas stay in a frontmatter value', async () => {
  const { parseNote, parseFrontmatter } = await lib('knowledge.mjs');
  const n = parseNote('# T\n\nreal [[A]]\n\n    [[Shown]] [Old](Old.md)\n\n    still code [[Shown2]]\n\n\t[[Tab]]\n\nback [[B]]\n\n- item\n\n    [[In list]]\n');
  assert.deepEqual(n.wikilinks.map((w) => w.target), ['A', 'B', 'In list']);
  assert.deepEqual(n.links, []);
  assert.deepEqual(parseFrontmatter('---\naliases: ["Doe, Jane", plain]\ntags: "a, b"\ncategory: x, y\nother: "Doe, Jane"\n---\n').data, { aliases: ['Doe, Jane', 'plain'], tags: 'a, b', category: ['x', 'y'], other: 'Doe, Jane' });
});

test('comments, escapes and code spans: what stays and what goes', async () => {
  const { parseNote } = await lib('knowledge.mjs');
  const n = parseNote('<!--\n```md\nhidden\n-->\nRead [[B]]. \\[Old](Old.md) [Real](Real.md)\n# `useAuth`\n## Configuring `useAuth`\nand `[[no]]`\n');
  assert.deepEqual(n.wikilinks.map((w) => w.target), ['B']);
  assert.deepEqual(n.links.map((l) => l.href), ['Real.md']);
  assert.deepEqual(n.headings.map((h) => h.text), ['`useAuth`', 'Configuring `useAuth`']);
});

test('a comment opener in code is text, and a note of unclosed brackets is parsed quickly', async () => {
  const { parseNote } = await lib('knowledge.mjs');
  const n = parseNote('```html\n<!-- example\n```\nRead [[B]] and `<!--` then [[C]].\n');
  assert.deepEqual(n.wikilinks.map((w) => w.target), ['B', 'C']);
  // Each input is compared with a benign note of the same size, timed in the same run: a pattern blow-up is far slower than
  // that, while a slow machine slows both alike (a fixed limit flaked on a slow CI runner).
  const timeParse = (text) => { const started = performance.now(); parseNote(text); return performance.now() - started; };
  const sized = (unit) => (unit + '\n').repeat(Math.ceil(400000 / unit.length));
  const control = Math.min(timeParse(sized('word ')), timeParse(sized('word ')));
  for (const hostile of ['['.repeat(32000), '[['.repeat(16000), '[a]('.repeat(8000), '`'.repeat(32000), 'a`'.repeat(16000), '(['.repeat(16000), '[x][' .repeat(8000)]) {
    const ms = timeParse(sized(hostile));
    assert.ok(ms < Math.max(40 * control, 300), `${hostile.slice(0, 6)}… took ${Math.round(ms)} ms (a benign note of the same size: ${Math.round(control)} ms)`);
  }
});
