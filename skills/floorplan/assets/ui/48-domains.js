// The Domain view: what the app does for the business, as horizontal lanes (domain → its flows → each flow's steps).
// A step jumps to the part, file or endpoint behind it on the Structural map. Only maps with `domains` get the toggle.
(() => {
  const SC = window.Floorplan;
  if (!SC) return;
  const G = SC.graph;
  const domains = Array.isArray(G.domains) ? G.domains.filter((d) => d && Array.isArray(d.flows)) : [];
  if (!domains.length) return;
  const { h, hk } = SC;
  const t = window.FloorplanI18n?.t || ((s) => s);

  const style = document.createElement('style');
  style.textContent = `
#view-toggle { display: flex; margin: 0; padding: 3px; min-width: 0; border: 1px solid var(--hair); border-radius: 999px; background: rgba(var(--ink), .04); }
#view-toggle legend { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
#view-toggle label { position: relative; display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 999px; font-size: 12.5px; color: var(--text-2); cursor: pointer; user-select: none; transition: background .15s var(--ease), color .15s var(--ease); }
#view-toggle label:hover { color: var(--text); background: rgba(var(--ink), .06); }
#view-toggle label:has(input:checked) { color: var(--text); background: rgba(var(--ink), .11); }
#view-toggle label:has(input:focus-visible) { outline: 2px solid var(--k-http); outline-offset: 1px; }
#view-toggle input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
#view-toggle .i { width: 15px; height: 15px; }
@media (max-width: 1280px) { #view-toggle label span { display: none; } #view-toggle label { padding: 6px 8px; } }
#domains { position: fixed; inset: 0; z-index: 4; overflow: auto; overscroll-behavior: contain; background: var(--bg); padding: 84px 20px 120px; }
body:not(.no-panel) #domains { padding-right: calc(var(--panel-w, 340px) + 36px); }
#domains[hidden] { display: none; }
.dv-h { margin: 0 0 16px; font-size: 20px; font-weight: 600; color: var(--text); }
.dv-domain { margin-bottom: 26px; border: 1px solid var(--hair); border-radius: 18px; padding: 14px; background: rgba(var(--ink), .025); }
.dv-domain > h3 { margin: 0; font-size: 15px; font-weight: 600; color: var(--text); }
.dv-d { margin: 4px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--text-2); max-width: 70ch; }
.dv-lane { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 12px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--hair); }
.dv-flow h4 { margin: 0; font-size: 13px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
.dv-steps { display: flex; gap: 22px; margin: 0; padding: 2px 2px 8px; list-style: none; overflow-x: auto; scroll-snap-type: x proximity; }
.dv-steps li { position: relative; flex: 0 0 210px; display: flex; scroll-snap-align: start; }
.dv-steps li + li::before { content: ""; position: absolute; left: -18px; top: 50%; width: 14px; border-top: 1.5px solid var(--text-4); }
.dv-step { flex: 1; display: block; min-width: 0; text-align: left; padding: 10px 12px; border-radius: 13px; border: 1px solid var(--hair); background: var(--bg); color: var(--text); font: inherit; cursor: pointer; transition: border-color .15s var(--ease), background .15s var(--ease); }
.dv-step:hover { border-color: var(--text-4); background: rgba(var(--ink), .05); }
.dv-step:focus-visible { outline: 2px solid var(--k-http); outline-offset: 1px; }
.dv-step[aria-current] { border-color: var(--k-http); box-shadow: 0 0 0 1px var(--k-http); }
.dv-step b { display: block; font-size: 12.5px; font-weight: 600; overflow-wrap: anywhere; }
.dv-step i { display: block; font-style: normal; font-size: 10.5px; color: var(--text-3); margin-bottom: 3px; }
.dv-step small { display: block; margin-top: 4px; font-size: 11.5px; line-height: 1.45; color: var(--text-2); overflow-wrap: anywhere; }
@media (max-width: 700px) {
  #domains { padding: 150px 12px 120px; }
  body:not(.no-panel) #domains { padding-right: 12px; }
  .dv-lane { grid-template-columns: minmax(0, 1fr); gap: 8px; }
}
`;
  document.head.appendChild(style);

  const ICONS = {
    structural: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="7" height="6" rx="2"/><rect x="14" y="14" width="7" height="6" rx="2"/><path d="M10 7h4a3 3 0 0 1 3 3v4"/></svg>',
    domain: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M11 16v4"/></svg>',
  };
  const toggle = document.createElement('fieldset');
  toggle.id = 'view-toggle';
  toggle.innerHTML = '<legend>Map view</legend>' + [['structural', 'Structural'], ['domain', 'Domain']].map(([id, name]) =>
    `<label title="${name}"><input type="radio" name="floorplan-view" value="${id}" aria-label="${h(t(name))}">${ICONS[id]}<span>${name}</span></label>`).join('');
  const host = document.querySelector('header .hr');
  host.insertBefore(toggle, host.firstChild);

  const root = document.createElement('main');
  root.id = 'domains';
  root.hidden = true;
  const nameOf = (ref) => { try { return SC.info(ref)?.name || ref.slice(2); } catch { return ref.slice(2); } };
  root.innerHTML = '<h2 class="dv-h">Business domains</h2>' + domains.map((d) => `<section class="dv-domain">
    <h3>${h(d.title)}</h3>${d.description ? `<p class="dv-d">${h(d.description)}</p>` : ''}
    ${d.flows.map((f) => `<div class="dv-lane"><div class="dv-flow"><h4>${h(f.title)}</h4>${f.description ? `<p class="dv-d">${h(f.description)}</p>` : ''}</div>
      <ol class="dv-steps">${(f.steps || []).map((s, i) => `<li><button type="button" class="dv-step" data-ref="${hk(s.ref)}"><i>${i + 1}</i><b>${h(s.title || nameOf(s.ref))}</b>${s.note ? `<small>${h(s.note)}</small>` : ''}</button></li>`).join('')}</ol></div>`).join('')}
  </section>`).join('');
  document.body.appendChild(root);

  const params = () => new URLSearchParams(location.hash.slice(1));
  const shown = () => params().get('d') === '1';
  function sync() {
    const on = shown();
    root.hidden = !on;
    for (const input of toggle.querySelectorAll('input')) input.checked = input.value === (on ? 'domain' : 'structural');
    const sel = SC.state.selected;
    for (const b of root.querySelectorAll('.dv-step')) b.toggleAttribute('aria-current', b.dataset.ref === sel);
  }
  function setView(on) {
    if (on === shown()) return sync();
    // the selection and place on the structural map stay in the address, so both views keep them
    const p = params();
    if (on) { p.set('d', '1'); p.delete('g'); } else p.delete('d'); // one view over the map at a time (47-plan-gap.js)
    const s = p.toString();
    history.pushState(null, '', s ? '#' + s : location.pathname + location.search);
    dispatchEvent(new Event('floorplan:view'));
  }
  function jump(ref) {
    let to = ref;
    // Overview has no endpoint cards: go to the file that answers it
    if (to.startsWith('r:') && SC.persona() === 'overview') { const r = G.routes[+to.slice(2)]; if (r) to = 'f:' + r.f; }
    SC.reveal(to); // writes a new address without d=1, which closes this view
    sync();
  }
  toggle.addEventListener('change', (ev) => setView(ev.target.value === 'domain'));
  root.addEventListener('click', (ev) => { const b = ev.target.closest('.dv-step'); if (b) jump(b.dataset.ref); });
  addEventListener('popstate', sync);
  addEventListener('hashchange', sync);
  addEventListener('floorplan:view', sync);
  SC.on('panel', sync);
  SC.on('render', sync);
  // keys that move the structural map do nothing while it is covered; / and P keep working
  addEventListener('keydown', (ev) => {
    // the viewer ignores keys typed into inputs, and the toggle is made of two: pass search and details on
    if (ev.target.name === 'floorplan-view' && ['/', 'p', 'P'].includes(ev.key) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      ev.stopImmediatePropagation(); ev.preventDefault();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ev.key, bubbles: true, cancelable: true }));
      return;
    }
    if (root.hidden || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (SC.isTyping(ev.target) || ev.target.closest?.('#palette, #modal')) return;
    if (ev.key === 'Escape') { ev.stopImmediatePropagation(); setView(false); return; }
    if (['Backspace', 'f', 'F', '+', '=', '-', 'Enter', 'ArrowLeft', 'ArrowRight'].includes(ev.key)) ev.stopImmediatePropagation();
  }, true);
  sync();
})();
