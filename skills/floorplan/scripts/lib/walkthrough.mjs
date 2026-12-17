// A pull request's changes on the map: compares the graphs of two commits, and draws the result as a small SVG
// (light and dark, same geometry) with a Markdown summary. Pure: data in, text out, and the same input gives the same bytes.
import { orderParts } from './tour.mjs';
import { buildDiffOverlay } from './diff.mjs';

// a docs/ folder only counts for prose and pictures: app/docs/page.tsx is a screen
const DOC = /(^|\/)(LICEN[SC]E|CHANGELOG|NOTICE|AUTHORS)(\.(md|txt|rst))?$|\.(md|mdx|rst|adoc)$|(^|\/)docs?\/.*\.(txt|png|jpe?g|gif|webp|svg|pdf)$/i;
const LOCK = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|go\.sum|Cargo\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|composer\.lock|Gemfile\.lock)$/;
export const isQuietPath = (p) => DOC.test(p) || LOCK.test(p);

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function topParts(graph) {
  const nodes = new Map((graph.nodes || []).map((n) => [n.id, n]));
  const top = (id) => {
    const seen = new Set();
    let n = nodes.get(id);
    while (n?.parent && nodes.has(n.parent) && !seen.has(n.id)) { seen.add(n.id); n = nodes.get(n.parent); }
    return n?.id ?? null;
  };
  const owner = new Map((graph.files || []).map((f) => [f.p, top(f.n)]));
  const of = (ref) => (ref.startsWith('f:') ? owner.get(ref.slice(2)) : ref.startsWith('n:') ? top(ref.slice(2)) : ref.startsWith('r:') ? owner.get(graph.routes?.[+ref.slice(2)]?.f) : null);
  const edges = new Map();
  for (const l of graph.links || []) {
    if (!['import', 'http'].includes(l.k)) continue;
    const from = of(l.a), to = of(l.b);
    if (from && to && from !== to) edges.set(`${from}\0${to}`, { from, to });
  }
  return { nodes, owner, edges };
}

/** What changed between two graphs of the same map, given git's [{ status, path }]. */
export function compareGraphs(before, after, changes) {
  const a = topParts(before), b = topParts(after);
  // a part is there if it holds files or, like an outside service, if something connects to it
  const owned = (side) => new Set([...side.owner.values(), ...[...side.edges.values()].flatMap((e) => [e.from, e.to])].filter(Boolean));
  const had = owned(a), has = owned(b);
  const touched = new Set(changes.map((c) => (c.status === 'D' ? a : b).owner.get(c.path)).filter(Boolean));
  const meta = new Map([...a.nodes, ...b.nodes]);
  const parts = [...new Set([...had, ...has])].filter((id) => id !== 'unassigned').sort(byText).map((id) => ({
    id, label: meta.get(id)?.label || id, kind: meta.get(id)?.kind || 'misc',
    status: !had.has(id) ? 'added' : !has.has(id) ? 'deleted' : touched.has(id) ? 'modified' : 'same',
  }));
  const keys = [...new Set([...a.edges.keys(), ...b.edges.keys()])].sort(byText);
  const edges = keys.map((k) => ({ ...(b.edges.get(k) || a.edges.get(k)), status: !a.edges.has(k) ? 'added' : !b.edges.has(k) ? 'deleted' : 'same' }))
    .filter((e) => e.from !== 'unassigned' && e.to !== 'unassigned');
  // several services can answer the same method and URL: each file's endpoint is compared on its own
  const routeMap = (g) => {
    const m = new Map();
    for (const r of g.routes || []) { const k = `${r.m} ${r.p}`; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(r.f); }
    return m;
  };
  const ra = routeMap(before), rb = routeMap(after);
  const changedPaths = new Set(changes.map((c) => c.path));
  const routes = [...new Set([...ra.keys(), ...rb.keys()])].sort(byText).flatMap((key) => {
    const was = ra.get(key) || new Set(), is = rb.get(key) || new Set();
    const shared = was.size > 1 || is.size > 1;
    const item = (file, status) => ({ name: shared ? `${key} (${file})` : key, status });
    const out = [...is].filter((f) => was.has(f) && changedPaths.has(f)).map((f) => item(f, 'modified'));
    const gone = [...was].filter((f) => !is.has(f)).sort(byText), fresh = [...is].filter((f) => !was.has(f)).sort(byText);
    // one file gone and another in its place is the same endpoint, moved
    if (gone.length === 1 && fresh.length === 1) return [...out, item(fresh[0], 'modified')];
    return [...out, ...fresh.map((f) => item(f, 'added')), ...gone.map((f) => item(f, 'deleted'))];
  });
  // who is reached: from what still exists at head, and, for deletions, from what used them at base
  const present = buildDiffOverlay(after, changes.filter((c) => c.status !== 'D').map((c) => c.path));
  const gone = buildDiffOverlay(before, changes.filter((c) => c.status !== 'A').map((c) => c.path));
  const uniq = (list) => [...new Set(list)].sort(byText);
  return {
    files: { added: changes.filter((c) => c.status === 'A').length, modified: changes.filter((c) => c.status === 'M').length, deleted: changes.filter((c) => c.status === 'D').length },
    parts, edges, routes,
    screens: uniq([...present.affectedScreens, ...gone.affectedScreens].map((s) => s.url || s.name)),
    endpoints: uniq([...present.affectedEndpoints, ...gone.affectedEndpoints].map((r) => `${r.method} ${r.path}`)),
  };
}

