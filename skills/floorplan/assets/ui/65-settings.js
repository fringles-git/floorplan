// Every preference in one place: the View menu in the top bar and the Settings page are two ways to show the same list
// (PREFS below), so they can't disagree. The page has its own address (settings=map), so Back closes it.
(() => {
  const SC = window.Floorplan;
  if (!SC) return;
  const { h } = SC;
  const t = window.FloorplanI18n?.t || ((s) => s);
  const Theme = window.floorplanTheme, Tools = () => window.FloorplanMapTools, Domains = () => window.FloorplanDomains;
  const REPO = 'https://github.com/fringles-git/floorplan', ORIGINAL = 'https://github.com/haydenschmitty/floorplan';
  const shown = [[true, 'Shown'], [false, 'Hidden']], onOff = [[true, 'On'], [false, 'Off']];
  const look = (key) => ({ get: () => SC.look()[key], set: (v) => SC.setLook({ [key]: v }) });
  const besides = (key) => ({ get: () => SC.shown()[key], set: (v) => SC.setShown(key, v), when: () => SC.shown()[key] !== null });

  // page: where it is on the Settings page; view: its heading in the View menu, if it is there too
  const PREFS = [
    { id: 'theme', page: 'appearance', name: 'Theme', hint: 'Auto follows your device', choices: [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], get: () => Theme.get(), set: (v) => Theme.set(v), when: () => !!Theme },
    { id: 'style', page: 'appearance', name: 'Map style', hint: '', choices: [['signal', 'Signal'], ['classic', 'Classic']], get: () => Tools().style(), set: (v) => Tools().setStyle(v), when: () => !!Tools() },
    { id: 'dots', page: 'appearance', name: 'Dotted background', hint: '', choices: onOff, ...look('dots') },
    { id: 'layout', page: 'map', view: 'Layout', name: 'Layout', hint: 'By how it’s built, or by what it does for people', choices: [['structural', 'Structural'], ['domain', 'Domain']], get: () => Domains().get(), set: (v) => Domains().set(v), when: () => !!Domains() },
    { id: 'persona', page: 'map', view: 'View as', name: 'View as', hint: '', choices: SC.personas, get: () => SC.persona(), set: (v) => SC.setPersona(v), list: true },
    { id: 'cards', page: 'map', view: 'Cards', name: 'Cards', hint: 'Names only makes them smaller, so more of the map fits', choices: [['full', 'Detailed'], ['min', 'Names only']], ...look('cards') },
    { id: 'lines', page: 'map', view: 'Connection lines', name: 'Connection lines', hint: 'On hover shows the ones that touch the card you point at or select', choices: [['all', 'Always'], ['hover', 'On hover'], ['none', 'Hidden']], ...look('lines') },
    { id: 'missing', page: 'map', name: 'What’s missing, on the real app', hint: 'Planned parts that don’t exist yet, as dashed cards', choices: shown, ...look('missing'), when: () => !!SC.gap },
    { id: 'extras', page: 'map', name: 'What wasn’t planned, on the blueprint', hint: 'Files that exist without being in the plan, as dotted cards', choices: shown, ...look('extras'), when: () => !!SC.gap },
    { id: 'panel', page: 'panels', name: 'Details panel', hint: 'How the map opens next time. On a phone it opens when you tap a card', choices: [[true, 'Open'], [false, 'Closed']], ...besides('panel') },
    { id: 'ask', page: 'panels', name: 'Ask bar', hint: 'It comes back when you choose “Ask about this”', choices: shown, ...look('ask'), when: () => !SC.exported },
    { id: 'recent', page: 'panels', view: 'Highlight', name: 'Recent work', hint: 'Marks the cards that were just changed', choices: onOff, ...besides('recent') },
    { id: 'diff', page: 'panels', view: 'Highlight', name: 'What a change touches', hint: 'In Learn and Deep Dive', choices: onOff, ...besides('diff') },
  ];
  const here = () => PREFS.filter((p) => !p.when || p.when());
  const PAGES = [['appearance', 'Appearance'], ['map', 'Map'], ['panels', 'Panels'], ['about', 'About']];

  const style = document.createElement('style');
  style.textContent = `
.st-seg { display: inline-flex; gap: 2px; padding: 3px; margin: 0; border: 0; min-width: 0; border-radius: 999px; background: rgba(var(--ink), .06); }
.st-seg label { position: relative; display: grid; place-items: center; min-height: 32px; padding: 0 14px; border-radius: 999px; font-size: 13px; color: var(--text-2); cursor: pointer; white-space: nowrap; transition: background .15s var(--ease), color .15s var(--ease); }
.st-seg input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
.st-seg label:hover { color: var(--text); background: rgba(var(--ink), .05); }
.st-seg label:has(:checked) { background: var(--surface); color: var(--text); box-shadow: 0 1px 2px rgba(0, 0, 0, .18); }
.st-seg label:has(:focus-visible), .st-list label:has(:focus-visible) { outline: 2px solid var(--ring); outline-offset: 1px; }
.st-list { border: 0; margin: 0; padding: 0; min-width: 0; }
.st-list label { display: flex; align-items: flex-start; gap: 10px; padding: 8px 10px; border-radius: 12px; color: var(--text); font-size: 13px; cursor: pointer; transition: background .15s var(--ease); }
.st-list label:hover { background: rgba(var(--ink), .06); }
.st-list label:has(:checked) { background: rgba(var(--ink), .055); }
.st-list input { flex: none; width: 16px; height: 16px; margin: 1px 0 0; accent-color: var(--accent, var(--on)); cursor: pointer; }
.st-list small { display: block; margin-top: 2px; font-size: 12px; color: var(--text-3); }
#view-menu { top: 44px; right: 0; width: 320px; max-height: calc(100vh - var(--hh, 64px) - 16px); overflow: auto; overscroll-behavior: contain; padding: 12px; }
#view-menu h3 { margin: 14px 0 6px; font-size: 12px; font-weight: 600; color: var(--text-3); }
#view-menu h3:first-child { margin-top: 0; }
#view-menu .st-seg { display: flex; }
#view-menu .st-seg label { flex: 1; padding: 0 8px; }
#view-menu .vm-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 6px; font-size: 13px; color: var(--text); }
#view-menu .vm-row .st-seg label { flex: none; padding: 0 12px; }
#view-menu .btn { width: 100%; margin-top: 12px; justify-content: center; }
#settings { position: fixed; inset: 0; z-index: 44; display: grid; grid-template: auto minmax(0, 1fr) / 220px minmax(0, 1fr); background: var(--bg); color: var(--text); }
#settings[hidden] { display: none; }
#settings > header { position: static; grid-column: 1 / -1; display: flex; height: auto; min-height: 64px; align-items: center; gap: 12px; padding: 0 20px; background: none; border-bottom: 1px solid var(--hair); pointer-events: auto; }
#settings h1 { margin: 0; font-size: 18px; font-weight: 600; letter-spacing: -.01em; }
#settings h1:focus { outline: none; }
#settings nav { padding: 16px 12px; border-right: 1px solid var(--hair); overflow: auto; }
#settings nav a { display: flex; align-items: center; min-height: 40px; padding: 0 14px; border-radius: 12px; color: var(--text-2); text-decoration: none; font-size: 14px; transition: background .15s var(--ease), color .15s var(--ease); }
#settings nav a:hover { background: rgba(var(--ink), .06); color: var(--text); }
#settings nav a[aria-current] { background: rgba(var(--ink), .09); color: var(--text); font-weight: 600; }
#settings a:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.sp-body { overflow: auto; overscroll-behavior: contain; padding: 24px 28px 64px; }
.sp-in { max-width: 720px; }
.sp-in h2 { margin: 0 0 8px; font-size: 20px; font-weight: 600; text-wrap: balance; }
.sp-in h3 { margin: 28px 0 4px; font-size: 15px; font-weight: 600; }
.sp-row { display: flex; align-items: center; justify-content: space-between; gap: 10px 24px; flex-wrap: wrap; padding: 16px 0; border-top: 1px solid var(--hair); }
.sp-row > span { flex: 1 1 260px; min-width: 0; font-size: 14px; }
.sp-row small { display: block; margin-top: 3px; font-size: 13px; line-height: 1.45; color: var(--text-2); }
.sp-row .st-list { flex: 1 1 100%; }
.sp-acts { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 16px; border-top: 1px solid var(--hair); }
.sp-in p, .sp-in li { font-size: 14px; line-height: 1.6; color: var(--text-2); }
.sp-in p { margin: 8px 0; }
.sp-in li { margin: 6px 0; }
.sp-in a { color: var(--text); text-underline-offset: 3px; }
.sp-in strong { color: var(--text); font-weight: 600; }
.sp-in code { font-family: var(--mono); font-size: 12.5px; }
.nw time { margin-left: 8px; font-size: 13px; font-weight: 400; color: var(--text-3); font-variant-numeric: tabular-nums; }
@media (pointer: coarse), (max-width: 999px) { .st-seg label, .st-list label, #settings nav a { min-height: 44px; } }
@media (max-width: 700px) {
  #settings { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); }
  #settings > header { padding: 0 12px; }
  #settings nav { display: flex; gap: 4px; padding: 8px 12px; border-right: 0; border-bottom: 1px solid var(--hair); }
  #settings nav a { flex: none; padding: 0 12px; }
  .sp-body { padding: 16px 16px 48px; }
  .sp-row .st-seg { width: 100%; } .sp-row .st-seg label { flex: 1; padding: 0 8px; }
}
@media (prefers-reduced-motion: reduce) { .st-seg label, .st-list label, #settings nav a { transition: none; } }
`;
  document.head.appendChild(style);

  /** One preference's choices. `at` keeps the radio names of the menu and the page apart. */
  function control(p, at) {
    const now = p.get();
    return `<fieldset class="${p.list ? 'st-list' : 'st-seg'}" aria-label="${h(t(p.name))}">${p.choices.map(([value, label, hint], i) => `<label><input type="radio" name="${at}-${p.id}" data-pref="${p.id}" data-i="${i}"${now === value ? ' checked' : ''}><span>${h(t(label))}${p.list && hint ? `<small>${h(t(hint))}</small>` : ''}</span></label>`).join('')}</fieldset>`;
  }
  const change = (ev) => {
    const { pref, i } = ev.target.dataset;
    if (pref) { const p = PREFS.find((x) => x.id === pref); p.set(p.choices[+i][0]); }
  };
  /** Marks what is chosen now, wherever a preference is on screen. */
  function sync() {
    for (const x of document.querySelectorAll('#view-menu [data-pref], #settings [data-pref]')) {
      const p = PREFS.find((y) => y.id === x.dataset.pref);
      if (!p.when || p.when()) x.checked = p.choices[+x.dataset.i][0] === p.get();
    }
  }
  for (const e of ['floorplan:prefs', 'floorplan-theme-change']) addEventListener(e, sync);

  // ---------- the View menu ----------
  const menu = document.getElementById('view-menu');
  SC.on('view-menu', () => {
    const groups = new Map();
    for (const p of here()) if (p.view) groups.set(p.view, [...(groups.get(p.view) || []), p]);
    menu.innerHTML = [...groups].map(([name, list]) => `<h3>${h(t(name))}</h3>${list.map((p) => (name === 'Highlight' ? `<div class="vm-row"><span>${h(t(p.name))}</span>${control(p, 'view')}</div>` : control(p, 'view'))).join('')}`).join('')
      + `<button type="button" class="btn soft" data-all>${h(t('All settings'))}</button>`;
  });
  menu.addEventListener('change', change);
  menu.addEventListener('click', (ev) => { if (ev.target.closest('[data-all]')) { SC.closeMenus(); go('map'); } });

  // ---------- the Settings page ----------
  const page = document.createElement('main');
  page.id = 'settings';
  page.hidden = true;
  page.setAttribute('aria-labelledby', 'st-title');
  document.body.appendChild(page);
  const params = () => new URLSearchParams(location.hash.slice(1));
  const current = () => { const s = params().get('settings'); return PAGES.some(([id]) => id === s) ? s : null; };
  const address = (id) => { const p = params(); if (id) p.set('settings', id); else p.delete('settings'); const s = p.toString(); return s ? '#' + s : location.pathname + location.search; };
  let back = null, ours = 0; // where the focus goes on closing, and how many steps Back takes to leave
  function go(id) {
    if (!current()) { back = document.activeElement; ours = 0; }
    history.pushState(null, '', address(id));
    ours++;
    draw();
  }
  function close() {
    if (ours) history.go(-ours); else { history.replaceState(null, '', address(null)); draw(); }
  }
  const out = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${h(t(text))}</a>`;
  const news = () => SC.news.map((r) => `<section class="nw"><h3>${h(r.version)}<time datetime="${h(r.date)}">${h(new Date(r.date + 'T12:00:00').toLocaleDateString(document.documentElement.lang || undefined, { dateStyle: 'medium' }))}</time></h3><ul>${r.items.map((x) => `<li>${SC.md(x).replace(/^<p>|<\/p>\s*$/g, '')}</li>`).join('')}</ul></section>`).join('');
  const about = () => `<p>${h(t('Version'))} <strong>${h(SC.version || '?')}</strong></p>
    <p>${h(t('Floorplan draws a map of a codebase in plain words: its parts, files and endpoints, and how they connect.'))}</p>
    <p>${h(t('It started from Floorplan by Hayden Smith, under the MIT licence.'))}</p>
    <p>${out(REPO, 'Source code on GitHub')} · ${out(ORIGINAL, 'The original on GitHub')}</p>
    <h2 id="st-news" style="margin-top:32px">${h(t('What’s new'))}</h2>${news()}
    <p>${out(`${REPO}/blob/main/CHANGELOG.md`, 'Every release, on GitHub')}</p>`;
  let drawn = null;
  function draw() {
    const id = current();
    const was = !page.hidden;
    page.hidden = !id;
    for (const el of document.body.children) if (el !== page && !/^(SCRIPT|STYLE)$/.test(el.tagName) && !['modal', 'toast'].includes(el.id)) el.inert = !!id;
    if (!id) { drawn = null; if (was) (back?.offsetParent ? back : document.getElementById('more-btn')).focus({ preventScroll: true }); return; }
    if (drawn === id) return sync();
    drawn = id;
    const rows = here().filter((p) => p.page === id);
    page.innerHTML = `<header><button type="button" class="btn soft" data-close>${SC.iconI('left')}${h(t('Back to map'))}</button><h1 id="st-title" tabindex="-1">${h(t('Settings'))}</h1></header>
      <nav aria-label="${h(t('Settings'))}">${PAGES.map(([x, name]) => `<a href="${h(address(x))}" data-page="${x}"${x === id ? ' aria-current="page"' : ''}>${h(t(name))}</a>`).join('')}</nav>
      <div class="sp-body"><div class="sp-in"><h2>${h(t(PAGES.find((x) => x[0] === id)[1]))}</h2>
      ${id === 'about' ? about() : rows.map((p) => `<div class="sp-row"><span>${h(t(p.name))}${p.hint ? `<small>${h(t(p.hint))}</small>` : ''}</span>${control(p, 'page')}</div>`).join('')}
      ${id === 'map' ? `<div class="sp-acts"><button type="button" class="btn soft" data-look="PLAIN">${h(t('Plainest map'))}</button><button type="button" class="btn soft" data-look="LOOK">${h(t('Back to normal'))}</button></div><p>${h(t('Plainest map: names only, lines on hover, no dots and no ask bar.'))}</p>` : ''}
      ${id === 'appearance' ? `<p><button type="button" class="btn soft" data-keys>${h(t('Keyboard shortcuts'))}</button></p>` : ''}</div></div>`;
    if (!was) page.querySelector('#st-title').focus({ preventScroll: true });
    else page.querySelector('nav [aria-current]')?.focus({ preventScroll: true });
  }
  page.addEventListener('change', change);
  page.addEventListener('click', (ev) => {
    const link = ev.target.closest('[data-page]'), set = ev.target.closest('[data-look]');
    if (link && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) { ev.preventDefault(); if (link.dataset.page !== current()) go(link.dataset.page); }
    else if (set) SC.setLook(SC[set.dataset.look]);
    else if (ev.target.closest('[data-keys]')) window.FloorplanShortcuts?.();
    else if (ev.target.closest('[data-close]')) close();
  });
  for (const e of ['popstate', 'hashchange']) addEventListener(e, () => { if (!current()) ours = 0; draw(); });
  // the map's own keys stay out of the page; Escape leaves it
  addEventListener('keydown', (ev) => {
    if (page.hidden || document.querySelector('#modal.open')) return;
    if (ev.key === 'Escape') { ev.preventDefault(); close(); }
    ev.stopImmediatePropagation();
  }, true);
  SC.on('ready', draw);

  const row = (id, label, svg, order, onClick) => SC.addHeaderButton({ id, label, svg, more: true, group: 'app', order, onClick });
  row('settings-btn', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>', 0, () => go('appearance'));
  row('news-btn', 'What’s new', '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>', 2, () => { go('about'); page.querySelector('#st-news').scrollIntoView(); });
  row('about-btn', 'About Floorplan', '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', 3, () => go('about'));
})();
