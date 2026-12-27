// The ERD (`build.mjs --diagram erd`): one offline page with a box per database table, its columns and keys, and a line
// per foreign key with its cardinality. It reads the graph's dataModel (lib/data-model.mjs fills it when the map is
// built) and nothing else: nothing is re-scanned and nothing reads the clock, so the same graph gives the same bytes.
import { partLookup, h, clip, CSS, ICONS } from './explainer.mjs';
import { DIAGRAM_JS } from './diagram-architecture.mjs';
import { orderParts } from './tour.mjs';
import { withPolicy, scriptCode } from '../../assets/page-safety.mjs';

const MAX_TABLES = 60, MAX_COLUMNS = 14, MAX_LIST = 200;
const TW = 264, HEAD = 44, ROW = 22, GX = 96, GY = 28, PAD = 20, COLUMN_HEIGHT = 1100;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const ERD_CSS = `
.erd .table rect.box { fill: var(--card); stroke: var(--hair); stroke-width: 1.4; transition: stroke .15s; }
.erd .rule { stroke: var(--hair); }
.erd { max-height: none; }
.erd .table.external rect.box { stroke-dasharray: 5 4; }
.erd a:hover rect.box, .erd a:focus-visible rect.box { stroke: var(--accent); stroke-width: 2.4; }
.erd a:focus-visible { outline: none; }
.erd .name { font: 600 14px var(--font); fill: var(--text); }
.erd .sub, .erd .type { font: 11px var(--font); fill: var(--dim); }
.erd .col { font: 12px var(--font); fill: var(--text); }
.erd .key { font: 700 10px var(--font); fill: var(--accent); }
.erd .rel { fill: none; stroke: var(--dim); stroke-width: 1.5; }
.erd marker path, .erd marker circle { fill: none; stroke: var(--dim); stroke-width: 1.5; }
.erd marker circle { fill: var(--card); }
.figure-scroll { overflow-x: auto; margin-top: 14px; }
.figure-scroll:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.legend { display: flex; flex-wrap: wrap; gap: 8px 18px; margin: 14px 0 0; color: var(--dim); font-size: 14px; }
.list { margin: 10px 0 0; padding: 0; list-style: none; }
.list li { padding: 8px 0; border-top: 1px solid var(--hair); overflow-wrap: anywhere; }
.list small { color: var(--dim); }
.list a { color: var(--accent); }
.list code { font: 12px ui-monospace, "Cascadia Code", Menlo, Consolas, monospace; }
@media print { .figure-scroll { overflow: visible; } .erd { width: 100% !important; max-width: 100%; height: auto; max-height: none; } .list li { break-inside: avoid; } }
`;

/** Which columns a box shows: the keys first when there are too many, always in the table's own order. */
function shownColumns(table) {
  if (table.cols.length <= MAX_COLUMNS) return table.cols;
  const keep = new Set([...table.cols.filter((c) => c.pk || c.fk), ...table.cols.filter((c) => !c.pk && !c.fk)].slice(0, MAX_COLUMNS));
  return table.cols.filter((c) => keep.has(c));
}

/**
 * Where each box goes: linked tables in columns, from what points to what is pointed at, and the rest in a grid below.
 * A link that crosses a column on its way gets a lane between that column's boxes, so it never runs behind one.
 */
