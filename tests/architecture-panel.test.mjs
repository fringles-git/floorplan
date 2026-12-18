// The Architecture section of the details panel (assets/ui/35-architecture.js), run against a stand-in for the
// viewer with a real graph.json: shown with technical detail only; a file's outline and imports; a part's
// entry points, main classes (with what they get from their bases) and diagram; a class card's bases.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { makeProject, scanAndBuild, readGraph, cleanup, SKILL } from './helpers.mjs';

const root = makeProject({
  'app/store/__init__.py': [
    '"""Assembles the store."""',
    'from .intake import IntakeMixin',
    'from .outgoing import OutgoingMixin',
    '',
    'class Store(IntakeMixin, OutgoingMixin):',
    '    """Every query."""',
    '    def __init__(self, url):',
    '        self.url = url',
    '',
  ].join('\n'),
  'app/store/intake.py': [
    'from ._base import Base',
    '',
    'class IntakeMixin(Base):',
    '    def add_lead(self, phone: str) -> int:',
    '        """Adds a lead."""',
    '        return 1',
    '',
    '    def _dedupe(self, phone):',
    '        return phone',
    '',
    '    @property',
    '    def size(self) -> int:',
    '        return 0',
    '',
  ].join('\n'),
  'app/store/outgoing.py': 'from ._base import Base\n\n\nclass OutgoingMixin(Base):\n    def send(self, text):\n        x = 1\n        y = 2\n        z = 3\n        return text\n',
  'app/store/_base.py': 'class Base:\n    def __init__(self):\n        pass\n',
  'app/main.py': 'from app.store import Store\n\n\ndef run_app():\n    return Store("x")\n',
  'app/jobs.py': 'from app.store import Store\n\n\ndef nightly():\n    return Store("y")\n',
}, { arch: { project: { name: 'Shop' }, nodes: [
  { id: 'app', label: 'App', kind: 'service', paths: ['app/main.py', 'app/jobs.py'] },
  { id: 'store', label: 'Store <b>', kind: 'data', summary: 'Everything saved.', paths: ['app/store'] },
] } });
after(() => cleanup(root));
scanAndBuild(root);
const G = readGraph(root);

/** Runs the extension against a stand-in viewer and returns the 'item' section function, or null. */
function load(graph, { technical = true } = {}) {
  const sections = {};
  const h = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const files = new Map(graph.files.map((f) => [f.p, f]));
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const parentOf = (id) => id.startsWith('f:') ? 'n:' + files.get(id.slice(2)).n : id.startsWith('n:') && nodes.get(id.slice(2))?.parent ? 'n:' + nodes.get(id.slice(2)).parent : null;
  const chain = (id) => { const out = []; for (let x = id; x; x = parentOf(x)) out.push(x); return out; };
  const info = (id) => {
    if (id.startsWith('n:')) { const n = nodes.get(id.slice(2)); return { type: 'node', name: n.label, kind: n.kind, n, path: n.id }; }
    if (id.startsWith('f:')) { const f = files.get(id.slice(2)); return { type: 'file', name: f.name, f, path: f.p }; }
    if (id.startsWith('s:')) { const [p, i] = id.slice(2).split('#'); const f = files.get(p); return { type: 'symbol', name: f.s[+i][0], f, s: f.s[+i], path: p }; }
    return { type: 'unknown', name: id };
  };
  const SC = {
    graph, files, nodes, routes: graph.routes, h, hk: h, fmt: (n) => String(n), plural: (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`,
    info, chain, technical: () => technical, colorOf: () => 'red', editorUrl: (p, line) => `vscode://file/${p}:${line}`,
    children: (id) => [...graph.nodes.filter((n) => 'n:' + n.parent === id).map((n) => 'n:' + n.id), ...graph.files.filter((f) => 'n:' + f.n === id).map((f) => 'f:' + f.p)],
    addPanelSection: (where, fn) => { sections[where] = fn; },
  };
  const el = () => ({ textContent: '' });
  vm.runInNewContext(fs.readFileSync(path.join(SKILL, 'assets', 'ui', '35-architecture.js'), 'utf8'), { window: { Floorplan: SC }, document: { createElement: el, head: { appendChild() {} } } });
  return sections.item || null;
}
const html = (section, id) => { const r = section(id); return typeof r === 'string' ? r : r.html; };

test('folded away without technical detail, open with it, and nothing at all on a blueprint', () => {
  assert.match(html(load(G, { technical: false }), 'f:app/store/intake.py'), /^<details class="arch-wrap">/);
  assert.match(html(load(G), 'f:app/store/intake.py'), /^<details class="arch-wrap" open>/);
  assert.equal(load({ ...G, meta: { ...G.meta, blueprint: { source: 'plan' } } }), null);
});

test('a map built before the outline still gets top-level names', () => {
  const old = { ...G, files: G.files.map((f) => (f.s ? { ...f, s: f.s.map((s) => s.slice(0, 5)) } : f)) };
  const out = html(load(old), 'f:app/store/intake.py');
  assert.match(out, /Signatures, sizes and methods are read for Python files/);
  assert.match(out, /class <b>IntakeMixin<\/b>/);
});

test('only functions and methods get brackets, clicks leave room for a double-click, and a folded diagram waits', () => {
  const src = fs.readFileSync(path.join(SKILL, 'assets', 'ui', '35-architecture.js'), 'utf8');
  assert.match(src, /s\[1\] === 'function' \|\| s\[1\] === 'method' \? `\$\{s\[0\]\}\(\)` : s\[0\]/);
  assert.match(src, /if \(ev\.detail > 1\) return;/);
  assert.match(src, /wrap\.addEventListener\('toggle', \(\) => drawDiagram\(el, data\), \{ once: true \}\)/);
});
