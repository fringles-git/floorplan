// The keyboard shortcuts: a row in the More menu, and a button on the Settings page (65-settings.js).
(() => {
  const SC = window.Floorplan;
  if (!SC) return;
  const { h } = SC;

  const style = document.createElement('style');
  style.textContent = `
    .ks { display: grid; grid-template-columns: auto 1fr; gap: 10px 18px; margin: 4px 0 0; align-items: center; }
    .ks dt { display: flex; gap: 4px; }
    .ks dd { margin: 0; color: var(--text-2); font-size: 14px; }
    .ks kbd { min-width: 24px; padding: 3px 8px; border-radius: 7px; background: rgba(var(--ink), .08); color: var(--text); font: 12px var(--mono); text-align: center; }
  `;
  document.head.appendChild(style);

  const KEYS = [
    [['/'], 'Search'], [['H'], 'What is this part?'], [['Enter'], 'Go inside the selected card'], [['⌫'], 'Up one level'],
    [['F'], 'Fit the map on screen'], [['+', '−'], 'Zoom'], [['P'], 'Show or hide the details panel'], [['L'], 'Pick out one kind of part'],
    [['R'], 'Trace a path between two cards'], [['M'], 'Small overview map'], [['S'], 'Change the map style'], [['T'], 'Change the theme'], [['E'], 'Export'], [['Esc'], 'Close, stop or clear'],
  ];
  const shortcuts = () => SC.modal({ title: 'Keyboard shortcuts', html: `<dl class="ks">${KEYS.map(([keys, what]) => `<dt>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</dt><dd>${h(what)}</dd>`).join('')}</dl>` });
  window.FloorplanShortcuts = shortcuts;
  SC.addHeaderButton({ id: 'keys-btn', label: 'Keyboard shortcuts', svg: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>', more: true, group: 'app', order: 1, onClick: shortcuts });
})();