function layout(boxes, relations) {
  const uses = relations.filter((r) => r.from !== r.to);
  const linked = new Set(uses.flatMap((r) => [r.from, r.to]));
  const ids = [...boxes.keys()];
  const at = new Map(), lanes = new Map(), layerOf = new Map();
  const depths = [];
  for (const { id, depth } of orderParts(ids.filter((id) => linked.has(id)).map((id) => ({ id, kind: 'data' })), uses)) (depths[depth] ||= []).push({ id, height: boxes.get(id).height, gap: GY, left: [] });
  // a tall layer becomes several columns first, so links get lanes through those too
  const layers = [];
  for (const layer of depths.filter(Boolean)) {
    let tall = Infinity;
    for (const it of layer.sort((a, b) => byText(a.id, b.id))) {
      if (tall + it.height > COLUMN_HEIGHT) { layers.push([]); tall = 0; }
      layers[layers.length - 1].push(it);
      layerOf.set(it.id, layers.length - 1);
      tall += it.height + it.gap;
    }
  }
  const itemOf = new Map(layers.flat().map((it) => [it.id, it]));
  for (const r of uses) {
    const flip = layerOf.get(r.from) > layerOf.get(r.to), [first, last] = flip ? [r.to, r.from] : [r.from, r.to];
    const lane = [];
    let before = itemOf.get(first);
    for (let k = layerOf.get(first) + 1; k < layerOf.get(last); k++) {
      const it = { id: `${r.from}\0${r.cols.join('\0')}\0${r.to}`, height: 2, gap: 14, left: [before] };
      layers[k].push(it);
      lane.push(it);
      before = it;
    }
    if (layerOf.get(first) !== layerOf.get(last)) itemOf.get(last).left.push(before);
    if (lane.length) lanes.set(r, flip ? lane.reverse() : lane);
  }
  let x = PAD, bottom = PAD;
  for (const layer of layers) {
    // beside what each one links to in the columns already placed, so lines cross less
    for (const it of layer) it.pull = it.left.length ? it.left.reduce((sum, o) => sum + o.y + o.height / 2, 0) / it.left.length : Infinity;
    layer.sort((a, b) => (a.pull === b.pull ? byText(a.id, b.id) : a.pull - b.pull));
    let y = PAD;
    for (const it of layer) {
      it.x = x;
      it.y = y;
      if (boxes.has(it.id)) at.set(it.id, { x, y });
      y += it.height + it.gap;
      bottom = Math.max(bottom, y);
    }
    x += TW + GX;
  }
  let width = Math.max(x - GX + PAD, PAD * 2 + TW);
  const alone = ids.filter((id) => !linked.has(id));
  const perRow = Math.max(3, Math.floor((width - PAD * 2 + GX) / (TW + GX)));
  for (let i = 0; i < alone.length; i += perRow) {
    const row = alone.slice(i, i + perRow);
    row.forEach((id, k) => at.set(id, { x: PAD + k * (TW + GX), y: bottom }));
    width = Math.max(width, PAD * 2 + row.length * (TW + GX) - GX);
    bottom += Math.max(...row.map((id) => boxes.get(id).height)) + GY;
  }
  // a table that points at itself loops out past its right side
  return { at, lanes, width: width + 40, height: bottom - GY + PAD };
}

const cardinality = (r) => `${r.one ? 'one' : 'many'} to ${r.optional ? 'zero or one' : 'one'}`;

