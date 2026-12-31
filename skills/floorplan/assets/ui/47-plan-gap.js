// Blueprint / Real app: what was planned (plan.json) next to what the code has, part by part. Only maps with a
// plan behind them get the switch (graph.gap, from scripts/lib/plan-gap.mjs). One side of the switch is the map
// itself, whichever it was drawn from; the other opens this comparison. It says what exists, never that it works.
(() => {
  const SC = window.Floorplan;
  const gap = SC && SC.graph.gap;
  if (!gap || !Array.isArray(gap.parts) || !gap.files?.planned) return;
  const { h, hk } = SC;
  const tr = window.FloorplanI18n?.t || ((s) => s);
  const t = (s, v = {}) => tr(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
  const A = SC.agent || { name: 'Claude', app: 'Claude Code' };
  const fromPlan = gap.side === 'plan'; // this map is the blueprint, so the comparison is its "Real app" side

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
#plan-gap { position: fixed; inset: var(--hh, 64px) 0 0; z-index: 4; overflow: auto; overscroll-behavior: contain; background: var(--bg); padding: 20px 20px 120px; --gap-ok: var(--k-data); --gap-part: var(--k-queue); }
body:not(.no-panel) #plan-gap { padding-right: calc(var(--panel-w, 340px) + 36px); }
#plan-gap[hidden], #plan-gap [hidden] { display: none; }
.pg-in { max-width: 1000px; margin: 0 auto; }
.pg-h { margin: 0; font-size: 20px; font-weight: 600; color: var(--text); }
.pg-d { margin: 6px 0 0; font-size: 13px; line-height: 1.55; color: var(--text-2); max-width: 75ch; }
.pg-sum { display: flex; flex-wrap: wrap; gap: 10px; margin: 16px 0 0; padding: 0; list-style: none; }
.pg-sum li { flex: 1 1 200px; padding: 12px 14px; border: 1px solid var(--hair); border-radius: 14px; font-size: 12.5px; color: var(--text-2); }
.pg-sum b { display: block; margin-bottom: 2px; font-size: 18px; font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; }
#plan-gap progress { display: block; width: 100%; height: 6px; margin-top: 8px; accent-color: var(--gap-ok); }
.pg-warn { margin: 12px 0 0; padding: 11px 13px; border-radius: 14px; background: var(--warn-bg); color: var(--warn-text); font-size: 13px; line-height: 1.55; }
.pg-only { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; margin: 16px 0 0; font-size: 13px; color: var(--text); cursor: pointer; }
.pg-only input { width: 16px; height: 16px; margin: 0; accent-color: var(--k-http); }
.pg-part { margin-top: 16px; padding: 14px; border: 1px solid var(--hair); border-radius: 18px; background: rgba(var(--ink), .025); }
.pg-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.pg-top h3 { margin: 0; font-size: 15px; font-weight: 600; color: var(--text); }
.pg-top small { font-size: 12px; font-weight: 400; color: var(--text-2); margin-left: 6px; font-variant-numeric: tabular-nums; }
.pg-list { margin: 10px 0 0; padding: 0; list-style: none; }
.pg-list > li { border-top: 1px solid var(--hair); }
.pg-row { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: 10px; align-items: start; width: 100%; padding: 9px 8px; border: 0; border-radius: 10px; background: none; color: var(--text); font: inherit; font-size: 13px; text-align: left; }
button.pg-row { cursor: pointer; transition: background .15s var(--ease); }
button.pg-row:hover { background: rgba(var(--ink), .06); }
button.pg-row:focus-visible { outline: 2px solid var(--k-http); outline-offset: -2px; }
.pg-row svg { width: 16px; height: 16px; margin-top: 1px; fill: none; stroke: var(--text-3); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.pg-row.built svg, .pg-row.moved svg { stroke: var(--gap-ok); }
.pg-row.partial svg { stroke: var(--gap-part); }
.pg-row b { font-weight: 550; overflow-wrap: anywhere; }
.pg-row code { display: block; margin-top: 2px; font-size: 11.5px; color: var(--text-2); overflow-wrap: anywhere; }
.pg-row .pg-s { font-size: 12px; color: var(--text-2); white-space: nowrap; }
.pg-row .pg-open { display: block; margin-top: 3px; font-size: 12px; color: var(--warn-text); }
.pg-eps { margin: 0 0 6px; padding: 0 0 0 28px; list-style: none; }
.pg-eps .pg-row { padding: 5px 8px; font-size: 12.5px; }
.pg-extra summary { cursor: pointer; font-size: 15px; font-weight: 600; color: var(--text); }
.pg-extra summary:focus-visible { outline: 2px solid var(--k-http); outline-offset: 4px; border-radius: 6px; }
@media (max-width: 700px) {
  #plan-gap { padding: 14px 12px 120px; }
  body:not(.no-panel) #plan-gap { padding-right: 12px; }
  .pg-row { padding: 11px 4px; }
  .pg-eps { padding-left: 14px; }
}
@media (prefers-reduced-motion: reduce) { #gap-toggle label, button.pg-row { transition: none; } }
`;
  document.head.appendChild(style);

  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    built: svg('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'),
    partial: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5h4"/>'),
    moved: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12h8M13 9l3 3-3 3"/>'),
    missing: svg('<circle cx="12" cy="12" r="9" stroke-dasharray="3 4"/>'),
    extra: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'),
  };
  const WORDS = { built: 'Exists', partial: 'Partly there', moved: 'In another place', missing: 'Not built yet' };

  // ---------- the switch ----------
  const toggle = document.createElement('fieldset');
  toggle.id = 'gap-toggle';
  toggle.innerHTML = `<legend>${h(t('Blueprint or real app'))}</legend>` + [
    ['plan', 'Blueprint', '<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 3"/><path d="M9 9h6M9 13h4"/>'],
    ['code', 'Real app', '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>'],
  ].map(([id, name, d]) => `<label title="${h(t(name))}"><input type="radio" name="floorplan-gap" value="${id}" aria-label="${h(t(name))}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg><span>${h(t(name))}</span></label>`).join('');
  const host = document.querySelector('header .hr');
  host.insertBefore(toggle, host.firstChild);

  // ---------- the comparison ----------
  const label = (id) => SC.graph.nodes.find((n) => n.id === id)?.label || t('Unassigned');
  const there = (xs) => xs.filter((x) => x.s !== 'missing').length;
  const left = (part) => part.files.some((f) => f.s === 'missing' || f.s === 'partial');
  const row = (cls, ref, main, status) => {
    const inner = `${ICONS[cls]}<span>${main}</span><span class="pg-s">${status}</span>`;
    return ref && SC.exists(ref) ? `<button type="button" class="pg-row ${cls}" data-ref="${hk(ref)}">${inner}</button>` : `<div class="pg-row ${cls}">${inner}</div>`;
  };
  const endpoint = (e) => `<li data-s="${e.s}">${row(e.s, e.ref, `<b>${h(e.m)} ${h(e.p)}</b>${e.name ? ` ${h(e.name)}` : ''}${e.at ? `<code>${h(t('now in {file}', { file: e.at }))}</code>` : ''}${e.open ? `<span class="pg-open">${h(t('The plan keeps this for some people, but it looks open to anyone.'))}</span>` : ''}`, h(t(WORDS[e.s])))}</li>`;
  const file = (f) => `<li data-s="${f.s}">${row(f.s, f.ref, `<b>${h(f.name || f.p)}</b>${f.screen ? ` <span class="pg-s">${h(f.screen)}</span>` : ''}<code>${h(f.p)}</code>${f.at ? `<code>${h(t('now in {file}', { file: f.at }))}</code>` : ''}`, h(t(WORDS[f.s])))}
    ${f.eps?.length ? `<ul class="pg-eps">${f.eps.map(endpoint).join('')}</ul>` : ''}</li>`;
  const F = gap.files, E = gap.endpoints, X = gap.extra || { files: [], endpoints: [], fileCount: 0, endpointCount: 0 };
  const extras = X.fileCount + X.endpointCount;
  const tile = (have, of, what) => `<li><b>${h(t('{n} of {total}', { n: have, total: of }))}</b>${h(t(what))}<progress max="${of}" value="${have}" aria-label="${h(t(what))}"></progress></li>`;

  const root = document.createElement('main');
  root.id = 'plan-gap';
  root.hidden = true;
  root.tabIndex = -1;
  root.setAttribute('aria-labelledby', 'pg-title');
  root.innerHTML = `<div class="pg-in">
    <h2 class="pg-h" id="pg-title">${h(t('The plan and the real app'))}</h2>
    <p class="pg-d">${gap.source ? `${h(t('Planned from {file}.', { file: gap.source }))} ` : ''}${h(t('This compares names and addresses: it shows what exists, not whether it works.'))}</p>
    <ul class="pg-sum">
      ${tile(F.planned - F.missing, F.planned, 'planned files exist')}
      ${E.planned ? tile(E.planned - E.missing, E.planned, 'planned endpoints exist') : ''}
      <li><b>${extras}</b>${h(t('built, but not in the plan'))}</li>
    </ul>
    ${E.open ? `<p class="pg-warn">${h(t('Endpoints the plan keeps for some people that look open to anyone: {n}.', { n: E.open }))}</p>` : ''}
    ${F.missing || E.missing ? `<label class="pg-only"><input type="checkbox" id="pg-only">${h(t('Only what’s missing'))}</label>` : `<p class="pg-d">${h(t('Everything in the plan exists.'))}</p>`}
    ${gap.parts.map((p, i) => `<section class="pg-part" data-left="${left(p) ? 1 : 0}">
      <div class="pg-top"><h3>${h(label(p.id))}<small>${h(t('{n} of {total}', { n: there(p.files), total: p.files.length }))}</small></h3>
      ${left(p) ? `<button type="button" class="btn soft" data-build="${i}">${SC.iconI('spark')}${h(t('Build what’s missing'))}</button>` : ''}</div>
      <ul class="pg-list">${p.files.map(file).join('')}</ul></section>`).join('')}
    ${extras ? `<details class="pg-part pg-extra"><summary>${h(t('Built, but not in the plan'))} (${extras})</summary>
      <ul class="pg-list">${X.files.map((f) => `<li>${row('extra', f.ref, `<b>${h(f.p)}</b>`, h(label(f.n)))}</li>`).join('')}${X.endpoints.map((e) => `<li>${row('extra', e.ref, `<b>${h(e.m)} ${h(e.p)}</b><code>${h(e.f)}</code>`, h(t('Endpoint')))}</li>`).join('')}</ul>
      ${extras > X.files.length + X.endpoints.length ? `<p class="pg-d">${h(t('{n} more not listed.', { n: extras - X.files.length - X.endpoints.length }))}</p>` : ''}</details>` : ''}
  </div>`;
  document.body.appendChild(root);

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

  // ---------- showing and hiding ----------
  const params = () => new URLSearchParams(location.hash.slice(1));
  const shown = () => params().get('g') === '1';
  function sync() {
    const on = shown();
    root.hidden = !on;
    for (const input of toggle.querySelectorAll('input')) input.checked = (input.value === 'plan') === (on ? !fromPlan : fromPlan);
  }
  function setView(on) {
    if (on === shown()) return sync();
    const p = params();
    if (on) { p.set('g', '1'); p.delete('d'); } else p.delete('g'); // one view over the map at a time
    const s = p.toString();
    history.pushState(null, '', s ? '#' + s : location.pathname + location.search);
    dispatchEvent(new Event('floorplan:view'));
  }
  toggle.addEventListener('change', (ev) => setView((ev.target.value === 'plan') !== fromPlan));
  root.addEventListener('change', (ev) => {
    if (ev.target.id !== 'pg-only') return;
    const only = ev.target.checked;
    for (const s of root.querySelectorAll('.pg-part[data-left]')) s.hidden = only && s.dataset.left === '0';
    for (const li of root.querySelectorAll('.pg-part[data-left] li')) li.hidden = only && (li.dataset.s === 'built' || li.dataset.s === 'moved');
  });
  root.addEventListener('click', (ev) => {
    const go = ev.target.closest('button[data-ref]'), build = ev.target.closest('[data-build]');
    if (go) {
      let to = go.dataset.ref;
      if (to.startsWith('r:') && SC.persona() === 'overview') { const r = SC.graph.routes[+to.slice(2)]; if (r) to = 'f:' + r.f; } // Overview has no endpoint cards
      SC.reveal(to); // writes a new address without g=1, which closes this view
      sync();
    } else if (build) {
      const text = request(gap.parts[+build.dataset.build]);
      SC.modal({
        title: t('Build what’s missing'),
        html: `<p class="hc-hint">Copy this request and paste it into <b>${h(A.app)}</b>, opened in your project folder.</p><pre>${h(text)}</pre>`,
        actions: [{ label: 'Copy prompt', primary: true, icon: 'copy', onClick: () => { SC.copy(text).then((ok) => { if (ok) SC.toast(`Copied. Paste it into ${A.app}.`); }); } }],
      });
    }
  });
  for (const e of ['popstate', 'hashchange', 'floorplan:view']) addEventListener(e, sync);
  SC.on('panel', sync);
  SC.on('render', sync);
  // keys that move the map do nothing while it is covered; / and P keep working
  addEventListener('keydown', (ev) => {
    if (ev.target.name === 'floorplan-gap' && ['/', 'p', 'P'].includes(ev.key) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      ev.stopImmediatePropagation(); ev.preventDefault();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ev.key, bubbles: true, cancelable: true }));
      return;
    }
    if (root.hidden || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target.closest?.('#palette, #modal')) return;
    if (SC.isTyping(ev.target) && !(ev.key === 'Escape' && ev.target.closest('#plan-gap, #gap-toggle'))) return;
    if (ev.key === 'Escape') { ev.stopImmediatePropagation(); setView(false); return; }
    if (['Backspace', 'f', 'F', '+', '=', '-', 'Enter', 'ArrowLeft', 'ArrowRight'].includes(ev.key)) ev.stopImmediatePropagation();
  }, true);
  sync();
})();
