// The plan and the real app, one map seen through two lenses (the viewer's "two lenses"). This adds what drives them:
// the Blueprint / Real app switch, a section in the details panel saying where a part stands, and the Progress list,
// which sits beside the map and points at it. Only maps with a plan behind them get any of it (graph.gap, from
// scripts/lib/plan-gap.mjs). It says what exists, never that it works.
(() => {
  const SC = window.Floorplan;
  const gap = SC && SC.gap;
  if (!gap || !gap.files?.planned) return;
  const { h, hk } = SC;
  const tr = window.FloorplanI18n?.t || ((s) => s);
  const t = (s, v = {}) => tr(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
  const A = SC.agent || { name: 'Claude', app: 'Claude Code' };
  const WORDS = SC.gapWords, icon = SC.gapIcon;
  const F = gap.files, E = gap.endpoints, X = gap.extra;
  const there = F.planned - F.missing;

  const style = document.createElement('style');
  style.textContent = `
#gap-toggle { display: flex; margin: 0; padding: 3px; min-width: 0; border: 1px solid var(--hair); border-radius: 999px; background: rgba(var(--ink), .04); }
#gap-toggle legend { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
#gap-toggle label { position: relative; display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 999px; font-size: 12.5px; white-space: nowrap; color: var(--text-2); cursor: pointer; user-select: none; transition: background .15s var(--ease), color .15s var(--ease); }
#gap-toggle label:hover { color: var(--text); background: rgba(var(--ink), .06); }
#gap-toggle label:has(input:checked) { color: var(--text); background: rgba(var(--ink), .11); }
#gap-toggle label:has(input:focus-visible) { outline: 2px solid var(--k-http); outline-offset: 1px; }
#gap-toggle input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
#gap-toggle .i { width: 15px; height: 15px; flex: none; }
@media (max-width: 1280px) { #gap-toggle label span { display: none; } #gap-toggle label { padding: 6px 8px; } }
/* with the Structural / Domain switch there too, that one gives up its words so the project name keeps its place */
@media (max-width: 1600px) { header:has(#gap-toggle) #view-toggle label span { display: none; } header:has(#gap-toggle) #view-toggle label { padding: 6px 8px; } }
#pg-chip { position: absolute; left: 16px; bottom: 84px; z-index: 3; min-height: 36px; display: inline-flex; align-items: center; gap: 8px; padding: 0 14px 0 10px; border: 0; border-radius: 999px; font: inherit; font-size: 12.5px; color: var(--text); cursor: pointer; }
#pg-chip:hover { background: color-mix(in srgb, var(--surface) 88%, rgb(var(--ink))); }
#pg-chip:focus-visible, #progress :focus-visible { outline: 2px solid var(--k-http); outline-offset: 2px; }
#pg-chip svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
#pg-chip small { font-size: inherit; color: var(--text-2); }
#progress { position: absolute; left: 16px; top: calc(var(--hh, 64px) + 8px); bottom: 68px; width: min(380px, calc(100vw - 32px)); z-index: 5; display: flex; flex-direction: column; border-radius: var(--r-panel, 20px); overflow: hidden; background: var(--menu-solid, var(--surface)); }
#progress[hidden], #progress [hidden], #pg-note[hidden], #pg-chip[hidden] { display: none; }
.pg-head { flex: none; padding: 14px 16px 12px; border-bottom: 1px solid var(--hair); }
.pg-title { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.pg-title h2 { margin: 0; font-size: 16px; font-weight: 600; color: var(--text); }
.pg-title .btn { width: 36px; padding: 0; justify-content: center; }
.pg-d { margin: 4px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--text-2); }
.pg-sum { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 10px 0 0; padding: 0; list-style: none; }
.pg-sum li { padding: 8px 10px; border-radius: 12px; background: rgba(var(--ink), .05); font-size: 11.5px; line-height: 1.35; color: var(--text-2); }
.pg-sum b { display: block; font-size: 15px; font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; }
#progress progress { display: block; width: 100%; height: 5px; margin-top: 6px; accent-color: var(--k-data); }
.pg-warn { margin: 10px 0 0; padding: 9px 11px; border-radius: 12px; background: var(--warn-bg); color: var(--warn-text); font-size: 12.5px; line-height: 1.5; }
.pg-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 0; }
.pg-chips button { min-height: 32px; display: inline-flex; align-items: center; gap: 5px; padding: 0 11px 0 8px; border: 1px solid var(--hair); border-radius: 999px; background: none; font: inherit; font-size: 12px; color: var(--text-2); cursor: pointer; transition: background .15s var(--ease), color .15s var(--ease); }
.pg-chips button:hover { color: var(--text); background: rgba(var(--ink), .06); }
.pg-chips button[aria-pressed="true"] { color: var(--text); border-color: var(--text-3); background: rgba(var(--ink), .11); }
.pg-chips svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.pg-only { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; margin: 8px 0 0; font-size: 12.5px; color: var(--text); cursor: pointer; }
.pg-only input { width: 16px; height: 16px; margin: 0; accent-color: var(--k-http); }
.pg-body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 4px 16px 16px; }
.pg-part { padding: 14px 0 4px; }
.pg-part + .pg-part { border-top: 1px solid var(--hair); }
.pg-part h3 { margin: 0; font-size: 14px; font-weight: 600; color: var(--text); }
.pg-part h4 { margin: 10px 0 0; font-size: 12.5px; font-weight: 600; color: var(--text-2); }
.pg-n { margin: 2px 0 0; font-size: 12px; color: var(--text-2); font-variant-numeric: tabular-nums; }
.pg-part .btn { margin: 8px 0 2px; }
.pg-list { margin: 6px 0 0; padding: 0; list-style: none; }
.pg-row { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 9px; align-items: start; width: 100%; padding: 7px 6px; border: 0; border-radius: 10px; background: none; color: var(--text); font: inherit; font-size: 12.5px; line-height: 1.4; text-align: left; }
button.pg-row { cursor: pointer; transition: background .15s var(--ease); }
button.pg-row:hover { background: rgba(var(--ink), .06); }
.pg-row svg { width: 16px; height: 16px; margin-top: 1px; fill: none; stroke: var(--text-3); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.pg-row.built svg, .pg-row.moved svg { stroke: var(--k-data); }
.pg-row.partial svg { stroke: var(--k-queue); }
.pg-row b { font-weight: 550; overflow-wrap: anywhere; }
.pg-row code { display: block; margin-top: 1px; font-size: 11px; color: var(--text-2); overflow-wrap: anywhere; }
.pg-row .pg-s { display: block; font-size: 11.5px; color: var(--text-2); }
.pg-row .pg-open { display: block; margin-top: 2px; font-size: 11.5px; color: var(--warn-text); }
.pg-eps { margin: 0; padding: 0 0 0 20px; list-style: none; }
#pg-note { position: absolute; left: 50%; transform: translateX(-50%); top: calc(var(--hh, 64px) + 10px); z-index: 2; max-width: min(520px, calc(100vw - 32px)); padding: 10px 16px; border-radius: 16px; font-size: 13px; line-height: 1.5; color: var(--text); text-align: center; }
body:not(.no-panel) #pg-note { left: calc((100% - var(--pw, 0px)) / 2); max-width: calc(100% - var(--pw, 0px) - 32px); }
.gs-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.gs dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; margin: 10px 0 0; font-size: 12.5px; }
.gs dt { color: var(--text-3); }
.gs dd { margin: 0; color: var(--text); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.gs dd.mono { font-family: var(--mono); font-size: 11.5px; }
.gs small { display: block; margin-top: 6px; font-size: 12px; color: var(--text-3); }
@media (pointer: coarse), (max-width: 999px) { #pg-chip, .pg-chips button, .pg-only, .pg-row { min-height: 44px; } .pg-title .btn { width: 44px; height: 44px; } }
@media (max-width: 999px) { #pg-chip { bottom: 84px; } #progress { bottom: 76px; } }
@media (max-width: 700px) {
  #pg-chip { left: 8px; bottom: 76px; }
  body:not(.no-panel) #pg-chip { display: none; }
  #progress { left: 8px; right: 8px; bottom: 8px; top: auto; width: auto; height: min(62vh, 560px); z-index: 12; }
  body:not(.no-panel) #pg-note { left: 50%; max-width: calc(100vw - 32px); }
}
/* no room for a fixed heading: the whole list scrolls */
@media (max-width: 700px), (max-height: 760px) { #progress { display: block; overflow: auto; } .pg-body { overflow: visible; } .pg-title { position: sticky; top: 0; margin: -14px -16px 0; padding: 10px 16px; background: inherit; z-index: 1; } #progress { background: var(--menu-solid, var(--surface)); } .pg-title { background: var(--menu-solid, var(--surface)); } }
@media (prefers-reduced-motion: reduce) { #gap-toggle label, button.pg-row, .pg-chips button, .node.gap-dim { transition: none; } }
`;
  document.head.appendChild(style);

  // ---------- the switch ----------
  const toggle = document.createElement('fieldset');
  toggle.id = 'gap-toggle';
  toggle.innerHTML = `<legend>${h(t('Blueprint or real app'))}</legend>` + [
    ['plan', 'Blueprint', '<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 3"/><path d="M9 9h6M9 13h4"/>'],
    ['code', 'Real app', '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>'],
  ].map(([id, name, d]) => `<label title="${h(t(name))}"><input type="radio" name="floorplan-gap" value="${id}" aria-label="${h(t(name))}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg><span>${h(t(name))}</span></label>`).join('');
  const host = document.querySelector('header .hr');
  host.insertBefore(toggle, host.firstChild);
  toggle.addEventListener('change', (ev) => SC.setLens(ev.target.value));

  // ---------- requests to build ----------
  const label = (id) => SC.graph.nodes.find((n) => n.id === id)?.label || t('Unassigned');
  /** A request to build only what a part still lacks. For the agent, so it stays in English. */
  function request(part) {
    const missing = part.files.filter((f) => f.s === 'missing'), partial = part.files.filter((f) => f.s === 'partial');
    const ep = (e) => `  - ${e.m} ${e.p}${e.name ? `: ${e.name}` : ''}${e.who || e.access ? ` (for: ${e.who || e.access})` : ' (who may use it isn’t decided: ask me)'}`;
    const eps = (f) => (f.eps || []).filter((e) => e.s === 'missing').map(ep);
    const moved = part.files.filter((f) => f.at);
    return [
      `Build what's still missing from "${label(part.id)}" in the ${SC.graph.project.name} plan (floorplan/plan.json${gap.source ? `, from ${gap.source}` : ''}).`,
      ...(missing.length ? ['', 'Files that don’t exist yet:', ...missing.flatMap((f) => [`- ${f.p}: ${f.name || 'unnamed'}${f.d ? `. ${f.d}` : ''}`, ...eps(f)])] : []),
      ...(partial.length ? ['', 'Files that exist without all their endpoints:', ...partial.flatMap((f) => [`- ${f.at || f.p}`, ...eps(f)])] : []),
      ...(moved.length ? ['', 'Already built, in another place than planned (use these, don’t build them again):', ...moved.map((f) => `- ${f.p} is now ${f.at}`)] : []),
      '', 'First read these parts of plan.json and the code around them. This list compares names only, so check that something isn’t already done under another name, and tell me if it is. If the plan looks wrong, tell me before changing it. When it’s done, run it or its tests, then update the floorplan.',
    ].join('\n');
  }

  /** The request for a part (or one file): the whole of it when nothing is there yet, else only what it lacks. */
  function requestFor(item, parts) {
    const whole = SC.gapOf(item)?.s === 'missing' && window.FloorplanBuildPrompt;
    return whole ? SC.onSide('plan', () => whole(item)) : parts.map(request).join('\n\n');
  }
  function showRequest(item, parts) {
    const text = requestFor(item, parts);
    SC.modal({
      title: t('Request to build what’s missing'),
      html: `<p class="hc-hint">Nothing is built from here. Copy this request and paste it into <b>${h(A.app)}</b>, opened in your project folder.</p><pre>${h(text)}</pre>`,
      actions: [{ label: 'Copy prompt', primary: true, icon: 'copy', onClick: () => { SC.copy(text).then((ok) => { if (ok) SC.toast(`Copied. Paste it into ${A.app}.`); }); } }],
    });
  }
  const buildButton = (attrs) => `<button type="button" class="btn soft" ${attrs} title="${h(t('Prepares a request to copy. It doesn’t build anything itself.'))}">${SC.iconI('copy')}${h(t('Request what’s missing'))}</button>`;

  // ---------- where a part stands, in the details panel ----------
  const up = new Map(SC.graph.nodes.map((n) => [n.id, n.parent]));
  const under = (id, top) => { for (let n = id; n; n = up.get(n)) if (n === top) return true; return false; };
  const lacks = (f) => f.s === 'missing' || f.s === 'partial';
  /** The plan's rows inside an item, as parts holding only those files. */
  function partsOf(item) {
    if (item.startsWith('n:')) return gap.parts.filter((p) => under(p.id, item.slice(2)));
    const ids = item.startsWith('d:') ? new Set(SC.graph.files.filter((f) => SC.chain('f:' + f.p).includes(item)).map((f) => 'f:' + f.p)) : new Set([item.startsWith('r:') ? SC.gapOf(item)?.file : item]);
    return gap.parts.map((p) => ({ ...p, files: p.files.filter((f) => ids.has(f.ref)) })).filter((p) => p.files.length);
  }
  const of = (n, total) => h(t('{n} of {total}', { n, total }));
  const badge = (s, words = t(WORDS[s])) => `<span class="gap-b ${s}">${icon(s)}${h(words)}</span>`;
  const openNote = `<p class="pg-warn">${h(t('The plan keeps this for some people, but it looks open to anyone.'))}</p>`;
  SC.addPanelSection('item', (item) => {
    const g = typeof item === 'string' && SC.gapOf(item);
    if (!g?.s) return '';
    const parts = partsOf(item), many = /^[nd]:/.test(item), file = item.startsWith('f:');
    const rows = [];
    if (many) {
      if (g.files.planned) rows.push(['Planned files that exist', of(g.files.there, g.files.planned)]);
      if (g.eps.planned) rows.push(['Planned endpoints that exist', of(g.eps.there, g.eps.planned)]);
      if (g.files.moved) rows.push(['In another place', String(g.files.moved)]);
      if (g.extra) rows.push(['Files not in the plan', String(g.extra)]);
    } else if (file) {
      if (g.s !== 'extra') rows.push(['Planned as', h(g.p), 'mono']);
      if (g.s !== 'missing') rows.push(['Now in', h(g.at || g.p), 'mono']);
    } else if (g.at) rows.push(['Now in', h(g.at), 'mono']);
    const eps = file && g.eps?.length ? `<ul class="pg-list">${g.eps.map((e) => endpoint(e, false)).join('')}</ul>` : '';
    const open = many ? (g.open ? `<p class="pg-warn">${h(t('Endpoints the plan keeps for some people that look open to anyone: {n}.', { n: g.open }))}</p>` : '') : g.open || (g.eps || []).some((e) => e.open) ? openNote : '';
    const wants = !SC.exported && !(item.startsWith('r:') && g.s !== 'missing') && parts.some((p) => p.files.some(lacks));
    return {
      top: true,
      html: `<div class="sec gs"><h3>${h(t('Plan and real app'))}</h3><div class="gs-row">${badge(g.s)}</div>${open}
        ${rows.length ? `<dl>${rows.map(([k, v, cls]) => `<dt>${h(t(k))}</dt><dd${cls ? ` class="${cls}"` : ''}>${v}</dd>`).join('')}</dl>` : ''}${eps}
        ${wants ? `<div class="gs-row">${buildButton('data-gs-build')}</div><small>${h(t('Prepares a request to copy. It doesn’t build anything itself.'))}</small>` : ''}</div>`,
      bind: (el) => {
        el.querySelector('[data-gs-build]')?.addEventListener('click', (ev) => { ev.stopPropagation(); showRequest(item, parts.filter((p) => p.files.some(lacks))); });
        for (const b of el.querySelectorAll('button[data-ref]')) b.addEventListener('click', () => show(b.dataset.ref));
      },
    };
  });

  // ---------- the Progress list ----------
  const row = (s, ref, main) => `<${ref ? `button type="button" data-ref="${hk(ref)}"` : 'div'} class="pg-row ${s}">${icon(s)}<span>${main}</span></${ref ? 'button' : 'div'}>`;
  function endpoint(e, item = true) {
    return `<li data-s="${e.s}">${row(e.s, e.ref, `<b>${h(e.m)} ${h(e.p)}</b>${e.name ? ` ${h(e.name)}` : ''}<span class="pg-s">${h(t(WORDS[e.s]))}</span>${e.at && item ? `<code>${h(t('now in {file}', { file: e.at }))}</code>` : ''}${e.open && item ? `<span class="pg-open">${h(t('The plan keeps this for some people, but it looks open to anyone.'))}</span>` : ''}`)}</li>`;
  }
  const file = (f) => `<li data-s="${f.s}">${row(f.s, f.ref, `<b>${h(f.name || f.p)}</b>${f.screen ? ` ${h(f.screen)}` : ''}<span class="pg-s">${h(t(WORDS[f.s]))}</span><code>${h(f.p)}</code>${f.at ? `<code>${h(t('now in {file}', { file: f.at }))}</code>` : ''}`)}${f.eps?.length ? `<ul class="pg-eps">${f.eps.map((e) => endpoint(e)).join('')}</ul>` : ''}</li>`;
  /** Files and endpoints are different things, so they're never added up together. */
  const tally = (files) => {
    const eps = files.flatMap((f) => f.eps || []), n = (xs) => xs.filter((x) => x.s !== 'missing').length;
    return `<p class="pg-n">${h(t('{n} of {total} files', { n: n(files), total: files.length }))}${eps.length ? ` · ${h(t('{n} of {total} endpoints', { n: n(eps), total: eps.length }))}` : ''}</p>`;
  };
  // the same systems as the map, in its order; the parts inside one are listed under it
  const tops = SC.graph.nodes.filter((n) => !n.parent);
  const systems = tops.map((n) => ({ n, parts: gap.parts.filter((p) => under(p.id, n.id)) }));
  const planned = systems.filter((x) => x.parts.length);
  const loose = gap.parts.filter((p) => !tops.some((n) => under(p.id, n.id)));
  if (loose.length) planned.push({ n: { id: 'unassigned', label: t('Unassigned') }, parts: loose });
  const outside = systems.filter((x) => !x.parts.length && x.n.kind === 'external'), empty = systems.filter((x) => !x.parts.length && x.n.kind !== 'external');
  const SHOW = 200;
  const extras = X.fileCount + X.endpointCount;
  const tile = (n, of, what) => `<li><b>${h(t('{n} of {total}', { n, total: of }))}</b>${h(t(what))}<progress max="${of}" value="${n}" aria-label="${h(t(what))}"></progress></li>`;
  const counts = { missing: F.missing, partial: F.partial, moved: F.moved, extra: X.fileCount };

  const drawer = document.createElement('aside');
  drawer.id = 'progress';
  drawer.className = 'glass';
  drawer.hidden = true;
  drawer.setAttribute('aria-labelledby', 'pg-title');
  drawer.innerHTML = `<div class="pg-head">
      <div class="pg-title"><h2 id="pg-title" tabindex="-1">${h(t('Progress'))}</h2><button type="button" class="btn icon" data-close aria-label="${h(t('Close'))}">${SC.iconI('x')}</button></div>
      <p class="pg-d">${gap.source ? `${h(t('Planned from {file}.', { file: gap.source }))} ` : ''}${h(t('This compares names and addresses: it shows what exists, not whether it works.'))}</p>
      <ul class="pg-sum">${tile(there, F.planned, 'planned files exist')}${E.planned ? tile(E.planned - E.missing, E.planned, 'planned endpoints exist') : ''}<li><b>${extras}</b>${h(t('built, but not in the plan'))}</li></ul>
      ${E.open ? `<p class="pg-warn">${h(t('Endpoints the plan keeps for some people that look open to anyone: {n}.', { n: E.open }))}</p>` : ''}
      <div class="pg-chips" role="group" aria-label="${h(t('Pick out on the map'))}">${['missing', 'partial', 'moved', 'extra'].filter((s) => counts[s]).map((s) => `<button type="button" data-f="${s}" aria-pressed="false">${icon(s)}${h(t(WORDS[s]))} ${counts[s]}</button>`).join('')}</div>
      ${F.missing || E.missing ? `<label class="pg-only"><input type="checkbox" id="pg-only">${h(t('Only what’s missing'))}</label>` : `<p class="pg-d">${h(t('Everything in the plan exists.'))}</p>`}
    </div>
    <div class="pg-body">
      ${planned.map(({ n, parts }) => { const files = parts.flatMap((p) => p.files); return `<section class="pg-part"><h3>${h(n.label)}</h3>${tally(files)}
        ${!SC.exported && files.some(lacks) ? buildButton(`data-build="${hk(n.id)}"`) : ''}
        ${parts.map((p) => `<div class="pg-sub">${p.id !== n.id ? `<h4>${h(label(p.id))}</h4>` : ''}<ul class="pg-list">${p.files.map(file).join('')}</ul></div>`).join('')}</section>`; }).join('')}
      ${extras ? `<section class="pg-part"><h3>${h(t('Built, but not in the plan'))}</h3><ul class="pg-list">${X.files.slice(0, SHOW).map((f) => `<li data-s="extra">${row('extra', f.ref, `<b>${h(f.p)}</b><span class="pg-s">${h(label(f.n))}</span>`)}</li>`).join('')}${X.endpoints.slice(0, SHOW).map((e) => `<li data-s="extra">${row('extra', e.ref, `<b>${h(e.m)} ${h(e.p)}</b><code>${h(e.f)}</code>`)}</li>`).join('')}</ul>
        ${Math.max(0, X.files.length - SHOW) + Math.max(0, X.endpoints.length - SHOW) ? `<p class="pg-d">${h(t('{n} more not listed.', { n: Math.max(0, X.files.length - SHOW) + Math.max(0, X.endpoints.length - SHOW) }))}</p>` : ''}</section>` : ''}
      ${outside.length || empty.length ? `<section class="pg-part pg-rest"><h3>${h(t('Not counted here'))}</h3>${outside.length ? `<p class="pg-d">${h(t('Outside services, with nothing of yours to build: {names}.', { names: outside.map((x) => x.n.label).join(', ') }))}</p>` : ''}${empty.length ? `<p class="pg-d">${h(t('On the map, with no files in the plan: {names}.', { names: empty.map((x) => x.n.label).join(', ') }))}</p>` : ''}</section>` : ''}
    </div>`;
  const stage = document.getElementById('stage');
  stage.appendChild(drawer);

  const chip = document.createElement('button');
  chip.type = 'button';
  chip.id = 'pg-chip';
  chip.className = 'glass';
  chip.setAttribute('aria-controls', 'progress');
  chip.setAttribute('aria-expanded', 'false');
  chip.innerHTML = `${icon(F.missing || F.partial ? 'partial' : 'built')}<span>${h(t('{n} of {total} planned files', { n: there, total: F.planned }))}${F.missing ? ` <small>· ${h(t('{n} missing', { n: F.missing }))}</small>` : ''}</span>`;
  stage.appendChild(chip);

  const phone = () => matchMedia('(max-width: 700px)').matches;
  const picked = new Set();
  function setDrawer(on, { focus = true } = {}) {
    if (drawer.hidden === !on) return;
    if (on && phone()) SC.closeSheet();
    drawer.hidden = !on;
    chip.setAttribute('aria-expanded', String(on));
    if (!on) { picked.clear(); filter(); }
    if (!phone()) SC.fit(true);
    if (focus) (on ? drawer.querySelector('#pg-title') : chip).focus({ preventScroll: true });
  }
  chip.addEventListener('click', () => setDrawer(drawer.hidden));
  /** Rows by the filters: what's picked, or everything; a part with nothing left goes away with its heading. */
  function filter() {
    const only = drawer.querySelector('#pg-only')?.checked;
    const want = (s) => (picked.size ? picked.has(s) : !only || s === 'missing' || s === 'partial');
    for (const li of [...drawer.querySelectorAll('.pg-body li')].reverse()) li.hidden = !want(li.dataset.s) && !li.querySelector('li:not([hidden])');
    for (const x of drawer.querySelectorAll('.pg-sub, .pg-part:not(.pg-rest)')) x.hidden = !x.querySelector('li:not([hidden])');
    const rest = drawer.querySelector('.pg-rest');
    if (rest) rest.hidden = !!(picked.size || only);
    for (const b of drawer.querySelectorAll('[data-f]')) b.setAttribute('aria-pressed', String(picked.has(b.dataset.f)));
    dim();
  }
  /** On the map, cards with nothing of the picked kinds in them step back. */
  function dim() {
    const has = (id) => {
      const g = SC.gapOf(id);
      if (!g) return false;
      if (/^[nd]:/.test(id)) return [...picked].some((s) => (s === 'extra' ? g.extra : g.files[s]));
      return picked.has(g.s) || (g.eps || []).some((e) => picked.has(e.s));
    };
    for (const [id, el] of SC.state.chipEls || []) el.classList.toggle('gap-dim', picked.size > 0 && !has(id));
  }
  function show(ref) {
    if (phone()) setDrawer(false, { focus: false });
    // Overview has no endpoint cards: go to the file that answers it
    const to = ref.startsWith('r:') && SC.persona() === 'overview' ? 'f:' + SC.routes[+ref.slice(2)].f : ref;
    SC.reveal(to);
  }
  drawer.addEventListener('change', (ev) => { if (ev.target.id === 'pg-only') filter(); });
  drawer.addEventListener('click', (ev) => {
    const go = ev.target.closest('button[data-ref]'), build = ev.target.closest('[data-build]'), f = ev.target.closest('[data-f]');
    if (go) show(go.dataset.ref);
    else if (build) { const id = build.dataset.build; showRequest('n:' + id, (planned.find((x) => x.n.id === id)?.parts || []).filter((p) => p.files.some(lacks))); }
    else if (f) { if (!picked.delete(f.dataset.f)) picked.add(f.dataset.f); filter(); }
    else if (ev.target.closest('[data-close]')) setDrawer(false);
  });
  addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || drawer.hidden || ev.target.closest?.('#palette, #modal, #ask')) return;
    if (document.querySelector('#palette.open')) return;
    ev.stopImmediatePropagation();
    setDrawer(false);
  }, true);

  // ---------- nothing built yet ----------
  const note = document.createElement('div');
  note.id = 'pg-note';
  note.className = 'glass';
  note.setAttribute('role', 'status');
  stage.appendChild(note);
  function sync() {
    const lens = SC.lens();
    for (const input of toggle.querySelectorAll('input')) input.checked = input.value === lens;
    const blank = lens === 'code' && !there && !X.fileCount && SC.state.container === 'root';
    note.hidden = !blank;
    note.textContent = blank ? t(SC.look().missing ? 'Nothing is built yet. The dashed cards are what the plan says will be here.' : 'Nothing is built yet.') : '';
  }
  SC.on('render', () => { sync(); if (picked.size) dim(); });
  SC.on('lens', sync);
  sync();
})();
