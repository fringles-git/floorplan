// The rest of the More menu: how plain the map is, the keyboard shortcuts, what's new, and what this app is.
(() => {
  const SC = window.Floorplan;
  if (!SC) return;
  const { h } = SC;
  const REPO = 'https://github.com/fringles-git/floorplan', ORIGINAL = 'https://github.com/haydenschmitty/floorplan';
  const CHANGELOG = `${REPO}/blob/main/CHANGELOG.md`;

  const style = document.createElement('style');
  style.textContent = `
    #more-menu .mm-line { height: 1px; margin: 6px 12px; background: var(--hair); }
    .st-row { display: flex; align-items: center; justify-content: space-between; gap: 10px 20px; flex-wrap: wrap; padding: 12px 0; border-top: 1px solid var(--hair); }
    .st-row:first-child { border-top: 0; }
    .st-row > span { color: var(--text); font-size: 14px; }
    .st-row small { display: block; margin-top: 2px; color: var(--text-3); font-size: 12.5px; }
    .st-seg { display: inline-flex; gap: 2px; padding: 3px; margin: 0; border: 0; border-radius: 999px; background: rgba(var(--ink), .06); }
    .st-seg label { position: relative; display: grid; place-items: center; min-height: 32px; padding: 0 14px; border-radius: 999px; font-size: 13px; color: var(--text-3); cursor: pointer; transition: background .15s var(--ease), color .15s var(--ease); }
    .st-seg input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
    .st-seg label:hover { color: var(--text); }
    .st-seg label:has(:checked) { background: var(--surface); color: var(--text); box-shadow: 0 1px 2px rgba(0, 0, 0, .18); }
    .st-seg label:has(:focus-visible) { outline: 2px solid var(--ring); outline-offset: 1px; }
    .ks { display: grid; grid-template-columns: auto 1fr; gap: 10px 18px; margin: 4px 0 0; align-items: center; }
    .ks dt { display: flex; gap: 4px; }
    .ks dd { margin: 0; color: var(--text-2); font-size: 14px; }
    .ks kbd { min-width: 24px; padding: 3px 8px; border-radius: 7px; background: rgba(var(--ink), .08); color: var(--text); font: 12px var(--mono); text-align: center; }
    .ab p { margin: 0 0 12px; }
    .ab a { color: var(--text); text-underline-offset: 3px; }
    .ab .ab-v { color: var(--text-3); font-size: 13px; font-variant-numeric: tabular-nums; }
    @media (pointer: coarse) { .st-seg label { min-height: 44px; } }
  `;
  document.head.appendChild(style);

  const ROWS = [
    ['cards', 'Cards', 'Names only makes them smaller, so more of the map fits', [['full', 'Detailed'], ['min', 'Names only']]],
    ['lines', 'Connection lines', 'On hover shows the ones that touch the card you point at or select', [['all', 'Always'], ['hover', 'On hover'], ['none', 'Hidden']]],
    ['dots', 'Dotted background', '', [[true, 'On'], [false, 'Off']]],
    ['ask', 'Ask bar', 'It comes back when you choose “Ask about this”', [[true, 'Shown'], [false, 'Hidden']]],
    ['missing', 'What’s missing, on the real app', 'Planned parts that don’t exist yet, as dashed cards', [[true, 'Shown'], [false, 'Hidden']]],
    ['extras', 'What wasn’t planned, on the blueprint', 'Files that exist without being in the plan, as dotted cards', [[true, 'Shown'], [false, 'Hidden']]],
  ].filter(([key]) => (key !== 'ask' || !SC.exported) && (!['missing', 'extras'].includes(key) || SC.gap));

  function settings() {
    const now = SC.look();
    const html = ROWS.map(([key, name, hint, choices]) => `<div class="st-row"><span id="st-${key}">${h(name)}${hint ? `<small>${h(hint)}</small>` : ''}</span>
      <fieldset class="st-seg" aria-labelledby="st-${key}">${choices.map(([value, label], i) => `<label><input type="radio" name="st-${key}" data-key="${key}" data-i="${i}"${now[key] === value ? ' checked' : ''}><span>${h(label)}</span></label>`).join('')}</fieldset></div>`).join('');
    const show = () => { const look = SC.look(); for (const x of dialog.el.querySelectorAll('[data-key]')) x.checked = ROWS.find((r) => r[0] === x.dataset.key)[3][+x.dataset.i][0] === look[x.dataset.key]; };
    const dialog = SC.modal({ title: 'Settings', html, actions: [
      { label: 'Plainest map', keepOpen: true, onClick: () => { SC.setLook(SC.PLAIN); show(); } },
      { label: 'Back to normal', keepOpen: true, onClick: () => { SC.setLook(SC.LOOK); show(); } },
    ] });
    dialog.el.addEventListener('change', (ev) => {
      const { key, i } = ev.target.dataset;
      if (key) SC.setLook({ [key]: ROWS.find((r) => r[0] === key)[3][+i][0] });
    });
  }

  const KEYS = [
    [['/'], 'Search'], [['H'], 'What is this part?'], [['Enter'], 'Go inside the selected card'], [['⌫'], 'Up one level'],
    [['F'], 'Fit the map on screen'], [['+', '−'], 'Zoom'], [['P'], 'Show or hide the details panel'], [['L'], 'Pick out one kind of part'],
    [['R'], 'Trace a path between two cards'], [['M'], 'Small overview map'], [['S'], 'Change the visual style'], [['T'], 'Change the theme'], [['E'], 'Export'], [['Esc'], 'Close, stop or clear'],
  ];
  const shortcuts = () => SC.modal({ title: 'Keyboard shortcuts', html: `<dl class="ks">${KEYS.map(([keys, what]) => `<dt>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</dt><dd>${h(what)}</dd>`).join('')}</dl>` });

  const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${h(text)}</a>`;
  const about = () => SC.modal({
    title: 'About Floorplan',
    html: `<div class="ab"><p class="ab-v">Version ${h(SC.version || 'unknown')}</p>
      <p>Floorplan draws a map of a codebase in plain words: its parts, files and endpoints, and how they connect.</p>
      <p>${link(CHANGELOG, 'What’s new')} · ${link(REPO, 'Source code')}</p>
      <p>A fork of ${link(ORIGINAL, 'Floorplan by Hayden Smith')}, MIT licence.</p></div>`,
  });

  const line = () => { const x = document.createElement('div'); x.className = 'mm-line'; document.getElementById('more-menu').appendChild(x); };
  const add = (id, label, svg, onClick) => SC.addHeaderButton({ id, label, svg, more: true, onClick });
  line();
  add('settings-btn', 'Settings', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', settings);
  add('keys-btn', 'Keyboard shortcuts', '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>', shortcuts);
  line();
  add('news-btn', 'What’s new', '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>', () => SC.openWindow(CHANGELOG));
  add('about-btn', 'About Floorplan', '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', about);
})();
