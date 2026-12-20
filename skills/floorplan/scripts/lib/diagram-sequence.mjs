// The sequence diagram (`build.mjs --diagram sequence`): one section per flow. Each flow's steps are drawn in order as
// arrows between lifelines, one lifeline per part the flow touches (a part is a top-level node: a module, an outside service
// or a data store). Flows come from graph.json only, in two lists: the map's own flows (architecture.json flows and the
// flows saved from the map) and each domain's flows. Nothing is re-scanned and nothing reads the clock.
import { partLookup, h, clip, CSS, ICONS } from './explainer.mjs';
import { DIAGRAM_JS } from './diagram-architecture.mjs';
import { withPolicy, scriptCode } from '../../assets/page-safety.mjs';

const MAX_FLOWS = 12, MAX_STEPS = 30;
const LW = 184, LH = 52, SH = 46, PAD = 16, TOP = 12, LABEL = 30;

const SEQ_CSS = `
.seq .life rect { fill: var(--card); stroke: var(--hair); }
.seq .life:focus-visible rect { stroke: var(--accent); stroke-width: 2; outline: none; }
.seq .life .name { font: 600 13px var(--font); fill: var(--text); }
.seq .life .sub { font: 11px var(--font); fill: var(--dim); }
.seq .rail { stroke: var(--hair); stroke-dasharray: 4 4; }
.seq .msg { stroke: var(--text); stroke-width: 1.4; fill: none; }
.seq .msg.self { stroke-linejoin: round; }
.seq .msg-label { font: 12px var(--font); fill: var(--text); }
.seq marker path { fill: var(--text); }
.flow { margin-top: 26px; break-inside: avoid; }
.flow .kicker { margin: 0; color: var(--dim); font-size: 12px; letter-spacing: .04em; text-transform: uppercase; }
.flow h3 { margin: 4px 0 0; font-size: 18px; }
.flow .desc { margin: 4px 0 0; color: var(--dim); }
.figure-scroll { overflow-x: auto; }
.steps { margin: 10px 0 0; padding-left: 0; list-style: none; }
.steps li { display: grid; grid-template-columns: 2.2em 1fr; gap: 4px 8px; padding: 6px 0; border-top: 1px solid var(--hair); }
.steps .n { font-weight: 600; color: var(--dim); }
.steps small { color: var(--dim); }
.steps code { font: 12px ui-monospace, "Cascadia Code", Menlo, Consolas, monospace; overflow-wrap: anywhere; }
@media print { .figure-scroll { overflow: visible; } .seq { width: 100% !important; max-width: 100%; height: auto; } }
`;

/** The flows the page draws, in order: the map's own flows first, then each domain's. */
export function sequenceFlows(graph) {
  const flows = [];
  for (const f of graph.flows || []) flows.push({ kicker: 'Flow', id: f.id, title: f.title, description: f.description || '', steps: f.steps || [] });
  for (const d of graph.domains || []) {
    for (const f of d.flows || []) flows.push({ kicker: `Domain: ${d.title}`, id: null, title: f.title, description: f.description || '', steps: f.steps || [] });
  }
  return flows;
}

function refLabel(graph, look, ref) {
  if (ref.startsWith('n:')) return look.nodes.get(ref.slice(2))?.label || ref.slice(2);
  if (ref.startsWith('r:')) { const r = graph.routes?.[+ref.slice(2)]; return r ? `${r.m} ${r.p}` : ref; }
  if (ref.startsWith('s:')) {
    const at = ref.lastIndexOf('#');
    const sym = (graph.files || []).find((f) => f.p === ref.slice(2, at))?.s?.[+ref.slice(at + 1)];
    return sym ? sym[0] : ref;
  }
  return ref.startsWith('f:') ? ref.slice(2) : ref;
}

