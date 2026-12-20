// The Explainer: one offline page that says what the app does, then walks through it question by question, each
// with numbered steps beside a small diagram and source excerpts read from the current commit.
// usage: node build.mjs [root] --explainer [--language en|fr|es|de|ja|zh] [--json]   (reads the map's graph.json)
import fs from 'node:fs';
import path from 'node:path';
import { mapDir, keepOutOfGit, readJsonFile, printJson, NEVER_QUOTE } from './common.mjs';
import { fileAt, headOf } from './diff.mjs';
import { maskSecrets } from './health.mjs';
import { resolveLanguage, translator } from './i18n.mjs';
import { orderParts } from './tour.mjs';
import { scriptCode, withPolicy } from '../../assets/page-safety.mjs';

const MAX_PANELS = 12, MAX_PARTS = 12, EXCERPT_LINES = 14;

const visible = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, (c) => `[U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}]`);
export const h = (s) => visible(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const clip = (s, n) => { const c = Array.from(visible(s)); return c.length <= n ? c.join('') : c.slice(0, n - 1).join('') + '…'; };

export function partLookup(graph) {
  const nodes = new Map((graph.nodes || []).map((n) => [n.id, n]));
  const top = (id) => {
    const seen = new Set();
    let n = nodes.get(id);
    while (n?.parent && nodes.has(n.parent) && !seen.has(n.id)) { seen.add(n.id); n = nodes.get(n.parent); }
    return n?.id ?? null;
  };
  const owner = new Map((graph.files || []).map((f) => [f.p, top(f.n)]));
  const fileOf = (ref) => {
    if (ref.startsWith('f:')) return { path: ref.slice(2), line: 1 };
    if (ref.startsWith('r:')) { const r = graph.routes?.[+ref.slice(2)]; return r ? { path: r.f, line: r.l || 1 } : null; }
    if (ref.startsWith('s:')) {
      const at = ref.lastIndexOf('#'), p = ref.slice(2, at);
      const sym = (graph.files || []).find((f) => f.p === p)?.s?.[+ref.slice(at + 1)];
      return { path: p, line: sym?.[2] || 1 };
    }
    return null;
  };
  const partOf = (ref) => (ref.startsWith('n:') ? top(ref.slice(2)) : owner.get(fileOf(ref)?.path) || null);
  return { nodes, top, owner, fileOf, partOf };
}

/** The questions the page answers: the business flows if the map has domains, else its flows, else its tour. */
export function panelsOf(graph) {
  const out = [];
  for (const d of graph.domains || []) for (const f of d.flows || []) out.push({ eyebrow: d.title, title: f.title, description: f.description || d.description || '', steps: f.steps || [] });
  if (!out.length) for (const f of graph.flows || []) out.push({ eyebrow: '', title: f.title, description: f.description || '', steps: f.steps || [] });
  if (!out.length) {
    const tour = (graph.tour?.length >= 2 ? graph.tour : graph.autoTour) || [];
    if (tour.length) out.push({ eyebrow: '', title: null, description: '', steps: tour });
  }
  return out.filter((p) => p.steps.length).slice(0, MAX_PANELS);
}

function diagram(graph, look, involved, t) {
  const all = (graph.nodes || []).filter((n) => !n.parent && n.id !== 'unassigned');
  const shown = [...all].sort((a, b) => involved.has(b.id) - involved.has(a.id) || (a.id < b.id ? -1 : 1)).slice(0, MAX_PARTS);
  if (!shown.length) return '';
  const ids = new Set(shown.map((n) => n.id));
  const edges = new Map();
  for (const l of graph.links || []) {
    if (!['import', 'http'].includes(l.k)) continue;
    const from = look.partOf(l.a), to = look.partOf(l.b);
    if (from !== to && ids.has(from) && ids.has(to)) edges.set(`${from}\0${to}`, { from, to });
  }
  const columns = [];
  for (const { id, depth } of orderParts(shown, [...edges.values()])) (columns[Math.min(depth, 3)] ||= []).push(shown.find((n) => n.id === id));
  const cols = columns.filter(Boolean);
  const CW = 156, CH = 46, GX = 42, GY = 18, PAD = 10;
  const W = PAD * 2 + cols.length * CW + (cols.length - 1) * GX;
  const H = PAD * 2 + Math.max(...cols.map((c) => c.length)) * (CH + GY) - GY;
  const at = new Map();
  cols.forEach((col, x) => col.forEach((n, y) => at.set(n.id, { x: PAD + x * (CW + GX), y: PAD + y * (CH + GY) })));
  const paths = [...edges.values()].map(({ from, to }) => {
    const p = at.get(from), q = at.get(to);
    const y1 = p.y + CH / 2, y2 = q.y + CH / 2;
    if (p.x < q.x) { const x1 = p.x + CW, m = (x1 + q.x) / 2; return `<path class="edge" d="M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${q.x} ${y2}"/>`; }
    const x = p.x + CW, b = x + GX * 0.6;
    return `<path class="edge" d="M${x} ${y1} C${b} ${y1} ${b} ${y2} ${q.x + CW} ${y2}"/>`;
  });
  const cards = shown.map((n) => { const { x, y } = at.get(n.id); return `<g class="part" data-part="${h(n.id)}"><rect x="${x}" y="${y}" width="${CW}" height="${CH}"/><text x="${x + CW / 2}" y="${y + CH / 2 + 4}" text-anchor="middle">${h(clip(n.label, 20))}</text></g>`; });
  return `<svg class="mini" viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(t('Diagram of the parts involved'))}">${paths.join('')}${cards.join('')}</svg>`;
}

function sourceCard(root, graph, look, ref, t, cache) {
  const where = look.fileOf(ref);
  if (!where || NEVER_QUOTE.test(where.path) || graph.meta?.blueprint) return '';
  const file = (graph.files || []).find((f) => f.p === where.path);
  // code only, as the scan classified it: a settings file can hold unquoted credentials
  const info = cache.scan.get(where.path);
  if (!file || file.tooLarge || info?.category !== 'code') return '';
  // each repository of the map is pinned to its own commit
  const repos = [...(graph.meta?.repos || [])].sort((a, b) => (b.path || '').length - (a.path || '').length);
  const repo = repos.find((r) => !r.path || r.path === '.' || where.path.startsWith(r.path + '/'));
  if (!repo) return '';
  const dir = path.resolve(root, repo.path || '.');
  const inside = !repo.path || repo.path === '.' ? where.path : where.path.slice(repo.path.length + 1);
  // the commit the map was scanned at: its routes, symbols and line numbers belong to that one
  const scanned = /^[0-9a-f]{40,64}$/.test(repo.head || '') ? repo.head : null;
  if (!cache.heads.has(dir)) cache.heads.set(dir, scanned || headOf(dir));
  const sha = cache.heads.get(dir);
  if (!sha) return '';
  const key = `${dir}\0${inside}`;
  if (!cache.files.has(key)) {
    const raw = fileAt(dir, sha, inside);
    cache.files.set(key, raw == null || raw.includes('\0') ? null : maskSecrets(raw.replace(/\r\n?/g, '\n'), info).split('\n'));
  }
  const lines = cache.files.get(key);
  if (!lines) return '';
  const from = Math.max(1, Math.min(where.line, lines.length));
  const body = lines.slice(from - 1, from - 1 + EXCERPT_LINES);
  while (body.length && !body[body.length - 1].trim()) body.pop();
  if (!body.length) return '';
  const to = from + body.length - 1;
  return `<figure class="source" data-commit="${h(sha)}"><figcaption><span>${h(t('Source'))}</span> <code>${h(where.path)}@${h(sha.slice(0, 7))}:L${from}–${to}</code></figcaption><pre><code>${body.map((l) => h(clip(l, 240))).join('\n')}</code></pre></figure>`;
}

export const ICONS = {
  theme: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/></svg>',
  print: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4V8h16v9h-3"/><path d="M7 14h10v7H7z"/></svg>',
};

export const CSS = `
:root { color-scheme: light; --bg: #f3f3f1; --card: #fff; --text: #161616; --dim: #595959; --hair: #dcdcd8; --accent: #1f5fd6; --accent-bg: #e4ecfb; --radius: 16px; --font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; --grid: none; }
:root[data-theme="dark"] { color-scheme: dark; --bg: #0f0f0f; --card: #1a1a1a; --text: #ececec; --dim: #b4b4b4; --hair: #333; --accent: #7aa7ff; --accent-bg: #1d2b47; }
:root[data-style="blueprint"] { --radius: 5px; --grid: linear-gradient(color-mix(in srgb, var(--accent) 9%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--accent) 9%, transparent) 1px, transparent 1px); }
:root[data-style="editorial"] { --radius: 3px; --font: "Iowan Old Style", "Palatino Linotype", Georgia, serif; }
:root[data-style="signal"] { --radius: 12px; --hair: color-mix(in srgb, var(--accent) 32%, transparent); --grid: radial-gradient(color-mix(in srgb, var(--accent) 22%, transparent) 1px, transparent 1px); }
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } * { transition: none !important; } }
body { margin: 0; background: var(--bg) var(--grid); background-size: 26px 26px; color: var(--text); font: 16px/1.6 var(--font); }
.wrap { max-width: 1180px; margin: 0 auto; padding: 24px 20px 80px; }
.tools { display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
.tools select, .tools button { height: 38px; border-radius: 999px; border: 1px solid var(--hair); background: var(--card); color: var(--text); font: inherit; font-size: 14px; cursor: pointer; transition: border-color .15s, background .15s; }
.tools select { padding: 0 12px; }
.tools button { width: 38px; display: grid; place-items: center; padding: 0; }
.tools select:hover, .tools button:hover { border-color: var(--accent); background: var(--accent-bg); }
.tools svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.lead { padding: 28px 0 8px; }
.lead .kicker, .eyebrow { margin: 0; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.lead h1 { margin: 6px 0 10px; font-size: clamp(28px, 5vw, 46px); line-height: 1.1; text-wrap: balance; }
.lead .verdict { margin: 0; font-size: clamp(17px, 2vw, 21px); max-width: 68ch; text-wrap: pretty; }
.toc { display: flex; flex-wrap: wrap; gap: 8px; margin: 20px 0 0; padding: 0; list-style: none; }
.toc a { display: block; padding: 7px 14px; border-radius: 999px; border: 1px solid var(--hair); background: var(--card); color: var(--text); text-decoration: none; font-size: 14px; transition: border-color .15s, background .15s; }
.toc a:hover { border-color: var(--accent); background: var(--accent-bg); }
.panel { margin-top: 28px; padding: 22px; background: var(--card); border: 1px solid var(--hair); border-radius: var(--radius); scroll-margin-top: 12px; }
.panel h2 { margin: 4px 0 6px; font-size: 23px; line-height: 1.25; text-wrap: balance; }
.panel .desc { margin: 0; color: var(--dim); max-width: 75ch; }
.guided { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; margin-top: 18px; }
.figure { position: sticky; top: 16px; align-self: start; padding: 12px; border: 1px solid var(--hair); border-radius: var(--radius); background: var(--bg); }
.mini { display: block; width: 100%; height: auto; max-height: 70vh; }
.mini .edge { fill: none; stroke: var(--dim); stroke-opacity: .45; stroke-width: 1.2; }
.mini rect { fill: var(--card); stroke: var(--hair); rx: calc(var(--radius) * .6); transition: fill .2s, stroke .2s; }
.mini text { fill: var(--text); font: 600 12px var(--font); }
.mini .part { cursor: pointer; }
.mini .part:hover rect { stroke: var(--accent); }
.mini .part.on rect { fill: var(--accent-bg); stroke: var(--accent); stroke-width: 2; }
.steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; min-width: 0; }
.step { border: 1px solid var(--hair); border-radius: var(--radius); padding: 12px 14px; min-width: 0; transition: border-color .15s, background .15s; }
.step.on { border-color: var(--accent); }
.step > button { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 10px; width: 100%; cursor: pointer; border-radius: 8px; }
.step > button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.step > button:hover .num { background: var(--accent); color: var(--card); }
.num { width: 30px; height: 30px; border-radius: 999px; display: grid; place-items: center; background: var(--accent-bg); font-weight: 600; font-size: 14px; transition: background .15s, color .15s; }
.step.on .num { background: var(--accent); color: var(--card); }
.step b { display: block; overflow-wrap: anywhere; }
.step small { display: block; color: var(--dim); font-size: 14px; line-height: 1.5; overflow-wrap: anywhere; }
.source { margin: 10px 0 0 40px; border: 1px solid var(--hair); border-radius: calc(var(--radius) * .6); background: var(--bg); min-width: 0; }
.source figcaption { padding: 6px 10px; font-size: 12px; color: var(--dim); border-bottom: 1px solid var(--hair); overflow-wrap: anywhere; }
.source pre { margin: 0; padding: 10px; overflow-x: auto; font: 12px/1.55 ui-monospace, "Cascadia Code", Menlo, Consolas, monospace; }
@media (max-width: 820px) {
  .wrap { padding: 16px 12px 60px; }
  .panel { padding: 16px; }
  .guided { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .figure { top: 8px; z-index: 1; }
  .mini { max-height: 30vh; }
  .source { margin-left: 0; }
}
@media print {
  :root, :root[data-theme="dark"] { color-scheme: light; --bg: #fff; --card: #fff; --text: #111; --dim: #444; --hair: #ccc; --accent: #1f5fd6; --accent-bg: #e4ecfb; --grid: none; }
  .tools, .toc { display: none !important; }
  .wrap { max-width: none; padding: 0; }
  .panel { break-before: page; margin-top: 0; border: 0; padding: 0; }
  .guided { display: block; }
  .figure { position: static; margin-bottom: 14px; break-inside: avoid; }
  .mini { max-height: 90mm; }
  .step, .source { break-inside: avoid; }
  .step { margin-bottom: 10px; }
  .source pre { white-space: pre-wrap; overflow: visible; }
}
`;

export const JS = `
(() => {
  const root = document.documentElement;
  const get = (k) => { try { return localStorage.getItem('floorplan:explainer-' + k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem('floorplan:explainer-' + k, v); } catch {} };
  const styles = ['classic', 'blueprint', 'editorial', 'signal'];
  const select = document.getElementById('style');
  const style = styles.includes(get('style')) ? get('style') : 'classic';
  root.dataset.style = style; select.value = style;
  select.addEventListener('change', () => { root.dataset.style = select.value; set('style', select.value); });
  const saved = get('theme');
  root.dataset.theme = saved === 'light' || saved === 'dark' ? saved : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.getElementById('theme').addEventListener('click', () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; set('theme', root.dataset.theme); });
  document.getElementById('print').addEventListener('click', () => print());
  const visibleNow = new Map();
  for (const panel of document.querySelectorAll('.panel')) {
    const steps = [...panel.querySelectorAll('.step')];
    let held = 0;
    const show = (step) => {
      for (const s of steps) { s.classList.toggle('on', s === step); s.querySelector('button').toggleAttribute('aria-current', s === step); }
      for (const g of panel.querySelectorAll('.mini .part')) g.classList.toggle('on', g.dataset.part === step.dataset.part);
    };
    for (const step of steps) {
      step.querySelector('button').addEventListener('click', () => { held = Date.now() + 900; show(step); });
      visibleNow.set(step, { show, held: () => Date.now() < held });
    }
    panel.querySelector('.mini')?.addEventListener('click', (ev) => {
      const g = ev.target.closest('.part');
      const step = g && steps.find((s) => s.dataset.part === g.dataset.part);
      if (!step) return;
      held = Date.now() + 900; show(step);
      step.scrollIntoView({ block: 'center' });
    });
    if (steps.length) show(steps[0]);
  }
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const it = visibleNow.get(e.target);
        if (e.isIntersecting && it && !it.held()) it.show(e.target);
      }
    }, { rootMargin: '-45% 0px -50% 0px' });
    for (const step of visibleNow.keys()) io.observe(step);
  }
})();
`;

/** The whole page, as text. `root` is where the map's repositories are, for the source excerpts. */
export function renderExplainer(graph, root, lang, outDir = mapDir(root)) {
  const t = translator(lang);
  const look = partLookup(graph);
  let scanFiles = [];
  try { scanFiles = readJsonFile(path.join(outDir, '.cache', 'scan.json')).files || []; } catch {}
  const cache = { heads: new Map(), files: new Map(), scan: new Map(scanFiles.map((f) => [f.path, f])) };
  const nameOf = (ref) => {
    if (ref === 'root') return graph.project?.name || '';
    if (ref.startsWith('n:')) return look.nodes.get(ref.slice(2))?.label || ref.slice(2);
    if (ref.startsWith('r:')) { const r = graph.routes?.[+ref.slice(2)]; return r ? `${r.m} ${r.p}` : ref; }
    return look.fileOf(ref)?.path || ref;
  };
  const panels = panelsOf(graph).map((p, i) => ({ ...p, id: `q${i + 1}`, title: p.title || t('How it works') }));
  const body = panels.map((p) => {
    const parts = p.steps.map((s) => look.partOf(s.ref));
    const svg = diagram(graph, look, new Set(parts.filter(Boolean)), t);
    const steps = p.steps.map((s, i) => `<li class="step" data-part="${h(parts[i] || '')}"><button type="button"><span class="num">${i + 1}</span><span><b>${h(s.title || nameOf(s.ref))}</b>${s.note ? `<small>${h(s.note)}</small>` : ''}</span></button>${sourceCard(root, graph, look, s.ref, t, cache)}</li>`).join('\n');
    return `<section class="panel" id="${p.id}">${p.eyebrow ? `<p class="eyebrow">${h(p.eyebrow)}</p>` : ''}<h2>${h(p.title)}</h2>${p.description ? `<p class="desc">${h(p.description)}</p>` : ''}
<div class="guided">${svg ? `<div class="figure">${svg}</div>` : ''}<ol class="steps">
${steps}
</ol></div></section>`;
  }).join('\n');
  const name = graph.project?.name || 'Floorplan';
  const summary = graph.project?.summary || graph.project?.description || '';
  const option = (id, label) => `<option value="${id}">${h(t(label))}</option>`;
  const html = `<!doctype html>
<html lang="${h(lang)}" data-style="classic" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(name)}</title>
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<div class="tools">
<select id="style" aria-label="${h(t('Visual style'))}">${option('classic', 'Classic')}${option('blueprint', 'Blueprint')}${option('editorial', 'Editorial')}${option('signal', 'Signal')}</select>
<button type="button" id="theme" aria-label="${h(t('Light or dark'))}" title="${h(t('Light or dark'))}">${ICONS.theme}</button>
<button type="button" id="print" aria-label="${h(t('Print or save as PDF'))}" title="${h(t('Print or save as PDF'))}">${ICONS.print}</button>
</div>
<header class="lead">
<p class="kicker">${h(t('In short'))}</p>
<h1>${h(name)}</h1>
${summary ? `<p class="verdict">${h(summary)}</p>` : ''}
${panels.length ? `<ul class="toc">${panels.map((p) => `<li><a href="#${p.id}">${h(p.title)}</a></li>`).join('')}</ul>` : ''}
</header>
<main>
${body}
</main>
</div>
<script>${scriptCode(JS)}</script>
</body>
</html>
`;
  return withPolicy(html, 'export');
}

export async function runExplainer(args) {
  const root = path.resolve(args._[0] || '.');
  const outDir = path.resolve(args.out || mapDir(root));
  const fail = async (message) => {
    if (args.json) await printJson({ ok: false, errors: [message] }, 1);
    console.error(`✗ ${message}`);
    process.exit(1);
  };
  const language = resolveLanguage(args.language, outDir);
  if (language.error) await fail(language.error);
  let graph;
  try { graph = readJsonFile(path.join(outDir, 'graph.json')); } catch { await fail(`there is no ${path.relative(root, path.join(outDir, 'graph.json')).replace(/\\/g, '/')} here yet: make the map first`); }
  const html = renderExplainer(graph, root, args.language === undefined && !fs.existsSync(path.join(outDir, 'config.json')) && graph.meta?.language ? graph.meta.language : language.lang, outDir);
  keepOutOfGit(outDir);
  language.save();
  const file = path.join(outDir, 'explainer.html');
  fs.writeFileSync(file, html);
  const rel = path.relative(root, file).replace(/\\/g, '/');
  if (args.json) await printJson({ ok: true, panels: panelsOf(graph).length, wrote: [rel] });
  else console.log(`✓ wrote ${rel}`);
}
