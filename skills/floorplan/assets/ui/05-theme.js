// The theme: Auto (follows your device), Light or Dark, chosen on the Settings page (65-settings.js) or with T, which goes
// Auto -> Light -> Dark -> Auto. The choice is remembered on this device. The theme itself is picked by a tiny script at the
// top of viewer.html, before anything is drawn, so the page never flashes the wrong colours.
(() => {
  const SC = window.Floorplan;
  const T = window.floorplanTheme;
  if (!SC || !T) return;
  const WORD = { auto: 'Auto', light: 'Light', dark: 'Dark' };
  const NEXT = { auto: 'light', light: 'dark', dark: 'auto' };

  const style = document.createElement('style');
  style.textContent = '.theme-status { position: fixed; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }';
  document.head.appendChild(style);

  // read out by screen readers when the theme changes
  const status = document.createElement('span');
  status.className = 'theme-status';
  status.setAttribute('role', 'status');
  document.body.appendChild(status);

  window.FloorplanThemeNext = () => {
    const next = NEXT[T.get()];
    T.set(next);
    status.textContent = `Theme is now ${next === 'auto' ? 'Auto, following your device' : WORD[next]}.`;
    SC.toast(`Theme: ${WORD[next]}`);
  };
})();