function renderFlow(flow, index, graph, look) {
  const steps = flow.steps.slice(0, MAX_STEPS);
  const lifelines = [];
  const column = new Map();
  const partFor = (ref) => {
    const part = look.partOf(ref);
    if (part && !column.has(part)) { column.set(part, lifelines.length); lifelines.push(part); }
    return part;
  };
  const parts = steps.map((s) => partFor(s.ref));
  const arrows = [];
  for (let i = 1; i < steps.length; i++) {
    const from = parts[i - 1], to = parts[i];
    if (!from || !to) continue;
    arrows.push({ number: i + 1, from: column.get(from), to: column.get(to), step: steps[i], ref: steps[i].ref, label: steps[i].title || refLabel(graph, look, steps[i].ref) });
  }
  const width = PAD * 2 + Math.max(1, lifelines.length) * LW;
  const height = TOP + LH + PAD + Math.max(0, arrows.length) * SH + PAD;
  const x = (k) => PAD + k * LW + LW / 2;
  const headY = TOP;

  const rails = lifelines.map((part, k) => `<line class="rail" x1="${x(k)}" y1="${headY + LH}" x2="${x(k)}" y2="${height - PAD}"/>`);
  const boxes = lifelines.map((part, k) => {
    const node = look.nodes.get(part);
    return `<a href="index.html#s=${encodeURIComponent(part)}" data-ref="n:${h(part)}" aria-label="${h(`${node?.label || part}: open in the map`)}"><g class="life"><rect x="${x(k) - (LW - 24) / 2}" y="${headY}" width="${LW - 24}" height="${LH}" rx="8"/><text class="name" x="${x(k)}" y="${headY + 22}" text-anchor="middle">${h(clip(node?.label || part, 22))}</text><text class="sub" x="${x(k)}" y="${headY + 40}" text-anchor="middle">${h(clip(part, 26))}</text></g></a>`;
  });
  const messages = arrows.map((a, j) => {
    const y = headY + LH + (j + 1) * SH;
    const self = a.from === a.to;
    const x1 = x(a.from), x2 = x(a.to);
    const d = self ? `M${x1} ${y} h 30 v 14 h -30` : `M${x1} ${y} L${x2} ${y}`;
    const labelX = self ? x1 + 36 : (x1 + x2) / 2;
    const anchor = self ? 'start' : 'middle';
    return `<g><path class="msg${self ? ' self' : ''}" d="${d}" marker-end="url(#arrow-${index})"><title>${h(`${a.number}. ${a.label}`)}</title></path><text class="msg-label" x="${labelX}" y="${y - 8}" text-anchor="${anchor}">${a.number}. ${h(clip(a.label, LABEL))}</text></g>`;
  });
  const figure = lifelines.length
    ? `<div class="figure-scroll"><svg class="mini seq" style="width:${width}px" viewBox="0 0 ${width} ${height}" role="img" aria-label="${h(`${flow.title}: ${steps.length} steps across ${lifelines.length} parts`)}"><defs><marker id="arrow-${index}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs>${rails.join('')}${boxes.join('')}${messages.join('')}</svg></div>`
    : '';
  const list = steps.map((s, i) => {
    const where = look.fileOf(s.ref);
    const place = where ? `<code>${h(where.path)}:${h(where.line)}</code>` : `<code>${h(s.ref)}</code>`;
    const part = parts[i] ? look.nodes.get(parts[i])?.label || parts[i] : 'no part';
    return `<li><span class="n">${i + 1}</span><span><b>${h(clip(s.title || refLabel(graph, look, s.ref), 90))}</b> <small>in ${h(part)}</small><br>${place}${s.note ? `<br><small>${h(clip(s.note, 200))}</small>` : ''}</span></li>`;
  });
  const note = steps.length < 2 ? '<p class="desc">This flow has one step, so there is no arrow to draw.</p>' : '';
  const more = flow.steps.length > MAX_STEPS ? `<p class="desc">${flow.steps.length - MAX_STEPS} more steps are not drawn.</p>` : '';
  return `<section class="flow" id="flow-${index + 1}"><p class="kicker">${h(flow.kicker)}</p><h3>${h(flow.title)}</h3>${flow.description ? `<p class="desc">${h(clip(flow.description, 240))}</p>` : ''}${figure}${note}${more}<ol class="steps">${list.join('')}</ol></section>`;
}

export function renderSequence(graph) {
  const look = partLookup(graph);
  const all = sequenceFlows(graph);
  const shown = all.slice(0, MAX_FLOWS);
  const sections = shown.map((flow, i) => renderFlow(flow, i, graph, look));
  const name = graph.project?.name || 'Floorplan';
  const summary = graph.project?.summary || '';
  const stats = `${all.length} ${all.length === 1 ? 'flow' : 'flows'}`;
  const hidden = all.length - shown.length;
  const body = all.length
    ? `${sections.join('\n')}${hidden > 0 ? `<p class="desc">${hidden} more ${hidden === 1 ? 'flow is' : 'flows are'} not drawn (the diagram shows the first ${MAX_FLOWS}).</p>` : ''}`
    : '<p class="desc">No flows in this map yet. Add one to architecture.json under "flows": an id, a title and at least two steps, each with a node id. Or ask for one from the map.</p>';
  const html = `<!doctype html>
<html lang="en" data-style="signal" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(name)} · sequence</title>
<style>${CSS}${SEQ_CSS}</style>
</head>
<body>
<div class="wrap">
<div class="tools">
<select id="style" aria-label="Visual style"><option value="signal">Signal</option><option value="classic">Classic</option></select>
<button type="button" id="theme" aria-label="Light or dark" title="Light or dark">${ICONS.theme}</button>
<button type="button" id="print" aria-label="Print or save as PDF" title="Print or save as PDF">${ICONS.print}</button>
</div>
<header class="lead">
<p class="kicker">Sequence diagram</p>
<h1>${h(name)}</h1>
${summary ? `<p class="verdict">${h(summary)}</p>` : ''}
<p class="desc">${h(stats)}</p>
</header>
<main>
<section class="panel" id="flows">
${body}
</section>
</main>
</div>
<script>${scriptCode(DIAGRAM_JS)}</script>
</body>
</html>
`;
  return withPolicy(html, 'export');
}
