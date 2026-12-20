// The architecture diagram (`build.mjs --diagram architecture`): one offline page with the map's top-level parts as boxes,
// laid out in dependency layers, the endpoints each part answers, and the Health findings drawn on top (dependency cycles,
// coupling hubs, layer-rule violations). It reads graph.json only: nothing is re-scanned and nothing reads the clock, so the
// same graph always gives the same bytes.
import { partLookup, h, clip, CSS, ICONS, JS as EXPLAINER_JS } from './explainer.mjs';

// The map's own styles (assets/ui/52-map-tools.js STYLE_NAMES), Signal first as the map's default. The shared Explainer
// script is adapted here: it validates against four styles and defaults to Classic, and it stores under its own key.
const MAP_STYLES = ['signal', 'classic'];
export const DIAGRAM_JS = (() => {
  const from = "const styles = ['classic', 'blueprint', 'editorial', 'signal'];\n  const select = document.getElementById('style');\n  const style = styles.includes(get('style')) ? get('style') : 'classic';";
  const to = "const styles = " + JSON.stringify(MAP_STYLES) + ";\n  const select = document.getElementById('style');\n  const style = styles.includes(get('style')) ? get('style') : 'signal';";
  if (!EXPLAINER_JS.includes(from)) throw new Error('the Explainer style script changed; update the architecture diagram to match');
  return EXPLAINER_JS.replace(from, to).split("'floorplan:explainer-'").join("'floorplan:diagram-'");
})();
import { orderParts } from './tour.mjs';
import { withPolicy, scriptCode } from '../../assets/page-safety.mjs';

const MAX_PARTS = 60, CW = 204, CH = 66, GX = 60, GY = 22, PAD = 16;
const MAX_LIST = 40;
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

const DIAGRAM_CSS = `
.mini .edge.http { stroke-dasharray: 2 4; }
.mini .edge.cycle { stroke: #c2410c; stroke-opacity: .85; stroke-width: 1.8; }
.mini .edge.violation { stroke: #b91c1c; stroke-opacity: .9; stroke-width: 1.8; stroke-dasharray: 7 4; }
.mini .part.external rect { stroke-dasharray: 5 4; }
.mini .part.hub rect { stroke: #7c3aed; stroke-width: 2; }
.mini marker path { fill: var(--dim); }
.mini .sub, .mini .badge { font: 11px var(--font); fill: var(--dim); }
.mini .badge { font-weight: 600; }
.legend { display: flex; flex-wrap: wrap; gap: 8px 18px; margin: 14px 0 0; color: var(--dim); font-size: 14px; }
.legend span { display: inline-flex; align-items: center; gap: 8px; }
.legend i { display: inline-block; width: 28px; border-top: 2px solid var(--dim); }
.legend .cycle-key { border-color: #c2410c; }
.legend .violation-key { border-color: #b91c1c; border-top-style: dashed; }
.legend .http-key { border-top-style: dotted; }
.findings { margin: 10px 0 0; padding-left: 20px; }
.findings li { margin: 6px 0; overflow-wrap: anywhere; }
.findings code, .endpoints code { font: 12px ui-monospace, "Cascadia Code", Menlo, Consolas, monospace; }
.endpoints { margin-top: 12px; }
.endpoints summary { cursor: pointer; font-weight: 600; }
.endpoints ul { margin: 6px 0 12px; padding-left: 20px; }
@media print { .mini { max-height: none; } .endpoints details { break-inside: avoid; } }
`;

/** Each finding is a list of `from` -> `to` part pairs, each pair kept once with the kinds of link that make it. */
function partPairs(graph, look, ids) {
  const pairs = new Map();
  const add = (from, to, kind) => {
    if (!from || !to || from === to || !ids.has(from) || !ids.has(to)) return;
    const key = `${from}\0${to}`;
    const pair = pairs.get(key) || { from, to, kinds: new Set(), rules: new Set() };
    pair.kinds.add(kind);
    pairs.set(key, pair);
  };
  for (const l of graph.links || []) if (l.k === 'import' || l.k === 'http') add(look.partOf(l.a), look.partOf(l.b), l.k);
  const violations = graph.health?.architecture?.violations || [];
  for (const v of violations) {
    for (const loc of v.locations || []) {
      const from = look.owner.get(loc.file), to = look.owner.get(loc.target);
      add(from, to, 'violation');
      const pair = pairs.get(`${from}\0${to}`);
      if (pair) pair.rules.add(v.title);
    }
  }
  return [...pairs.keys()].sort().map((k) => pairs.get(k));
}