// invisible and reordering characters are shown, as on the map
const visible = (s) => String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, (c) => `[U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}]`);
const xml = (s) => visible(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clip = (s, n) => { const c = Array.from(visible(s)); return c.length <= n ? c.join('') : c.slice(0, n - 1).join('') + '…'; };

const PALETTES = {
  light: { bg: '#f3f3f1', card: '#ffffff', text: '#161616', dim: '#595959', line: '#8d8d8d', added: '#0b7f6b', modified: '#8a5b05', deleted: '#b3261e', same: '#8d8d8d' },
  dark: { bg: '#0f0f0f', card: '#1a1a1a', text: '#ececec', dim: '#b4b4b4', line: '#6e6e6e', added: '#63d2b8', modified: '#f0c36b', deleted: '#ff8f87', same: '#5c5c5c' },
};
const STATUS = { added: 'Added', modified: 'Modified', deleted: 'Deleted', same: 'Unchanged' };
const MAX_CARDS = 12, MAX_ROWS = 8;

export function renderSvg(diff, theme, t) {
  const c = PALETTES[theme];
  const rank = { added: 0, deleted: 0, modified: 1, same: 2 };
  const linked = new Set(diff.parts.filter((p) => p.status !== 'same').map((p) => p.id));
  for (const e of diff.edges) if (e.status !== 'same') { linked.add(e.from); linked.add(e.to); }
  const near = new Set();
  for (const e of diff.edges) { if (linked.has(e.from)) near.add(e.to); if (linked.has(e.to)) near.add(e.from); }
  const wanted = diff.parts.filter((p) => linked.has(p.id) || near.has(p.id))
    .sort((x, y) => (linked.has(y.id) - linked.has(x.id)) || rank[x.status] - rank[y.status] || byText(x.id, y.id));
  const shown = wanted.slice(0, MAX_CARDS);
  const ids = new Set(shown.map((p) => p.id));
  const edges = diff.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const columns = [];
  for (const { id, depth } of orderParts(shown, edges)) (columns[Math.min(depth, 3)] ||= []).push(shown.find((p) => p.id === id));
  const cols = columns.filter(Boolean);
  const CW = 210, CH = 64, GX = 70, GY = 22, PAD = 28, TOP = 96;
  const W = Math.max(760, PAD * 2 + cols.length * CW + (cols.length - 1) * GX);
  const rows = Math.max(1, ...cols.map((col) => col.length));
  const diagramH = rows * (CH + GY) - GY;
  const at = new Map();
  cols.forEach((col, x) => col.forEach((p, y) => at.set(p.id, { x: PAD + x * (CW + GX), y: TOP + y * (CH + GY) })));
  const out = [];
  const text = (x, y, s, size, fill, extra = '') => out.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${fill}"${extra}>${xml(s)}</text>`);
  text(PAD, 38, t('PR walkthrough'), 20, c.text, ' font-weight="600"');
  const f = diff.files;
  text(PAD, 66, `${t('Changed files')}: ${f.added + f.modified + f.deleted}   +${f.added} ${t('Added')}   ~${f.modified} ${t('Modified')}   −${f.deleted} ${t('Deleted')}`, 13, c.dim);
  for (const e of edges) {
    const p = at.get(e.from), q = at.get(e.to);
    let d;
    if (p.x < q.x) { const x1 = p.x + CW, x2 = q.x, m = (x1 + x2) / 2; d = `M${x1} ${p.y + CH / 2} C${m} ${p.y + CH / 2} ${m} ${q.y + CH / 2} ${x2} ${q.y + CH / 2}`; }
    else { const x = p.x + CW, b = x + GX * 0.6; d = `M${x} ${p.y + CH / 2} C${b} ${p.y + CH / 2} ${b} ${q.y + CH / 2} ${q.x + CW} ${q.y + CH / 2}`; }
    const stroke = e.status === 'same' ? c.line : c[e.status];
    out.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${e.status === 'same' ? 1.2 : 2}"${e.status === 'deleted' ? ' stroke-dasharray="6 4"' : ''} marker-end="url(#a-${e.status})" data-edge="${e.status}"/>`);
  }
  for (const p of shown) {
    const { x, y } = at.get(p.id);
    const col = c[p.status];
    out.push(`<g data-part="${xml(p.id)}" data-status="${p.status}"><rect x="${x}" y="${y}" width="${CW}" height="${CH}" rx="12" fill="${c.card}" stroke="${col}" stroke-width="${p.status === 'same' ? 1 : 2}"${p.status === 'deleted' ? ' stroke-dasharray="6 4"' : ''}/>`);
    text(x + 14, y + 27, clip(p.label, 26), 14, c.text, ` font-weight="600"${p.status === 'deleted' ? ' text-decoration="line-through"' : ''}`);
    text(x + 14, y + 47, t(STATUS[p.status]), 11, p.status === 'same' ? c.dim : col);
    out.push('</g>');
  }
  let y = TOP + diagramH + 44;
  if (wanted.length > shown.length) { text(PAD, y - 16, t('+{n} more', { n: wanted.length - shown.length }), 11, c.dim); y += 12; }
  const sign = { added: '+', modified: '~', deleted: '−' };
  const section = (title, items) => {
    if (!items.length) return;
    text(PAD, y, `${title} (${items.length})`, 13, c.text, ' font-weight="600"');
    y += 22;
    for (const item of items.slice(0, MAX_ROWS)) {
      if (item.status) text(PAD, y, `${sign[item.status]} ${clip(item.name, 84)}   ${t(STATUS[item.status])}`, 12, c[item.status]);
      else text(PAD, y, clip(item, 96), 12, c.dim);
      y += 19;
    }
    if (items.length > MAX_ROWS) { text(PAD, y, t('+{n} more', { n: items.length - MAX_ROWS }), 11, c.dim); y += 19; }
    y += 14;
  };
  section(t('Endpoints'), diff.routes);
  section(t('Affected screens'), diff.screens);
  section(t('Affected endpoints'), diff.endpoints);
  const H = y + 8;
  const markers = ['added', 'deleted', 'same'].map((s) => `<marker id="a-${s}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="${s === 'same' ? c.line : c[s]}"/></marker>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
<title>${xml(t('PR walkthrough'))}</title>
<defs>${markers}</defs>
<rect width="${W}" height="${H}" rx="16" fill="${c.bg}"/>
${out.join('\n')}
</svg>
`;
}

// names go in code spans: nothing in them is read as Markdown, HTML, or a mention of a person
const code = (s) => '`' + visible(s).replace(/`/g, "'").replace(/\s+/g, ' ') + '`';
const MAX_MD = 30;

export function renderMarkdown(diff, range, t, { note = null, files = [] } = {}) {
  const L = [`## ${t('PR walkthrough')}`, '', t('Compared {base} with {head}.', { base: code(range.base.slice(0, 7)), head: code(range.head.slice(0, 7)) }), ''];
  if (note) {
    L.push(t(note));
    if (files.length) L.push('', ...files.slice(0, MAX_MD).map((c) => `- ${code(c.path)}`));
    if (files.length > MAX_MD) L.push(`- ${t('+{n} more', { n: files.length - MAX_MD })}`);
    return L.join('\n') + '\n';
  }
  const f = diff.files;
  L.push(`**${t('{n} changed files', { n: f.added + f.modified + f.deleted })}**: +${f.added} ${t('Added')}, ~${f.modified} ${t('Modified')}, −${f.deleted} ${t('Deleted')}`, '');
  const list = (title, rows) => {
    if (!rows.length) return;
    L.push(`### ${title} (${rows.length})`, '', ...rows.slice(0, MAX_MD).map((r) => `- ${r}`));
    if (rows.length > MAX_MD) L.push(`- ${t('+{n} more', { n: rows.length - MAX_MD })}`);
    L.push('');
  };
  const label = new Map(diff.parts.map((p) => [p.id, p.label]));
  list(t('Parts'), diff.parts.filter((p) => p.status !== 'same').map((p) => `**${t(STATUS[p.status])}** ${code(p.label)}`));
  list(t('Connections'), diff.edges.filter((e) => e.status !== 'same').map((e) => `**${t(STATUS[e.status])}** ${code(label.get(e.from) || e.from)} → ${code(label.get(e.to) || e.to)}`));
  list(t('Endpoints'), diff.routes.map((r) => `**${t(STATUS[r.status])}** ${code(r.name)}`));
  list(t('Affected screens'), diff.screens.map(code));
  list(t('Affected endpoints'), diff.endpoints.map(code));
  L.push(`<!-- ${t('To show the diagram, drag {light} (and {dark}) into the description.', { light: 'floorplan/pr-walkthrough-light.svg', dark: 'floorplan/pr-walkthrough-dark.svg' })} -->`);
  return L.join('\n') + '\n';
}
