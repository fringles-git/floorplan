// The map's own words in its language. The build puts the labels in graph.meta.labels, keyed by their English text;
// an English map has none and this does nothing. Only the viewer's own controls are touched, and only where the whole
// text is a known label, so names from the codebase stay as they are and anything untranslated stays English.
(() => {
  const SC = window.Floorplan;
  if (!SC) return;
  const dict = SC.graph.meta?.labels;
  const t = (english) => (dict && Object.prototype.hasOwnProperty.call(dict, english) && typeof dict[english] === 'string' && dict[english]) || english;
  window.FloorplanI18n = { t };
  if (!dict) return;
  document.documentElement.lang = SC.graph.meta.language || 'en';

  // where the viewer's own text lives: controls, headings, menus, the tour card, concept callouts
  const TEXT = 'header button, header button span, header .menu .lh, #legend .lh, #legend legend, #legend label, #legend label span, #legend small, #palette .hint span, #panel h3, #panel .stats span, #panel button, #ask-sheet .sh button, #saved button, #saved p, #tour button, #modal button, #modal label span, #modal small, #modal h3, .ex-group h4, .ex-group button, .mt-head strong, .mt-head small, .mt-status, #map-tools-status, .cc b, .cc p, .dv-h, #view-toggle legend, #view-toggle label span';
  const ATTRS = ['title', 'aria-label', 'placeholder'];
  const attrSelector = 'header [title], header [aria-label], header [placeholder], #palette [placeholder], #ask-input, #panel-resize, #tour [title], #tour [aria-label], #modal [aria-label], #ask-sheet .sh [title], #saved [title], #saved [aria-label], #view-toggle [title], .ex-group[aria-label]';
  // names written by people or taken from the code, inside places that otherwise hold the viewer's words
  const authored = (el) => !!el.closest('#crumbs button:not([data-root]), header .menu') && !el.matches('header .menu .lh');
  function textOf(el) {
    if (authored(el)) return;
    for (const node of el.childNodes) {
      if (node.nodeType !== 3) continue;
      const raw = node.nodeValue, key = raw.trim();
      if (!key) continue;
      const to = t(key);
      if (to !== key) node.nodeValue = raw.replace(key, () => to);
    }
  }
  function pass() {
    for (const el of document.querySelectorAll(TEXT)) textOf(el);
    for (const el of document.querySelectorAll(attrSelector)) for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v || authored(el)) continue;
      const to = t(v);
      if (to !== v) el.setAttribute(a, to);
    }
  }
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; pass(); }); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  pass();
})();