export function renderArchitecture(graph) {
  const look = partLookup(graph);
  const health = graph.health?.architecture || { cycles: [], hotspots: [], violations: [] };
  const allParts = (graph.nodes || []).filter((n) => !n.parent && n.id !== 'unassigned').sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const parts = allParts.slice(0, MAX_PARTS);
  const ids = new Set(parts.map((n) => n.id));
  const pairs = partPairs(graph, look, ids);
  const pairOf = new Map(pairs.map((p) => [`${p.from}\0${p.to}`, p]));

  // dependency cycles and coupling hubs, from the Health findings the map already computed
  const cyclesOf = new Map();
  health.cycles.filter((c) => c.kind === 'module-cycle').forEach((c, i) => {
    for (const member of c.members) {
      const part = look.top(member.slice(2));
      if (!ids.has(part)) continue;
      if (!cyclesOf.has(part)) cyclesOf.set(part, new Set());
      cyclesOf.get(part).add(i);
    }
  });
  const hubs = new Set(health.hotspots.map((s) => look.top(s.id.slice(2))).filter((id) => ids.has(id)));

  // layers: dependency depth, with what starts things first (the map's own tour order)
  const outgoing = new Set(pairs.map((p) => p.from)), incoming = new Set(pairs.map((p) => p.to));
  const entries = new Set([...ids].filter((id) => outgoing.has(id) && !incoming.has(id)));
  const order = orderParts(parts.map((n) => ({ id: n.id, kind: n.kind })), pairs.map((p) => ({ from: p.from, to: p.to })), entries);
  const depths = [...new Set(order.map((o) => o.depth))].sort((a, b) => a - b);
  const columns = depths.map(() => []);
  for (const { id, depth } of order) columns[depths.indexOf(depth)].push(id);
  const at = new Map();
  columns.forEach((col, x) => col.forEach((id, y) => at.set(id, { x: PAD + x * (CW + GX), y: PAD + y * (CH + GY) })));
  const maxRows = Math.max(1, ...columns.map((c) => c.length));
  const W = PAD * 2 + Math.max(1, columns.length) * CW + Math.max(0, columns.length - 1) * GX;
  const H = PAD * 2 + maxRows * (CH + GY) - GY;

  // endpoints each part answers: the map's routes, by the file that declares them
  const endpoints = new Map();
  for (const r of graph.routes || []) {
    const part = look.owner.get(r.f);
    if (!ids.has(part)) continue;
    if (!endpoints.has(part)) endpoints.set(part, []);
    endpoints.get(part).push(r);
  }

  const edgeSvg = pairs.filter((p) => at.has(p.from) && at.has(p.to)).map((p) => {
    const a = at.get(p.from), b = at.get(p.to);
    const y1 = a.y + CH / 2, y2 = b.y + CH / 2;
    const classes = ['edge'];
    if (p.kinds.has('http')) classes.push('http');
    if (p.kinds.has('violation')) classes.push('violation');
    const cycle = [...(cyclesOf.get(p.from) || [])].some((i) => cyclesOf.get(p.to)?.has(i));
    if (cycle) classes.push('cycle');
    const title = `${p.from} → ${p.to}${p.rules.size ? ` (${[...p.rules].join('; ')})` : ''}`;
    const d = a.x < b.x
      ? `M${a.x + CW} ${y1} C${(a.x + CW + b.x) / 2} ${y1} ${(a.x + CW + b.x) / 2} ${y2} ${b.x} ${y2}`
      : `M${a.x} ${y1} C${a.x - GX * 0.6} ${y1} ${a.x - GX * 0.6} ${y2} ${b.x + CW} ${y2}`;
    return `<path class="${classes.join(' ')}" d="${d}" marker-end="url(#arrow)"><title>${h(title)}</title></path>`;
  });

  const boxSvg = order.map(({ id }) => {
    const node = look.nodes.get(id);
    const { x, y } = at.get(id);
    const external = node.kind === 'external' ? ' external' : '';
    const hub = hubs.has(id) ? ' hub' : '';
    const count = endpoints.get(id)?.length || 0;
    const badges = [hubs.has(id) ? 'hub' : '', cyclesOf.has(id) ? 'cycle' : ''].filter(Boolean).join(' · ');
    return `<a href="index.html#s=${encodeURIComponent(id)}" data-ref="n:${h(id)}" aria-label="${h(`${node.label}: open in the map`)}"><g class="part${external}${hub}"><title>${h(node.summary || node.label)}</title><rect x="${x}" y="${y}" width="${CW}" height="${CH}"/><text class="name" x="${x + 12}" y="${y + 22}">${h(clip(node.label, 24))}</text><text class="sub" x="${x + 12}" y="${y + 40}">${h(clip(id, 30))}</text><text class="sub" x="${x + 12}" y="${y + 56}">${count} ${count === 1 ? 'endpoint' : 'endpoints'}${badges ? `  <tspan class="badge">${h(badges)}</tspan>` : ''}</text></g></a>`;
  });

  const svg = order.length
    ? `<svg class="mini" viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(`Architecture: ${parts.length} parts, ${pairs.length} dependencies`)}"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs>${edgeSvg.join('')}${boxSvg.join('')}</svg>`
    : '';

  const list = (items, empty) => (items.length ? items.slice(0, MAX_LIST).join('') + (items.length > MAX_LIST ? `<li>${items.length - MAX_LIST} more</li>` : '') : `<li>${h(empty)}</li>`);
  const violationItems = (health.violations || []).map((v) => `<li><b>${h(v.title)}</b> <small>${h(v.detail)}</small>${v.locations?.length ? `<ul>${v.locations.slice(0, 8).map((l) => `<li><code>${h(l.file)}:${h(l.line)}</code> → <code>${h(l.target)}</code></li>`).join('')}</ul>` : ''}</li>`);
  const cycleItems = health.cycles.map((c) => `<li><b>${h(c.title)}</b> <small>${h(c.detail)}</small></li>`);
  const hubItems = health.hotspots.map((s) => `<li><b>${h(s.title)}</b> <small>${h(s.detail)}</small></li>`);
  const endpointBlocks = parts.filter((n) => endpoints.get(n.id)?.length).map((n) => {
    const rows = endpoints.get(n.id).map((r) => `<li><code>${h(r.m)} ${h(r.p)}</code> <small><code>${h(r.f)}:${h(r.l || 1)}</code></small></li>`);
    return `<details class="endpoints"><summary>${h(n.label)} · ${rows.length} ${rows.length === 1 ? 'endpoint' : 'endpoints'}</summary><ul>${rows.slice(0, MAX_LIST).join('')}${rows.length > MAX_LIST ? `<li>${rows.length - MAX_LIST} more</li>` : ''}</ul></details>`;
  });

  const name = graph.project?.name || 'Floorplan';
  const summary = graph.project?.summary || '';
  const stats = `${plural(parts.length, "part")} · ${plural(pairs.length, "dependency", "dependencies")} · ${plural((graph.routes || []).length, "endpoint")} · ${plural(health.cycles.length, "cycle")} · ${plural(health.hotspots.length, "hub")} · ${plural(health.violations.length, "layer violation")}`;
  const hidden = allParts.length - parts.length;
  const html = `<!doctype html>
<html lang="en" data-style="signal" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(name)} · architecture</title>
<style>${CSS}${DIAGRAM_CSS}</style>
</head>
<body>
<div class="wrap">
<div class="tools">
<select id="style" aria-label="Visual style"><option value="signal">Signal</option><option value="classic">Classic</option></select>
<button type="button" id="theme" aria-label="Light or dark" title="Light or dark">${ICONS.theme}</button>
<button type="button" id="print" aria-label="Print or save as PDF" title="Print or save as PDF">${ICONS.print}</button>
</div>
<header class="lead">
<p class="kicker">Architecture diagram</p>
<h1>${h(name)}</h1>
${summary ? `<p class="verdict">${h(summary)}</p>` : ''}
<p class="desc">${h(stats)}</p>
</header>
<main>
<section class="panel" id="diagram">
<h2>How the parts depend on each other</h2>
<p class="desc">Columns are dependency layers, starting from what calls the others. Each box opens its part in the map.</p>
${svg ? `<div class="figure">${svg}</div>` : '<p class="desc">No top-level parts in this map yet.</p>'}
<div class="legend" aria-label="Legend"><span><i></i>import</span><span><i class="http-key"></i>http call</span><span><i class="cycle-key"></i>dependency cycle</span><span><i class="violation-key"></i>layer rule violated</span><span>box with dashed border: outside service</span><span>purple border: coupling hub</span></div>
${hidden > 0 ? `<p class="desc">${hidden} more parts are not drawn (the diagram shows the first ${MAX_PARTS}).</p>` : ''}
</section>
<section class="panel" id="findings">
<h2>Layer rule violations</h2>
<ul class="findings">${list(violationItems, 'None: no layer rule is broken.')}</ul>
<h2>Dependency cycles</h2>
<ul class="findings">${list(cycleItems, 'None: no dependency cycle.')}</ul>
<h2>Coupling hubs</h2>
<ul class="findings">${list(hubItems, 'None: no module is a coupling hub.')}</ul>
</section>
<section class="panel" id="endpoints">
<h2>Endpoints by part</h2>
${endpointBlocks.join('\n') || '<p class="desc">No endpoints found in this map.</p>'}
</section>
</main>
</div>
<script>${scriptCode(DIAGRAM_JS)}</script>
</body>
</html>
`;
  return withPolicy(html, 'export');
}
