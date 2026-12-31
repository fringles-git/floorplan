// Static visual exports use only browser SVG, Canvas, Blob, and Clipboard APIs.
(() => {
  const SC = window.Floorplan;
  const Core = window.FloorplanExportCore;
  if (!SC || !Core) return;

  const G = SC.graph;
  const S = window.FLOORPLAN_SERVER;
  const svgDataUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const PLAN = !!G.meta.blueprint;
  const CMD = 'node floorplan/serve.mjs --export';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const menuId = 'floorplan-export-menu';
  const button = SC.addHeaderButton({
    id: 'btn-export',
    label: 'Export',
    icon: 'export',
    more: true,
    group: 'do',
    order: 0,
    key: 'E',
    title: 'Export this map (E)',
    onClick: () => (menu.hidden ? openMenu() : closeMenu(true)),
  });
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-controls', menuId);
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-keyshortcuts', 'E');

  const style = document.createElement('style');
  style.textContent = `
#${menuId} { position: fixed; z-index: 45; top: calc(var(--hh, 64px) + 4px); right: 12px; width: min(340px, calc(100vw - 24px)); max-height: min(78vh, 640px); overflow: auto; scrollbar-width: thin; scrollbar-color: rgba(var(--ink), .25) transparent; padding: 8px; border-radius: 16px; }
#${menuId}[hidden] { display: none; }
#${menuId} .ex-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px 10px; }
#${menuId} .ex-head strong { display: block; font-size: 13px; font-weight: 600; }
#${menuId} .ex-head span { display: block; margin-top: 2px; color: var(--text-3); font-size: 11.5px; }
#${menuId} kbd { color: var(--text-3); font: 11px var(--mono); background: rgba(var(--ink), .06); border-radius: 6px; padding: 2px 6px; }
#${menuId} .ex-group { padding: 6px 0; border-top: 1px solid var(--hair); }
#${menuId} .ex-label { display: block; padding: 3px 10px 5px; color: var(--text-3); font-size: 10px; font-weight: 650; letter-spacing: .08em; text-transform: uppercase; }
#${menuId} button { display: flex; align-items: center; width: 100%; min-height: 39px; gap: 12px; padding: 7px 10px; border: 0; border-radius: 10px; background: transparent; color: var(--text); text-align: left; cursor: pointer; }
#${menuId} button:hover, #${menuId} button:focus-visible { background: rgba(var(--ink), .07); outline: none; }
#${menuId} button:disabled { opacity: .4; cursor: default; }
#${menuId} button[hidden] { display: none; }
#${menuId} .ex-copy { min-width: 0; }
#${menuId} strong { display: block; font-size: 12.5px; font-weight: 500; }
#${menuId} small { display: block; margin-top: 2px; color: var(--text-3); font-size: 11px; line-height: 1.35; }
.xp-opts { display: flex; flex-direction: column; gap: 2px; margin: 14px -12px 4px; }
.xp-opt { display: flex; gap: 12px; align-items: flex-start; padding: 10px 12px; border-radius: 12px; cursor: pointer; }
.xp-opt:hover { background: rgba(var(--ink), .05); }
.xp-opt input { margin: 3px 0 0; width: 16px; height: 16px; accent-color: var(--accent); flex: none; cursor: pointer; }
.xp-opt b { display: block; font-weight: 500; color: var(--text); }
.xp-opt span { display: block; font-size: 12.5px; color: var(--text-3); line-height: 1.5; }
.xp-opt.warn span { color: var(--warn-text); }
.xp-opt.none, .xp-opt.none input { cursor: default; }
.xp-opt.none:hover { background: none; }
.xp-opt.none b { color: var(--text-3); }
#modal .xp-note { font-size: 12.5px; color: var(--text-3); line-height: 1.55; margin-top: 10px; }
.xp-err { font-size: 12.5px; color: var(--warn-text); background: var(--warn-bg); border-radius: 10px; padding: 8px 12px; margin-top: 10px; }
#${menuId} .ex-hint { margin-left: auto; white-space: nowrap; color: var(--text-3); font-size: 10.5px; }
@media (max-width: 700px) { #${menuId} { left: 8px; right: 8px; top: calc(var(--hh, 56px) + 4px); width: auto; max-height: 64vh; } }
`;
  document.head.appendChild(style);

  // what an interactive copy can hold; the health check is listed even when it is empty, so its absence is never a puzzle
  const htmlParts = [
    { id: 'flows', label: 'Flows and the tour', hint: 'The guided walkthroughs, including ones you requested.', on: true, has: G.flows.length > 0 || (G.tour || []).length > 0 || (G.autoTour || []).length > 0 || (G.domains || []).length > 0 },
    { id: 'notes', label: 'Notes pinned to files', hint: 'The notes shown on file cards.', on: true, has: G.files.some((f) => f.note) },
    { id: 'recent', label: 'Recent work', hint: 'What was just changed, and why.', on: false, has: !!G.recent?.items?.length },
    PLAN
      ? { id: 'health', label: 'Design review', hint: 'The decisions the plan still leaves open.', on: false, has: !!G.health?.issues?.length }
      : { id: 'health', label: 'Health check', hint: 'Lists endpoints anyone can use and file locations of secrets, never their values. Only include it for people you trust.', on: false, warn: true, has: !!G.health?.issues?.length || Object.values(G.health?.architecture?.counts || {}).some(Boolean) },
  ].filter((part) => part.has || part.id === 'health');
  const choices = htmlParts.some((part) => part.has) && htmlParts.map((part) => part.label.toLowerCase()).join(', ');

  const menu = document.createElement('div');
  menu.id = menuId;
  menu.className = 'menu glass';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Export map');
  menu.hidden = true;
  menu.innerHTML = `
    <div class="ex-head"><div><strong>Export</strong><span>${SC.exported ? 'A picture of this view' : 'An interactive copy, or a picture of this view'}</span></div><kbd>E</kbd></div>
    ${SC.exported ? '' : `<section class="ex-group" role="group" aria-label="Whole map">
      <span class="ex-label">Whole map</span>
      <button type="button" role="menuitem" tabindex="-1" data-export="html-copy"><span class="ex-copy"><strong>Interactive copy</strong><small>${!S ? 'One HTML file to send to anyone; needs a command, shown next' : choices ? `Choose what to include: ${SC.h(choices)}` : 'One HTML file to send to anyone, without your source code'}</small></span></button>
    </section>`}
    <section class="ex-group" role="group" aria-label="Share">
      <span class="ex-label">Share</span>
      <button type="button" role="menuitem" tabindex="-1" data-export="route-card" hidden disabled><span class="ex-copy"><strong>Route Share Card</strong><small>Active guided flow or directed route · 1200×630 PNG</small></span></button>
      <button type="button" role="menuitem" tabindex="-1" data-export="reach-card" hidden disabled><span class="ex-copy"><strong>Reach Share Card</strong><small>Active Diff overlay or authored reach · 1200×630 PNG</small></span></button>
      <button type="button" role="menuitem" tabindex="-1" data-export="copy-png"><span class="ex-copy"><strong>Copy PNG to clipboard</strong><small>Copies a 2× image of the current map</small></span></button>
    </section>
    <section class="ex-group" role="group" aria-label="Image">
      <span class="ex-label">Image</span>
      <button type="button" role="menuitem" tabindex="-1" data-export="png"><span class="ex-copy"><strong>PNG</strong><small>Lossless raster · 2× DPR</small></span></button>
      <button type="button" role="menuitem" tabindex="-1" data-export="jpeg"><span class="ex-copy"><strong>JPEG</strong><small>Compact raster · 2× DPR</small></span></button>
      <button type="button" role="menuitem" tabindex="-1" data-export="webp"><span class="ex-copy"><strong>WebP</strong><small>Modern raster · 2× DPR</small></span></button>
    </section>
    <section class="ex-group" role="group" aria-label="Vector">
      <span class="ex-label">Vector</span>
      <button type="button" role="menuitem" tabindex="-1" data-export="svg-auto"><span class="ex-copy"><strong>SVG · Auto</strong><small>Follows the viewer's light or dark preference</small></span></button>
      <button type="button" role="menuitem" tabindex="-1" data-export="svg-light"><span class="ex-copy"><strong>SVG · Light</strong><small>Light theme, fixed in the exported file</small></span></button>
      <button type="button" role="menuitem" tabindex="-1" data-export="svg-dark"><span class="ex-copy"><strong>SVG · Dark</strong><small>Dark theme, fixed in the exported file</small></span></button>
    </section>`;
  document.body.appendChild(menu);


  function closeMenu(restoreFocus = false) {
    menu.hidden = true;
    menu.classList.remove('open');
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) (button.offsetParent ? button : document.getElementById('more-btn') || button).focus(); // its row in the More menu may be put away
  }

  function openMenu() {
    syncShareItems();
    window.FloorplanMapTools?.closePanels?.();
    menu.hidden = false;
    menu.classList.add('open'); // .menu is display: none until .open
    button.setAttribute('aria-expanded', 'true');
    menu.querySelector('button:not([hidden]):not(:disabled)')?.focus();
  }

  function visibleFlow() {
    const active = SC.state.flow;
    const steps = active?.f?.steps || [];
    if (steps.length < 2) return null;
    const visible = new Set(SC.state.view?.visible || []);
    const display = (ref) => {
      if (!ref || ref === 'root') return null;
      return SC.chain(ref).find((item) => visible.has(item)) || null;
    };
    const refs = steps.map((step) => display(step.ref || step.id));
    const items = [...new Set(refs.filter(Boolean))];
    if (items.length < 2) return null;
    const pairs = [];
    for (let i = 0; i < refs.length - 1; i++) {
      if (refs[i] && refs[i + 1] && refs[i] !== refs[i + 1]) pairs.push([refs[i], refs[i + 1]]);
    }
    return { flow: active.f, items, pairs, last: refs.filter(Boolean).at(-1) };
  }

  function visibleDiff() {
    const svg = document.getElementById('svg');
    if (!G.diffOverlay || !svg?.classList.contains('diff')) return null;
    const nodes = [...svg.querySelectorAll('.node.diff-hit[data-map-item]')];
    return nodes.length ? { nodes, overlay: G.diffOverlay } : null;
  }

  function syncShareItems() {
    const route = menu.querySelector('[data-export="route-card"]');
    const reach = menu.querySelector('[data-export="reach-card"]');
    if (route) { route.hidden = !visibleFlow() && !window.FloorplanMapTools?.routeSnapshot?.(); route.disabled = route.hidden; }
    if (reach) { reach.hidden = !visibleDiff() && !window.FloorplanMapTools?.reachSnapshot?.(); reach.disabled = reach.hidden; }
  }

  function closeHtmlExport() {
    if (!S) {
      SC.modal({
        title: 'Export a copy',
        html: `<p>Exporting an interactive copy needs the map’s server. Run this in the project folder:</p><pre>node floorplan/serve.mjs --export</pre>`,
        actions: [{ label: 'Copy command', primary: true, icon: 'copy', onClick: () => {
          SC.copy(CMD).then((ok) => { if (ok) SC.toast('Copied'); });
        } }],
      });
      return;
    }
    const modal = SC.modal({
      title: 'Export a copy',
      html: `<p>One HTML file with the whole map, to send to anyone. It opens in any browser with nothing to install, and has no Ask bar.</p>
        ${htmlParts.length ? `<div class="xp-opts">${htmlParts.map((part) => `<label class="xp-opt${!part.has ? ' none' : part.warn ? ' warn' : ''}"><input type="checkbox" data-xp="${part.id}"${!part.has ? ' disabled' : part.on ? ' checked' : ''}><div><b>${SC.h(part.label)}</b><span>${part.has ? SC.h(part.hint) : 'Nothing found'}</span></div></label>`).join('')}</div>` : ''}
        <p class="xp-note">It shows how ${SC.h(G.project.name)} is put together: every part, file and endpoint, and the names of functions inside, but not the code itself.</p>
        <div class="xp-err" hidden></div>`,
      actions: [{ label: 'Download', primary: true, icon: 'export', keepOpen: true, onClick: (close) => { downloadHtml(modal.el, close); } }],
    });
  }

  async function downloadHtml(el, close) {
    const err = el.querySelector('.xp-err');
    const include = [...el.querySelectorAll('[data-xp]')].filter((input) => input.checked).map((input) => input.dataset.xp);
    const flows = G.flows.filter((flow) => flow.custom).map((flow) => ({ id: flow.id, title: flow.title, description: flow.description, steps: flow.steps }));
    try {
      const response = await fetch('/api/export', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-floorplan-token': S.token },
        body: JSON.stringify({ include, flows }),
      });
      if (response.status === 403) throw new Error('The map’s server restarted. Reload the page and try again.');
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'The map’s server could not export it.');
      const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '')?.[1] || 'floorplan-map.html';
      downloadBlob(await response.blob(), name);
      close();
      SC.toast(`Downloaded ${name}`);
    } catch (error) {
      err.hidden = false;
      err.textContent = error.message === 'Failed to fetch'
        ? 'Couldn’t reach the map’s server. Reopen the floorplan and try again.'
        : error.message;
    }
  }

  function collectInlineStyles() {
    return [...document.querySelectorAll('style')].map((element) => element.textContent || '').join('\n');
  }

  function collectThemeVariables(theme) {
    const root = document.documentElement;
    const original = root.getAttribute('data-theme');
    const names = new Set((collectInlineStyles().match(/--[a-zA-Z0-9-]+(?=\s*:)/g) || []));
    try {
      root.setAttribute('data-theme', theme);
      const computed = getComputedStyle(root);
      for (let i = 0; i < computed.length; i++) {
        const name = computed.item(i);
        if (name.startsWith('--')) names.add(name);
      }
      const values = {};
      for (const name of names) {
        const value = computed.getPropertyValue(name).trim();
        if (value) values[name] = value;
      }
      return values;
    } finally {
      if (original === null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', original);
    }
  }

  function exportCss() {
    return `
svg.fp-export { overflow: visible; color: var(--text); font-family: var(--sans); font-size: 13.5px; }
svg.fp-export *, svg.fp-export *::before, svg.fp-export *::after { animation: none !important; transition: none !important; }
svg.fp-export .fp-export-bg { fill: var(--bg); }
svg.fp-export.fp-no-diff .diff-depth, svg.fp-export.fp-overview .arch-count { display: none !important; }
svg.fp-export.fp-no-diff .card.diff-changed, svg.fp-export.fp-no-diff .card.diff-impacted { box-shadow: var(--shadow-card) !important; }
svg.fp-export:not(.fp-no-diff) .card.diff-changed { box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--k-http) 72%, transparent), var(--shadow-card); }
svg.fp-export:not(.fp-no-diff) .card.diff-impacted { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--k-http) 38%, transparent), var(--shadow-card); }
svg.fp-export.fp-no-recent .rw { display: none !important; }
svg.fp-export.fp-no-recent .card.recent, svg.fp-export.fp-no-recent .card.recent-in { box-shadow: var(--shadow-card) !important; }
svg.fp-export[data-share-route] .node:not([data-share-route-match]), svg.fp-export[data-share-route] .edge:not([data-share-route-match]),
svg.fp-export[data-share-reach] .node:not([data-share-reach-match]), svg.fp-export[data-share-reach] .edge:not([data-share-reach-match]) { opacity: .16 !important; }
svg.fp-export[data-share-route] .node[data-share-route-match], svg.fp-export[data-share-reach] .node[data-share-reach-match] { opacity: 1 !important; }
svg.fp-export[data-share-route] .node[data-share-route-match] .card > *, svg.fp-export[data-share-reach] .node[data-share-reach-match] .card > * { opacity: 1 !important; }
svg.fp-export[data-share-route] .edge[data-share-route-match], svg.fp-export[data-share-reach] .edge[data-share-reach-match] { opacity: 1 !important; }
svg.fp-export [data-share-route-origin] .card, svg.fp-export [data-share-reach-origin] .card { box-shadow: 0 0 0 2px var(--k-http), var(--shadow-lift) !important; }
svg.fp-export [data-share-route-match] .trace, svg.fp-export [data-share-reach-match] .trace { stroke-opacity: 1 !important; stroke-width: 2.4px !important; }
`;
  }

  function serializeSvg(theme = 'current', requestedScale = 1, decorate = null) {
    const live = document.getElementById('svg');
    const bounds = SC.state.bounds;
    if (!live || !bounds || !Number.isFinite(bounds.w) || !Number.isFinite(bounds.h) || bounds.w <= 0 || bounds.h <= 0) {
      throw new Error('The map is not ready to export yet.');
    }
    const size = Core.rasterSize(bounds.w, bounds.h, requestedScale);
    const clone = live.cloneNode(true);
    const viewport = clone.querySelector('#viewport');
    if (!viewport) throw new Error('The map diagram is incomplete.');
    viewport.style.removeProperty('transform');
    viewport.classList.remove('anim');
    clone.querySelectorAll('.flowfx, animate, animateMotion, set').forEach((element) => element.remove());
    // how far along the plan is stays on this computer: a picture has no status marks, and no cards from the other side
    const ghosts = new Set([...clone.querySelectorAll('.node[data-ghost]')].map((node) => node.getAttribute('data-map-item')));
    clone.querySelectorAll('.gap-b, .node[data-ghost]').forEach((element) => element.remove());
    if (ghosts.size) clone.querySelectorAll('.edge[data-map-from]').forEach((edge) => { if (ghosts.has(edge.getAttribute('data-map-from')) || ghosts.has(edge.getAttribute('data-map-to'))) edge.remove(); });
    clone.querySelectorAll('.gap-dim').forEach((node) => node.classList.remove('gap-dim'));
    clone.querySelectorAll('[class*="gap-"]').forEach((card) => card.classList.remove(...[...card.classList].filter((name) => name.startsWith('gap-'))));
    clone.setAttribute('xmlns', SVG_NS);
    clone.setAttribute('viewBox', `0 0 ${bounds.w} ${bounds.h}`);
    clone.setAttribute('width', String(size.width));
    clone.setAttribute('height', String(size.height));
    clone.style.width = `${size.width}px`;
    clone.style.height = `${size.height}px`;
    clone.classList.add('fp-export');
    clone.classList.toggle('fp-no-diff', document.body.classList.contains('no-diff'));
    clone.classList.toggle('fp-overview', document.documentElement.dataset.persona === 'overview'); // the page's own rule needs <html>, which an export leaves behind
    clone.classList.toggle('fp-no-recent', document.body.classList.contains('no-recent'));

    const background = document.createElementNS(SVG_NS, 'rect');
    background.setAttribute('class', 'fp-export-bg');
    background.setAttribute('x', '0');
    background.setAttribute('y', '0');
    background.setAttribute('width', String(bounds.w));
    background.setAttribute('height', String(bounds.h));
    clone.insertBefore(background, clone.firstChild);
    if (decorate) decorate(clone);

    const mode = theme === 'current' ? (document.documentElement.getAttribute('data-theme') || 'dark') : theme;
    const darkVars = collectThemeVariables('dark');
    const lightVars = collectThemeVariables('light');
    if (mode === 'auto') clone.removeAttribute('data-theme');
    else clone.setAttribute('data-theme', mode);
    const embeddedStyle = document.createElementNS(SVG_NS, 'style');
    embeddedStyle.textContent = `${collectInlineStyles()}\n${Core.themeCss(mode, darkVars, lightVars)}\n${exportCss()}`;
    clone.insertBefore(embeddedStyle, clone.firstChild);
    const svgString = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
    return { svgString, width: size.width, height: size.height };
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function safeName(suffix) {
    const name = String(G.project.name || 'floorplan').normalize('NFKC')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 80) || 'floorplan';
    return `${name}-${suffix}`;
  }

  function canvasBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((blob) => {
          if (!blob) { reject(new Error('The browser could not encode this image.')); return; }
          if (blob.type && blob.type !== mime) { reject(new Error(`This browser cannot export ${mime.split('/')[1].toUpperCase()}.`)); return; }
          resolve(blob);
        }, mime, quality);
      } catch (error) { reject(error); }
    });
  }

  async function rasterizeSvg(data, mime, quality) {
    const url = svgDataUrl(data.svgString); // a data: URL: Chrome taints the canvas for a blob: SVG with foreignObject
    try {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('The browser could not render the SVG image.'));
        image.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = data.width;
      canvas.height = data.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas rendering is unavailable in this browser.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return await canvasBlob(canvas, mime, quality);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function exportImage(format) {
    const theme = format === 'svg-auto' ? 'auto' : format === 'svg-light' ? 'light' : format === 'svg-dark' ? 'dark' : 'current';
    if (format.startsWith('svg-')) {
      const data = serializeSvg(theme, 1);
      const variant = theme === 'auto' ? '' : `-${theme}`;
      downloadBlob(new Blob([data.svgString], { type: 'image/svg+xml;charset=utf-8' }), safeName(`map${variant}.svg`));
      SC.toast(`Downloaded ${safeName(`map${variant}.svg`)}`);
      return;
    }
    const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
    const data = serializeSvg('current', 2);
    const blob = await rasterizeSvg(data, mime, format === 'png' ? undefined : .94);
    const name = safeName(`map.${format}`);
    downloadBlob(blob, name);
    SC.toast(`Downloaded ${name}`);
  }

  function runSafely(task) {
    try {
      Promise.resolve(task()).catch(showExportError);
    } catch (error) { showExportError(error); }
  }

  function showExportError(error) {
    const message = error?.name === 'SecurityError'
      ? 'The browser blocked canvas access. Try downloading SVG instead.'
      : String(error?.message || 'The export could not be completed.').slice(0, 220);
    SC.toast(`Export failed: ${message}`);
  }

  function downloadPng(blob, message) {
    const name = safeName('map.png');
    downloadBlob(blob, name);
    SC.toast(message || `Downloaded ${name}`);
  }

  function copyPng() {
    let pending;
    try { pending = rasterizeSvg(serializeSvg('current', 2), 'image/png'); }
    catch (error) { showExportError(error); return; }
    const fallback = () => pending.then((blob) => downloadPng(blob, 'Clipboard unavailable; downloaded the PNG instead.')).catch(showExportError);
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      fallback();
      return;
    }
    try {
      const write = navigator.clipboard.write([new ClipboardItem({ 'image/png': pending })]);
      Promise.resolve(write).then(() => SC.toast('PNG copied to clipboard.')).catch(fallback);
    } catch {
      fallback();
    }
  }

  function flowSnapshot() {
    const active = visibleFlow();
    if (!active) return null;
    const nodes = [...document.querySelectorAll('#svg .node[data-map-item]')];
    const edges = [...document.querySelectorAll('#svg .edge[data-map-from][data-map-to]')];
    const nodeIds = new Set(active.items);
    const matches = nodes.filter((node) => nodeIds.has(node.getAttribute('data-map-item')));
    const pairKey = (a, b) => [a, b].sort().join('\0');
    const pairs = new Set(active.pairs.map(([a, b]) => pairKey(a, b)));
    const matchedEdges = edges.filter((edge) => pairs.has(pairKey(edge.getAttribute('data-map-from'), edge.getAttribute('data-map-to'))));
    if (matches.length < 2) return null;
    return {
      ...active,
      nodeIds: matches.map((node) => node.getAttribute('data-map-item')),
      nodes: matches,
      edges: matchedEdges,
    };
  }

  // by id: the cards are in drawing order, which need not be the route's
  function markEnd(marks, id, which) {
    marks.find((node) => node.getAttribute('data-map-item') === id)?.setAttribute(`data-share-route-${which}`, '');
  }

  function decorateRoute(clone) {
    const trace = window.FloorplanMapTools?.routeSnapshot?.();
    if (trace) {
      clone.setAttribute('data-share-route', 'trace');
      const nodeIds = new Set(trace.nodeIds);
      const marks = [...clone.querySelectorAll('.node[data-map-item]')].filter((node) => nodeIds.has(node.getAttribute('data-map-item')));
      marks.forEach((node) => node.setAttribute('data-share-route-match', ''));
      markEnd(marks, trace.nodeIds[0], 'origin');
      markEnd(marks, trace.nodeIds.at(-1), 'end');
      const edgeIds = new Set(trace.edgeIds);
      const edgeMarks = [...clone.querySelectorAll('.edge[data-map-edge]')].filter((edge) => edgeIds.has(edge.getAttribute('data-map-edge')));
      edgeMarks.forEach((edge) => edge.setAttribute('data-share-route-match', ''));
      const start = SC.info(trace.start)?.name || 'Start';
      const end = SC.info(trace.end)?.name || 'End';
      return {
        title: `${G.project.name} · ${start} → ${end}`,
        summary: `Shortest directed map path · ${trace.hops} hops · static relationships, not a runtime trace`,
        label: 'ROUTE SHARE CARD',
        accent: '--k-http',
        nodeCount: marks.filter((node) => !node.getAttribute('data-map-item').startsWith('x:')).length,
        edgeCount: edgeMarks.length,
      };
    }
    const snapshot = flowSnapshot();
    if (!snapshot) throw new Error('Start a guided flow before creating a Route Share Card.');
    clone.setAttribute('data-share-route', 'flow');
    const nodeIds = new Set(snapshot.nodeIds);
    const marks = [...clone.querySelectorAll('.node[data-map-item]')].filter((node) => nodeIds.has(node.getAttribute('data-map-item')));
    marks.forEach((node) => node.setAttribute('data-share-route-match', ''));
    markEnd(marks, snapshot.items[0], 'origin');
    markEnd(marks, snapshot.last, 'end');
    const edgeIds = new Set(snapshot.edges.map((edge) => edge.getAttribute('data-map-edge')));
    const edgeMarks = [...clone.querySelectorAll('.edge[data-map-edge]')].filter((edge) => edgeIds.has(edge.getAttribute('data-map-edge')));
    edgeMarks.forEach((edge) => edge.setAttribute('data-share-route-match', ''));
    return {
      title: `${G.project.name} · ${snapshot.flow.title || 'Guided flow'}`,
      summary: `${snapshot.flow.steps.length} guided steps · a map walkthrough, not a runtime trace`,
      label: 'ROUTE SHARE CARD',
      accent: '--k-http',
      nodeCount: marks.filter((node) => !node.getAttribute('data-map-item').startsWith('x:')).length,
      edgeCount: edgeMarks.length,
    };
  }

  function decorateReach(clone) {
    const reach = window.FloorplanMapTools?.reachSnapshot?.();
    if (reach) {
      clone.setAttribute('data-share-reach', 'reach');
      const nodeIds = new Set(reach.nodeIds);
      const nodes = [...clone.querySelectorAll('.node[data-map-item]')].filter((node) => nodeIds.has(node.getAttribute('data-map-item')));
      nodes.forEach((node) => {
        node.setAttribute('data-share-reach-match', '');
        if (node.getAttribute('data-map-item') === reach.start) node.setAttribute('data-share-reach-origin', '');
      });
      const edgeIds = new Set(reach.edgeIds);
      const edges = [...clone.querySelectorAll('.edge[data-map-edge]')].filter((edge) => edgeIds.has(edge.getAttribute('data-map-edge')));
      edges.forEach((edge) => edge.setAttribute('data-share-reach-match', ''));
      const start = SC.info(reach.start)?.name || 'Selected card';
      const nodeCount = nodes.filter((node) => !node.getAttribute('data-map-item').startsWith('x:')).length;
      return {
        title: `${G.project.name} · Authored ${reach.direction} reach from ${start}`,
        summary: `${nodeCount} visible cards · ${edges.length} authored links · ${reach.hops} hops · not runtime impact`,
        label: 'REACH SHARE CARD',
        accent: '--k-http',
        nodeCount,
        edgeCount: edges.length,
      };
    }
    const live = visibleDiff();
    if (!live) throw new Error('Turn on Diff overlay before creating a Reach Share Card.');
    clone.setAttribute('data-share-reach', 'diff');
    const nodes = [...clone.querySelectorAll('.node.diff-hit[data-map-item]')];
    const matchedIds = new Set(nodes.map((node) => node.getAttribute('data-map-item')));
    nodes.forEach((node) => {
      node.setAttribute('data-share-reach-match', '');
      if (node.querySelector('.card.diff-changed')) node.setAttribute('data-share-reach-origin', '');
    });
    const edges = [...clone.querySelectorAll('.edge[data-map-from][data-map-to]')]
      .filter((edge) => matchedIds.has(edge.getAttribute('data-map-from')) && matchedIds.has(edge.getAttribute('data-map-to')));
    edges.forEach((edge) => edge.setAttribute('data-share-reach-match', ''));
    const overlay = live.overlay;
    const depth = (overlay.impactedNodes || []).reduce((max, item) => Math.max(max, Number(item.depth) || 0), 0);
    const nodeCount = nodes.filter((node) => !node.getAttribute('data-map-item').startsWith('x:')).length;
    return {
      title: `${G.project.name} · Static diff reach`,
      summary: `${overlay.changedFiles?.length || 0} changed files · ${depth} maximum dependency hops · not runtime impact`,
      label: 'REACH SHARE CARD',
      accent: '--k-http',
      nodeCount,
      edgeCount: edges.length,
    };
  }

  function fitText(context, value, maxWidth, initialSize, minSize, weight, family) {
    const chars = Array.from(String(value || '').trim());
    let text = chars.join('');
    let size = initialSize;
    const setFont = () => { context.font = `${weight} ${size}px ${family}`; };
    setFont();
    while (size > minSize && context.measureText(text).width > maxWidth) { size--; setFont(); }
    if (context.measureText(text).width <= maxWidth) return text;
    while (chars.length > 1 && context.measureText(`${chars.join('')}…`).width > maxWidth) chars.pop();
    return `${chars.join('')}…`;
  }

  function roundedRect(context, x, y, width, height, radius) {
    context.beginPath();
    if (typeof context.roundRect === 'function') context.roundRect(x, y, width, height, radius);
    else context.rect(x, y, width, height);
  }

  async function renderShareCard(decorate) {
    const frame = Core.SHARE_FRAME;
    let details;
    const source = serializeSvg('current', 2, (clone) => { details = decorate(clone); });
    const sourceUrl = svgDataUrl(source.svgString);
    try {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('The browser could not render the Share Card diagram.'));
        image.src = sourceUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = frame.width;
      canvas.height = frame.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas rendering is unavailable in this browser.');
      const rootStyle = getComputedStyle(document.documentElement);
      const token = (name, fallback) => rootStyle.getPropertyValue(name).trim() || fallback;
      const bg = token('--bg', '#0f0f0f'), surface = token('--surface', bg);
      const text = token('--text', '#ececec'), muted = token('--text-3', '#8b8b8b');
      const border = token('--hair-2', 'rgba(255,255,255,.12)');
      const accent = token(details.accent, '#7aa7ff');
      const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
      const fit = Core.fitDiagram(source.width, source.height, frame.diagram);
      context.fillStyle = bg;
      context.fillRect(0, 0, frame.width, frame.height);
      context.fillStyle = accent;
      context.fillRect(frame.padding, 28, 30, 3);
      context.fillStyle = muted;
      context.font = `650 11px ${family}`;
      context.textAlign = 'right';
      context.fillText(details.label, frame.width - frame.padding, 40);
      context.textAlign = 'left';
      context.fillStyle = text;
      context.font = `600 27px ${family}`;
      context.fillText(fitText(context, details.title, frame.width - frame.padding * 2, 27, 17, '600', family), frame.padding, frame.titleY);
      context.fillStyle = muted;
      context.font = `400 14px ${family}`;
      context.fillText(fitText(context, details.summary, frame.width - frame.padding * 2, 14, 11, '400', family), frame.padding, frame.summaryY);
      roundedRect(context, frame.diagram.x, frame.diagram.y, frame.diagram.width, frame.diagram.height, 14);
      context.fillStyle = surface;
      context.fill();
      context.strokeStyle = border;
      context.lineWidth = 1;
      context.stroke();
      context.save();
      roundedRect(context, frame.diagram.x, frame.diagram.y, frame.diagram.width, frame.diagram.height, 14);
      context.clip();
      context.drawImage(image, fit.x, fit.y, fit.width, fit.height);
      context.restore();
      context.fillStyle = muted;
      context.font = `500 12px ${family}`;
      context.fillText(`${details.nodeCount} nodes · ${details.edgeCount} links`, frame.padding, frame.footerY);
      context.textAlign = 'right';
      context.fillText('Floorplan · static architecture map', frame.width - frame.padding, frame.footerY);
      context.textAlign = 'left';
      return await canvasBlob(canvas, 'image/png');
    } finally {
      URL.revokeObjectURL(sourceUrl);
    }
  }

  function createShareCard(kind) {
    return renderShareCard(kind === 'route' ? decorateRoute : decorateReach)
      .then((blob) => {
        const name = safeName(kind === 'route' ? 'route-share-card.png' : 'reach-share-card.png');
        downloadBlob(blob, name);
        SC.toast(`Downloaded ${name}`);
      });
  }

  function handleExport(action) {
    closeMenu();
    if (action === 'html-copy') { closeHtmlExport(); return; }
    if (action === 'copy-png') { copyPng(); return; }
    if (action === 'route-card') { runSafely(() => createShareCard('route')); return; }
    if (action === 'reach-card') { runSafely(() => createShareCard('reach')); return; }
    const format = action.startsWith('svg-') ? action : action;
    runSafely(() => exportImage(format));
  }

  menu.addEventListener('click', (event) => {
    const item = event.target.closest('button[data-export]');
    if (item && !item.disabled && !item.hidden) handleExport(item.dataset.export);
  });
  menu.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...menu.querySelectorAll('button:not([hidden]):not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    items[(index + delta + items.length) % items.length]?.focus();
    event.preventDefault();
  });
  window.addEventListener('pointerdown', (event) => {
    if (!menu.hidden && !menu.contains(event.target) && !button.contains(event.target)) closeMenu();
  }, true);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeMenu(true);
    }
  }, true);
  window.addEventListener('resize', () => { if (!menu.hidden) syncShareItems(); });
  SC.on('flow', syncShareItems);
  SC.on('render', syncShareItems);
  window.addEventListener('floorplan-map-tools-change', syncShareItems);
  const liveSvg = document.getElementById('svg');
  if (liveSvg) new MutationObserver(syncShareItems).observe(liveSvg, { attributes: true, attributeFilter: ['class'] });
  syncShareItems();
})();