export function renderErd(graph) {
  const look = partLookup(graph);
  const model = graph.dataModel || { tables: [], relations: [] };
  const nodeOf = new Map((graph.files || []).map((f) => [f.p, f.n]));
  const names = new Map(model.tables.map((t) => [t.id, t.name]));
  const own = model.tables.filter((t) => !t.external);
  // when there are too many, the most linked tables are drawn
  const degree = new Map(model.tables.map((t) => [t.id, 0]));
  for (const r of model.relations) { degree.set(r.from, degree.get(r.from) + 1); degree.set(r.to, degree.get(r.to) + 1); }
  const drawn = [...model.tables].sort((a, b) => degree.get(b.id) - degree.get(a.id) || byText(a.id, b.id)).slice(0, MAX_TABLES).sort((a, b) => byText(a.id, b.id));
  const boxes = new Map(drawn.map((t) => {
    const cols = shownColumns(t), more = t.cols.length - cols.length;
    return [t.id, { t, cols, more, height: HEAD + (cols.length + (more ? 1 : 0)) * ROW + (cols.length ? 8 : 0) }];
  }));
  const relations = model.relations.filter((r) => boxes.has(r.from) && boxes.has(r.to));
  const { at, lanes, width, height } = layout(boxes, relations);

  const rowY = (id, col) => {
    const box = boxes.get(id), i = box.cols.findIndex((c) => c.n === col);
    return at.get(id).y + (i < 0 ? HEAD / 2 : HEAD + 4 + i * ROW + ROW / 2);
  };
  const lines = relations.map((r) => {
    const a = at.get(r.from), b = at.get(r.to), y1 = rowY(r.from, r.cols[0]);
    let y2 = rowY(r.to, r.refs[0]);
    let d;
    if (a.x === b.x) { // the same table, or one above the other: out and back on the right
      if (y1 === y2) y2 = at.get(r.to).y + HEAD / 2;
      const x = a.x + TW, out = x + 52;
      d = `M${x} ${y1} C${out} ${y1} ${out} ${y2} ${x} ${y2}`;
    } else {
      const right = a.x < b.x, x1 = right ? a.x + TW : a.x, x2 = right ? b.x : b.x + TW;
      let px = x1, py = y1;
      const curve = (x, y) => { const mid = (px + x) / 2, part = ` C${mid} ${py} ${mid} ${y} ${x} ${y}`; px = x; py = y; return part; };
      d = `M${x1} ${y1}`;
      for (const { x, y } of lanes.get(r) || []) { d += curve(right ? x : x + TW, y + 1); px = right ? x + TW : x; d += ` H${px}`; }
      d += curve(x2, y2);
    }
    const title = `${names.get(r.from)}.${r.cols.join(', ')} → ${names.get(r.to)}${r.refs.length ? `.${r.refs.join(', ')}` : ''}: ${cardinality(r)}`;
    return `<path class="rel" d="${d}" marker-start="url(#${r.one ? 'one' : 'many'})" marker-end="url(#${r.optional ? 'maybe' : 'one'})"><title>${h(title)}</title></path>`;
  });
  const tables = [...boxes.values()].map(({ t, cols, more, height: tall }) => {
    const { x, y } = at.get(t.id);
    const rows = cols.map((c, i) => {
      const cy = y + HEAD + 4 + i * ROW + 15;
      const badge = c.pk && c.fk ? 'PK FK' : c.pk ? 'PK' : c.fk ? 'FK' : c.u ? 'UQ' : '';
      return `${badge ? `<text class="key" x="${x + 10}" y="${cy}">${badge}</text>` : ''}<text class="col" x="${x + 48}" y="${cy}">${h(clip(c.n, 19))}</text><text class="type" x="${x + TW - 10}" y="${cy}" text-anchor="end">${h(clip(c.t, 14))}${c.nn ? '' : '?'}</text>`;
    });
    if (more) rows.push(`<text class="type" x="${x + 48}" y="${y + HEAD + 4 + cols.length * ROW + 15}">${more} more</text>`);
    const place = t.external ? 'declared outside this code' : `${t.f.split('/').pop()}:${t.l}`;
    const box = `<g class="table${t.external ? ' external' : ''}"><title>${h(t.external ? `${t.name}: declared outside this code` : `${t.name} · ${t.f}:${t.l}`)}</title><rect class="box" x="${x}" y="${y}" width="${TW}" height="${tall}" rx="8"/><path d="M${x + 1} ${y + HEAD} h${TW - 2}" class="rule"/><text class="name" x="${x + 12}" y="${y + 19}">${h(clip(t.name, 30))}</text><text class="sub" x="${x + 12}" y="${y + 35}">${h(clip(place, 40))}</text>${rows.join('')}</g>`;
    const node = t.external ? null : nodeOf.get(t.f);
    return node ? `<a href="index.html#s=${encodeURIComponent(node)}" data-ref="n:${h(node)}" aria-label="${h(`${t.name}: open ${look.nodes.get(node)?.label || node} in the map`)}">${box}</a>` : box;
  });
  const markers = `<defs><marker id="many" viewBox="0 0 14 14" refX="1" refY="7" markerWidth="14" markerHeight="14" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1L12 7L1 13M12 7H1"/></marker><marker id="one" viewBox="0 0 14 14" refX="13" refY="7" markerWidth="14" markerHeight="14" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M6 1V13"/></marker><marker id="maybe" viewBox="0 0 20 14" refX="19" refY="7" markerWidth="20" markerHeight="14" markerUnits="userSpaceOnUse" orient="auto"><circle cx="5" cy="7" r="4"/><path d="M13 1V13"/></marker></defs>`;
  const svg = `<div class="figure-scroll" tabindex="0" role="region" aria-label="Table diagram"><svg class="mini erd" style="width:${width}px" viewBox="0 0 ${width} ${height}" role="group" aria-label="${h(`${plural(boxes.size, 'table')}, ${plural(relations.length, 'relation')}`)}">${markers}${lines.join('')}${tables.join('')}</svg></div>`;

  const capped = (items) => items.slice(0, MAX_LIST).join('') + (items.length > MAX_LIST ? `<li>${items.length - MAX_LIST} more</li>` : '');
  const tableItems = own.map((t) => {
    const node = nodeOf.get(t.f), part = look.nodes.get(node);
    return `<li><b>${h(t.name)}</b> <small>${plural(t.cols.length, 'column')} · ${h(t.from)}${part ? ` · in <a href="index.html#s=${encodeURIComponent(node)}">${h(part.label)}</a>` : ''}</small><br><code>${h(t.f)}:${h(t.l)}</code></li>`;
  });
  const relationItems = model.relations.map((r) => `<li><b>${h(names.get(r.from))}</b>.${h(r.cols.join(', '))} → <b>${h(names.get(r.to))}</b>${r.refs.length ? `.${h(r.refs.join(', '))}` : ''} <small>${cardinality(r)}</small><br><code>${h(r.f)}:${h(r.l)}</code></li>`);

  const name = graph.project?.name || 'Floorplan';
  const summary = graph.project?.summary || '';
  const hidden = model.tables.length - drawn.length, outside = model.tables.length - own.length;
  const stats = `${plural(own.length, 'table')} · ${plural(model.relations.length, 'relation')}${outside ? ` · ${plural(outside, 'outside table')}` : ''}`;
  const body = own.length
    ? `<section class="panel" id="diagram">
<h2>Tables and how they link</h2>
<p class="desc">Each line goes from a foreign key to the table it points at. Each box opens the part of the map that declares the table.</p>
${svg}
<div class="legend" aria-label="Legend"><span>PK primary key</span><span>FK foreign key</span><span>UQ unique</span><span>? can be empty</span><span>fork: many rows</span><span>bar: one row</span><span>circle and bar: zero or one</span>${outside ? '<span>dashed border: declared outside this code</span>' : ''}</div>
${hidden > 0 ? `<p class="desc">${plural(hidden, 'more table is', 'more tables are')} not drawn (the diagram shows the ${MAX_TABLES} with the most links).</p>` : ''}
</section>
<section class="panel" id="relations">
<h2>Relations</h2>
${relationItems.length ? `<ul class="list">${capped(relationItems)}</ul>` : '<p class="desc">No foreign keys found.</p>'}
</section>
<section class="panel" id="tables">
<h2>Tables</h2>
<ul class="list">${capped(tableItems)}</ul>
</section>`
    : `<section class="panel" id="diagram">
<h2>No data model found</h2>
<p class="desc">${graph.meta?.blueprint ? 'This map is a plan, so there is no schema to read yet.' : 'No file on this map declares a database table that Floorplan can read. It reads SQL files (schemas and migrations, Supabase included) and Prisma, Drizzle, TypeORM, SQLAlchemy and Django models.'}</p>
</section>`;
  const html = `<!doctype html>
<html lang="en" data-style="signal" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(name)} · ERD</title>
<style>${CSS}${ERD_CSS}</style>
</head>
<body>
<div class="wrap">
<div class="tools">
<select id="style" aria-label="Visual style"><option value="signal">Signal</option><option value="classic">Classic</option></select>
<button type="button" id="theme" aria-label="Light or dark" title="Light or dark">${ICONS.theme}</button>
<button type="button" id="print" aria-label="Print or save as PDF" title="Print or save as PDF">${ICONS.print}</button>
</div>
<header class="lead">
<p class="kicker">ERD</p>
<h1>${h(name)}</h1>
${summary ? `<p class="verdict">${h(summary)}</p>` : ''}
${own.length ? `<p class="desc">${h(stats)}</p>` : ''}
</header>
<main>
${body}
</main>
</div>
<script>${scriptCode(DIAGRAM_JS)}</script>
</body>
</html>
`;
  return withPolicy(html, 'export');
}
