// The guided tour a map gets when architecture.json has none: the top-level parts in dependency order, from
// where the app starts, through what it relies on, to its data and outside services. Same graph, same tour.
import { stronglyConnectedComponents } from './architecture.mjs';

const SKIP = new Set(['test', 'script', 'config', 'infra', 'misc']);
const RANK = { ui: 0, feature: 1, service: 2, worker: 3, library: 4, data: 5, external: 6 };
const KICKER = { ui: 'What people use', feature: 'What people use', service: 'Behind the scenes', worker: 'Behind the scenes', library: 'Shared logic', data: 'Where the data lives' };
const MAX_PART_STOPS = 6;

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const listOf = (names) => names.join(', ');
const clip = (text, max = 200) => {
  const s = String(text || '').trim();
  return s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, '') + '…';
};

/** Top-level parts and who uses whom between them, plus the parts that hold an entrypoint. */
function partGraph(graph) {
  const nodes = new Map((graph.nodes || []).map((n) => [n.id, n]));
  const topOf = (id) => {
    const seen = new Set();
    let n = nodes.get(id);
    while (n?.parent && nodes.has(n.parent) && !seen.has(n.id)) { seen.add(n.id); n = nodes.get(n.parent); }
    return n?.id ?? null;
  };
  const owner = new Map((graph.files || []).map((f) => [f.p, f.n]));
  const routes = graph.routes || [];
  const partOf = (ref) => {
    if (typeof ref !== 'string') return null;
    if (ref.startsWith('n:')) return topOf(ref.slice(2));
    if (ref.startsWith('f:')) return topOf(owner.get(ref.slice(2)));
    if (ref.startsWith('r:')) return topOf(owner.get(routes[+ref.slice(2)]?.f));
    return null;
  };
  const uses = [];
  for (const l of graph.links || []) {
    if (!['import', 'http', 'call', 'rpc', 'event', 'queue', 'data'].includes(l.k)) continue;
    const from = partOf(l.a), to = partOf(l.b);
    if (from && to && from !== to) uses.push({ from, to });
  }
  const entries = new Set((graph.project?.entrypoints || []).map((p) => topOf(owner.get(p))).filter(Boolean));
  return { tops: (graph.nodes || []).filter((n) => !n.parent && n.id !== 'unassigned'), uses, entries };
}

/**
 * Part ids in reading order, each with its depth: Kahn's algorithm over the condensed graph (a cycle is one
 * unit), so a part comes after everything that uses it. Ties go to entrypoints, then kind, then id.
 */
export function orderParts(parts, uses, entries = new Set()) {
  const byId = new Map(parts.map((n) => [n.id, n]));
  const edges = uses.filter((e) => byId.has(e.from) && byId.has(e.to));
  const ids = [...byId.keys()];
  const cycles = stronglyConnectedComponents(ids, edges);
  const unitOf = new Map();
  const units = [];
  for (const members of [...cycles, ...ids.map((id) => [id])]) {
    if (members.some((id) => unitOf.has(id))) continue;
    for (const id of members) unitOf.set(id, units.length);
    units.push({ members: [...members], next: new Set(), waiting: 0, depth: 0 });
  }
  for (const e of edges) {
    const a = unitOf.get(e.from), b = unitOf.get(e.to);
    if (a !== b && !units[a].next.has(b)) { units[a].next.add(b); units[b].waiting++; }
  }
  const compare = (x, y) => (entries.has(y) - entries.has(x))
    || (RANK[byId.get(x).kind] ?? 9) - (RANK[byId.get(y).kind] ?? 9) || byText(x, y);
  for (const u of units) u.members.sort(compare);
  const ready = units.filter((u) => !u.waiting);
  const out = [];
  while (ready.length) {
    ready.sort((a, b) => compare(a.members[0], b.members[0]));
    const u = ready.shift();
    for (const id of u.members) out.push({ id, depth: u.depth });
    for (const i of u.next) {
      const v = units[i];
      v.depth = Math.max(v.depth, u.depth + 1);
      if (!--v.waiting) ready.push(v);
    }
  }
  return out;
}

export function buildAutoTour(graph, t = (english, vars = {}) => english.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m)) {
  const { tops, uses, entries } = partGraph(graph);
  const inside = tops.filter((n) => !SKIP.has(n.kind) && n.kind !== 'external');
  if (!inside.length) return [];
  const byId = new Map(tops.map((n) => [n.id, n]));
  let groups = orderParts(inside, uses, entries).map(({ id, depth }) => ({ ids: [id], depth }));
  if (groups.length > MAX_PART_STOPS) {
    // too many parts for one stop each: one stop per depth, and the deepest share the last one
    const byDepth = new Map();
    for (const g of groups) byDepth.set(g.depth, [...(byDepth.get(g.depth) || []), ...g.ids]);
    groups = [...byDepth].sort((a, b) => a[0] - b[0]).map(([depth, ids]) => ({ ids, depth }));
    if (groups.length > MAX_PART_STOPS) {
      const tail = groups.splice(MAX_PART_STOPS - 1);
      groups.push({ ids: tail.flatMap((g) => g.ids), depth: tail[0].depth });
    }
  }
  const steps = [{ ref: 'root', kicker: t('The codebase'), title: graph.project?.name || t('This codebase'), note: clip(graph.project?.summary, 230) }];
  groups.forEach((g, i) => {
    const first = byId.get(g.ids[0]);
    const rest = g.ids.slice(1).map((id) => byId.get(id).label);
    const needs = [...new Set(uses.filter((e) => e.from === first.id && byId.has(e.to)).map((e) => e.to))].sort(byText).map((id) => byId.get(id).label);
    const note = [clip(first.summary), rest.length ? t('At the same stage: {list}.', { list: listOf(rest) }) : needs.length ? t('It relies on {list}.', { list: listOf(needs.slice(0, 4)) }) : ''].filter(Boolean).join(' ');
    steps.push({ ref: 'n:' + first.id, kicker: t(i === 0 ? 'Where it starts' : KICKER[first.kind] || 'Core logic'), title: first.label, note });
  });
  const outside = tops.filter((n) => n.kind === 'external').sort((a, b) => byText(a.id, b.id));
  if (outside.length) {
    steps.push({
      ref: outside.length === 1 ? 'n:' + outside[0].id : 'root', kicker: t('Outside services'),
      title: outside.length === 1 ? outside[0].label : t('{n} outside services', { n: outside.length }),
      note: outside.length === 1 ? clip(outside[0].summary) : t('It also relies on {list}.', { list: outside.length > 6 ? t('{list} and {n} more', { list: listOf(outside.slice(0, 6).map((n) => n.label)), n: outside.length - 6 }) : listOf(outside.map((n) => n.label)) }),
    });
  }
  return steps;
}
