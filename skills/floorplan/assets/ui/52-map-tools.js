// Semantic Lens, directed Route/Reach tracing, Semantic Radar, and map visual styles.
(() => {
  const SC = window.Floorplan;
  const Core = window.FloorplanMapToolsCore;
  if (!SC || !Core) return;

  const G = SC.graph;
  const svg = document.getElementById('svg');
  const STYLE_NAMES = ['classic', 'blueprint', 'editorial', 'signal'];
  const STYLE_LABELS = { classic: 'Classic', blueprint: 'Blueprint', editorial: 'Editorial', signal: 'Signal' };
  const kindCounts = new Map();
  for (const node of G.nodes) kindCounts.set(node.kind, (kindCounts.get(node.kind) || 0) + 1);
  const kinds = [...kindCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const state = { lensKinds: [], active: null, routeMode: 'route', start: null, end: null, radarDrag: null };
  const labels = new Map(G.nodes.map((node) => [node.id, node.label]));
  const styleVars = {
    classic: {
      '--r-card': '20px',
      '--map-grid-image': 'radial-gradient(var(--grid) 1px, transparent 1px)',
      '--map-grid-size': '24px',
    },
    blueprint: {
      '--r-card': '5px',
      '--map-grid-image': 'linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px)',
      '--map-grid-size': '28px',
    },
    editorial: {
      '--r-card': '3px',
      '--map-grid-image': 'none',
      '--map-grid-size': '24px',
      '--sans': '"Iowan Old Style", "Palatino Linotype", Georgia, serif',
    },
    signal: {
      '--r-card': '12px',
      '--map-grid-image': 'radial-gradient(color-mix(in srgb, var(--k-http) 34%, transparent) 1px, transparent 1px)',
      '--map-grid-size': '20px',
    },
  };
  const styleText = `
:root[data-map-style="blueprint"] { --grid: color-mix(in srgb, var(--k-http) 17%, var(--bg)); }
:root[data-map-style="signal"] { --grid: color-mix(in srgb, var(--k-http) 12%, var(--bg)); }
svg[data-map-style="blueprint"] .card:not(.connector) { border: 1px dashed var(--hair-2); }
svg[data-map-style="editorial"] .card:not(.connector) { border-bottom: 2px solid var(--hair-2); box-shadow: 0 1px 0 rgba(var(--ink), .06); }
svg[data-map-style="editorial"] .card .title { font-family: var(--sans); letter-spacing: -.025em; }
svg[data-map-style="signal"] .edge .trace { stroke-opacity: .82; }
svg[data-map-style="signal"] .card:not(.connector) { border: 1px solid color-mix(in srgb, var(--k-http) 28%, transparent); }
#map-tools-menu { position: fixed; z-index: 36; top: calc(var(--hh, 64px) + 4px); right: 12px; width: min(300px, calc(100vw - 24px)); padding: 8px; border-radius: 16px; }
#map-tools-menu[hidden], #map-lens[hidden], #map-tracer[hidden], #map-radar[hidden] { display: none; }
#map-tools-menu .mt-group { padding: 6px 0; border-top: 1px solid var(--hair); }
#map-tools-menu .mt-title { display: block; padding: 4px 10px 6px; color: var(--text-3); font-size: 10px; font-weight: 650; letter-spacing: .08em; text-transform: uppercase; }
#map-tools-menu button, .mt-panel button { border: 0; background: transparent; color: var(--text); font: inherit; cursor: pointer; }
#map-tools-menu button { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 38px; padding: 7px 10px; border-radius: 10px; text-align: left; }
#map-tools-menu button:hover, #map-tools-menu button:focus-visible, .mt-panel button:hover, .mt-panel button:focus-visible { background: rgba(var(--ink), .07); outline: none; }
#map-tools-menu button[aria-checked="true"] { color: var(--k-http); }
#map-tools-menu kbd { color: var(--text-3); font: 10px var(--mono); }
.mt-panel { position: fixed; z-index: 34; top: calc(var(--hh, 64px) + 12px); right: 16px; width: min(340px, calc(100vw - 32px)); max-height: min(70vh, 620px); overflow: auto; padding: 12px; border-radius: var(--r-panel); }
.mt-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 2px 2px 10px; border-bottom: 1px solid var(--hair); }
.mt-head strong { display: block; font-size: 13px; font-weight: 600; }
.mt-head small { display: block; margin-top: 3px; color: var(--text-3); font-size: 11px; line-height: 1.4; }
.mt-close { width: 30px; height: 30px; border-radius: 9px; font-size: 18px !important; color: var(--text-3) !important; }
.mt-status { min-height: 34px; margin: 8px 2px; color: var(--text-2); font-size: 12px; line-height: 1.45; }
.mt-kinds { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; max-height: min(34vh, 280px); overflow: auto; padding: 2px; }
.mt-kind { display: flex; align-items: center; gap: 7px; min-width: 0; min-height: 36px; padding: 6px 8px; border: 1px solid var(--hair) !important; border-radius: 10px; text-align: left; }
.mt-kind[aria-pressed="true"] { border-color: var(--k-http) !important; background: color-mix(in srgb, var(--k-http) 12%, transparent) !important; }
.mt-kind:disabled { opacity: .4; cursor: default !important; }
.mt-kind i { width: 8px; height: 8px; border-radius: 50%; background: var(--n-misc); flex: none; }
.mt-kind span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mt-kind b { margin-left: auto; color: var(--text-3); font-size: 11px; font-variant-numeric: tabular-nums; }
.mt-actions { display: flex; flex-wrap: wrap; gap: 6px; padding: 4px 2px 0; }
.mt-actions button { min-height: 34px; padding: 0 10px; border-radius: 9px; background: rgba(var(--ink), .055); font-size: 11.5px; }
.mt-actions button[aria-pressed="true"] { background: color-mix(in srgb, var(--k-http) 15%, transparent); color: var(--k-http); }
.mt-hit { opacity: 1 !important; }
/* a match stays lit even when the viewer's selection dims everything but the selected card's neighbours */
svg.dim.map-tools-active .node.mt-hit .card > *, html.wk svg.dim.map-tools-active .node.mt-hit foreignObject { opacity: 1; }
svg.map-tools-active .node.mt-dim .card:not(.connector) { background: color-mix(in srgb, var(--surface) 42%, var(--bg)); box-shadow: none; }
svg.map-tools-active .node.mt-dim .card .head,
svg.map-tools-active .node.mt-dim .card .desc,
svg.map-tools-active .node.mt-dim .card .anote { opacity: .24; }
svg.map-tools-active .node.mt-dim .card .foot,
svg.map-tools-active .node.mt-dim .diff-depth,
svg.map-tools-active .node.mt-dim .arch-count { opacity: 1 !important; }
.edge.mt-dim:not(.mt-hit) { opacity: .07 !important; }
#map-radar { position: fixed; z-index: 33; left: 16px; bottom: 84px; width: min(220px, calc(100vw - 32px)); padding: 10px; border-radius: 15px; }
#map-radar svg { display: block; width: 100%; height: 126px; overflow: hidden; border: 1px solid var(--hair-2); border-radius: 10px; background: color-mix(in srgb, var(--bg) 82%, transparent); touch-action: none; cursor: crosshair; }
#map-radar .radar-edge { fill: none; stroke: var(--text-3); stroke-opacity: .35; stroke-width: 2; vector-effect: non-scaling-stroke; }
#map-radar .radar-node { fill: var(--n-misc); fill-opacity: .82; stroke: var(--bg); stroke-width: 1; vector-effect: non-scaling-stroke; cursor: pointer; }
#map-radar .radar-node:hover, #map-radar .radar-node:focus-visible { stroke: var(--k-http); stroke-width: 3; outline: none; }
#map-radar .radar-viewport { fill: color-mix(in srgb, var(--k-http) 12%, transparent); stroke: var(--k-http); stroke-width: 2; vector-effect: non-scaling-stroke; cursor: move; }
#map-radar .radar-foot { display: flex; align-items: center; justify-content: space-between; padding: 7px 2px 0; color: var(--text-3); font-size: 10.5px; }
@media (max-width: 700px) {
  #map-tools-menu { left: 8px; right: 8px; width: auto; top: calc(var(--hh, 56px) + 4px); }
  .mt-panel { left: 8px; right: 8px; width: auto; top: calc(var(--hh, 56px) + 8px); max-height: 56vh; }
  #map-radar { left: 8px; bottom: 82px; width: min(180px, calc(100vw - 16px)); }
  #map-radar svg { height: 102px; }
}
@media (prefers-reduced-motion: reduce) { .mt-panel, #map-tools-menu, .mt-panel * { animation: none !important; transition: none !important; } }`;
  const styleTag = document.createElement('style');
  styleTag.textContent = styleText;
  document.head.appendChild(styleTag);

  function applyStyle(name, persist = true) {
    if (!STYLE_NAMES.includes(name)) name = 'classic';
    const root = document.documentElement;
    root.setAttribute('data-map-style', name);
    svg.setAttribute('data-map-style', name);
    for (const key of new Set(Object.values(styleVars).flatMap((values) => Object.keys(values)))) {
      root.style.removeProperty(key);
    }
    for (const [key, value] of Object.entries(styleVars[name])) root.style.setProperty(key, value);
    if (persist) SC.store.set('mapStyle', name);
    const current = document.querySelector('#map-tools-menu [data-style-option][aria-checked="true"]');
    current?.setAttribute('aria-checked', 'false');
    document.querySelector(`#map-tools-menu [data-style-option="${name}"]`)?.setAttribute('aria-checked', 'true');
    document.getElementById('map-tools-status').textContent = `Visual style: ${STYLE_LABELS[name]}.`;
    return name;
  }

  function cycleStyle() {
    const current = document.documentElement.getAttribute('data-map-style') || 'classic';
    const next = STYLE_NAMES[(STYLE_NAMES.indexOf(current) + 1) % STYLE_NAMES.length];
    applyStyle(next);
    SC.toast(`Style: ${STYLE_LABELS[next]}`);
  }

  const trigger = SC.addHeaderButton({
    id: 'btn-explore',
    label: 'Explore',
    icon: 'spark',
    title: 'Lens, tracing, radar and styles',
    onClick: () => (menu.hidden ? openMenu() : closeMenu(true)),
  });
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-controls', 'map-tools-menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-keyshortcuts', 'L R M S');

  const menu = document.createElement('div');
  menu.id = 'map-tools-menu';
  menu.className = 'menu glass';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Map exploration');
  menu.hidden = true;
  menu.innerHTML = `
    <div class="mt-group"><span class="mt-title">Explore the map</span>
      <button type="button" role="menuitem" data-open-lens>Semantic Lens <kbd>L</kbd></button>
      <button type="button" role="menuitem" data-open-tracer>Route / Reach tracer <kbd>R</kbd></button>
      <button type="button" role="menuitem" data-toggle-radar>Semantic Radar <kbd>M</kbd></button>
    </div>
    <div class="mt-group"><span class="mt-title">Visual style · cycle with S</span>
      ${STYLE_NAMES.map((name) => `<button type="button" role="menuitemradio" data-style-option="${name}" aria-checked="false">${STYLE_LABELS[name]}</button>`).join('')}
    </div>`;
  document.body.appendChild(menu);

  const status = document.createElement('div');
  status.id = 'map-tools-status';
  status.className = 'theme-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  document.body.appendChild(status);

  function makePanel(id, title, instruction) {
    const panel = document.createElement('section');
    panel.id = id;
    panel.className = 'mt-panel glass';
    panel.setAttribute('aria-label', title);
    panel.hidden = true;
    panel.innerHTML = `<div class="mt-head"><div><strong>${SC.h(title)}</strong><small>${SC.h(instruction)}</small></div><button class="mt-close" type="button" aria-label="Close ${SC.h(title)}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="mt-status" data-status></div><div data-content></div>`;
    document.body.appendChild(panel);
    panel.querySelector('.mt-close').addEventListener('click', () => { panel.hidden = true; });
    return panel;
  }

  const lensPanel = makePanel('map-lens', 'Semantic Lens', 'Choose one kind for its incoming and outgoing traffic, or two for direct links between them.');
  const lensStatus = lensPanel.querySelector('[data-status]');
  const lensContent = lensPanel.querySelector('[data-content]');
  const kindList = document.createElement('div');
  kindList.className = 'mt-kinds';
  lensContent.appendChild(kindList);
  const lensActions = document.createElement('div');
  lensActions.className = 'mt-actions';
  lensActions.innerHTML = '<button type="button" data-lens-clear>Clear lens</button>';
  lensContent.appendChild(lensActions);

  const tracerPanel = makePanel('map-tracer', 'Route / Reach tracer', 'Select two visible cards for a shortest directed path, or follow authored incoming/outgoing reach.');
  const tracerStatus = tracerPanel.querySelector('[data-status]');
  const tracerActions = document.createElement('div');
  tracerActions.className = 'mt-actions';
  tracerActions.innerHTML = `
    <button type="button" data-trace-mode="route" aria-pressed="true">Pick route</button>
    <button type="button" data-trace-mode="upstream" aria-pressed="false">Upstream</button>
    <button type="button" data-trace-mode="downstream" aria-pressed="false">Downstream</button>
    <button type="button" data-trace-clear>Clear</button>`;
  tracerPanel.querySelector('[data-content]').appendChild(tracerActions);

  const radarPanel = document.createElement('section');
  radarPanel.id = 'map-radar';
  radarPanel.className = 'glass';
  radarPanel.setAttribute('aria-label', 'Semantic Radar overview');
  radarPanel.hidden = true;
  radarPanel.innerHTML = `<div class="mt-head"><div><strong>Semantic Radar</strong><small>Click the map or drag the viewport to navigate.</small></div><button class="mt-close" type="button" aria-label="Close Semantic Radar"><svg class="i" viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><svg role="group" aria-label="Full graph overview"></svg><div class="radar-foot"><span data-radar-count>Map overview</span><span>click to jump</span></div>`;
  document.body.appendChild(radarPanel);
  radarPanel.querySelector('.mt-close').addEventListener('click', () => { radarPanel.hidden = true; });
  const radarSvg = radarPanel.querySelector('svg[role="group"]');
  const radarEdges = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const radarNodes = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const radarViewport = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  radarEdges.setAttribute('class', 'radar-edges');
  radarNodes.setAttribute('class', 'radar-nodes');
  radarViewport.setAttribute('class', 'radar-viewport');
  radarViewport.setAttribute('rx', '4');
  radarSvg.append(radarEdges, radarNodes, radarViewport);

  function openMenu() {
    SC.closeMenus();
    closeExportMenu();
    menu.hidden = false;
    menu.classList.add('open'); // .menu is display: none until .open
    trigger.setAttribute('aria-expanded', 'true');
    menu.querySelector('button')?.focus();
  }
  function closeMenu(restore = false) {
    menu.hidden = true;
    menu.classList.remove('open');
    trigger.setAttribute('aria-expanded', 'false');
    if (restore) trigger.focus();
  }
  function closeExplorerPanels() {
    lensPanel.hidden = true;
    tracerPanel.hidden = true;
    closeMenu();
  }
  function closeExportMenu() {
    const exportButton = document.getElementById('btn-export');
    if (exportButton?.getAttribute('aria-expanded') === 'true') exportButton.click();
  }
  function togglePanel(panel) {
    closeMenu();
    closeExportMenu();
    if (panel === lensPanel) {
      tracerPanel.hidden = true;
      if (state.active?.type !== 'lens') { state.active = null; state.lensKinds = []; }
    } else {
      lensPanel.hidden = true;
      if (state.active?.type === 'lens') { state.active = null; state.lensKinds = []; }
    }
    panel.hidden = !panel.hidden;
    if (panel === tracerPanel && !panel.hidden && state.routeMode === 'route' && !state.active) {
      state.start = null;
      state.end = null;
      tracerStatus.textContent = 'Click a start card, then an end card on the map.';
    }
    if (panel === lensPanel && !panel.hidden) renderLensKinds();
    sync();
  }

  function kindOf(id) {
    const item = SC.info(id);
    if (item?.type === 'node') return item.n.kind;
    // inside a file, its own card is m:<path>; the owner is registered under f:<path>
    const owner = SC.chain(id.startsWith('m:') ? 'f:' + id.slice(2) : id).find((parent) => parent.startsWith('n:'));
    return owner ? SC.info(owner)?.n?.kind || null : null;
  }
  function currentNodes() {
    return (SC.state.view?.visible || [])
      .filter((id) => !id.startsWith('x:'))
      .map((id) => ({ id, kind: kindOf(id) }))
      .filter((node) => node.kind);
  }
  function graphNodes() {
    return (SC.state.view?.visible || []).map((id) => ({ id, kind: kindOf(id) }));
  }
  function currentEdges() {
    return SC.state.view?.edges || [];
  }
  // projected edge ids (e0, e1, ...) are handed out again on every rebuild, so a trace keeps the relationships too
  function edgeKeys(ids) {
    const byId = new Map(currentEdges().map((edge) => [edge.id, JSON.stringify([edge.a, edge.b, edge.k])]));
    return JSON.stringify(ids.map((id) => byId.get(id) ?? null));
  }
  function renderLensKinds() {
    kindList.replaceChildren();
    for (const [kind, count] of kinds) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'mt-kind';
      option.dataset.kind = kind;
      option.setAttribute('aria-pressed', String(state.lensKinds.includes(kind)));
      option.innerHTML = `<i style="background:var(--n-${SC.hk(kind)})"></i><span>${SC.h(kind[0].toUpperCase() + kind.slice(1))}</span><b>${count}</b>`;
      option.addEventListener('click', () => {
        const index = state.lensKinds.indexOf(kind);
        if (index >= 0) state.lensKinds.splice(index, 1);
        else if (state.lensKinds.length < 2) state.lensKinds.push(kind);
        else { SC.toast('Choose up to two kinds.'); return; }
        state.active = state.lensKinds.length ? { type: 'lens', kinds: state.lensKinds.slice() } : null;
        const lens = Core.lensMatches(currentNodes(), currentEdges(), state.lensKinds);
        lensStatus.textContent = !lens
          ? 'Choose a kind to reveal its traffic.'
          : lens.mode === 'traffic'
            ? `${state.lensKinds[0]} traffic · ${lens.edgeIds.size} direct links`
            : `${state.lensKinds.join(' ↔ ')} · ${lens.edgeIds.size} direct cross-kind links`;
        renderLensKinds();
        sync();
      });
      kindList.appendChild(option);
    }
  }

  function updateTracerMode(mode) {
    state.routeMode = mode;
    state.start = null;
    state.end = null;
    state.active = null;
    tracerActions.querySelectorAll('[data-trace-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.traceMode === mode)));
    if (mode === 'route') tracerStatus.textContent = 'Click a start card, then an end card on the map.';
    else {
      const selected = typeof SC.state.selected === 'string' ? SC.state.selected : null;
      const candidate = currentNodes().some((node) => node.id === selected) ? selected : null;
      const reach = candidate ? Core.directedReach(graphNodes(), currentEdges(), candidate, mode) : null;
      if (!reach) {
        tracerStatus.textContent = `Select a visible card first, then choose ${mode}.`;
      } else {
        state.active = { type: 'reach', ...reach, edgeKeys: edgeKeys(reach.edgeIds), start: candidate };
        tracerStatus.textContent = `${mode[0].toUpperCase() + mode.slice(1)} authored reach · ${reach.nodeIds.length} cards · ${reach.edgeIds.length} links · ${reach.hops} hops. This is static map reach, not runtime impact.`;
      }
    }
    sync();
  }

  function handleRoutePick(id) {
    if (state.routeMode !== 'route' || tracerPanel.hidden) return false;
    if (!currentNodes().some((node) => node.id === id)) return false;
    SC.select(id);
    if (!state.start || (state.start && state.end)) {
      state.start = id;
      state.end = null;
      state.active = null;
      tracerStatus.textContent = `Start: ${labels.get(id.slice(2)) || SC.info(id).name}. Now click an end card.`;
      sync();
      return true;
    }
    state.end = id;
    const route = Core.shortestDirectedPath(graphNodes(), currentEdges(), state.start, state.end);
    if (!route) {
      state.end = null; // keep the start, so the next click tries another end
      state.active = null;
      tracerStatus.textContent = 'No directed path connects those visible cards. Choose another end card.';
    } else {
      state.active = { type: 'route', ...route, edgeKeys: edgeKeys(route.edgeIds), start: state.start, end: state.end };
      tracerStatus.textContent = `Shortest directed path · ${route.hops} hops · ${route.nodeIds.length} cards.`;
    }
    sync();
    return true;
  }

  function sync() {
    if (!svg) return;
    const lens = state.active?.type === 'lens'
      ? Core.lensMatches(currentNodes(), currentEdges(), state.active.kinds)
      : null;
    const activeNodeIds = new Set(lens?.nodeIds || state.active?.nodeIds || []);
    const activeEdgeIds = new Set(lens?.edgeIds || state.active?.edgeIds || []);
    const isActive = !!lens || state.active?.type === 'route' || state.active?.type === 'reach';
    svg.classList.toggle('map-tools-active', isActive);
    svg.querySelectorAll('.node[data-map-item]').forEach((node) => {
      const hit = activeNodeIds.has(node.getAttribute('data-map-item'));
      node.classList.toggle('mt-hit', hit);
      node.classList.toggle('mt-dim', isActive && !hit);
    });
    svg.querySelectorAll('.edge[data-map-edge]').forEach((edge) => {
      const hit = activeEdgeIds.has(edge.getAttribute('data-map-edge'));
      edge.classList.toggle('mt-hit', hit);
      edge.classList.toggle('mt-dim', isActive && !hit);
    });
    if (state.active?.type === 'route' || state.active?.type === 'reach') {
      document.getElementById('map-tools-status').textContent = `${state.active.type === 'route' ? 'Route' : `${state.active.direction} reach`} · ${state.active.hops} hops`;
    }
    window.dispatchEvent(new CustomEvent('floorplan-map-tools-change', {
      detail: {
        route: state.active?.type === 'route' ? routeSnapshot() : null,
        reach: state.active?.type === 'reach' ? reachSnapshot() : null,
      },
    }));
    requestAnimationFrame(syncRadar);
  }

  function routeSnapshot() {
    return state.active?.type === 'route'
      ? { nodeIds: state.active.nodeIds.slice(), edgeIds: state.active.edgeIds.slice(), hops: state.active.hops, start: state.start, end: state.end }
      : null;
  }
  function reachSnapshot() {
    return state.active?.type === 'reach'
      ? { nodeIds: state.active.nodeIds.slice(), edgeIds: state.active.edgeIds.slice(), hops: state.active.hops, direction: state.active.direction, start: state.active.start }
      : null;
  }

  function radarPoint(event) {
    // the viewBox is in map coordinates and letterboxed to fit, so go through the SVG's own transform
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(radarSvg.getScreenCTM().inverse());
    return { x: point.x, y: point.y };
  }
  function jumpToPoint(point) { SC.panTo(point.x, point.y); }
  function syncRadar() {
    if (radarPanel.hidden || !SC.state.bounds || !SC.state.layout) return;
    const bounds = SC.state.bounds;
    radarSvg.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`);
    radarEdges.replaceChildren();
    for (const liveEdge of svg.querySelectorAll('.edge[data-map-edge] .trace')) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('class', 'radar-edge');
      path.setAttribute('d', liveEdge.getAttribute('d') || '');
      radarEdges.appendChild(path);
    }
    radarNodes.replaceChildren();
    const children = SC.state.layout.children || [];
    for (const child of children) {
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('class', 'radar-node');
      rect.setAttribute('x', String(child.x));
      rect.setAttribute('y', String(child.y));
      rect.setAttribute('width', String(Math.max(4, child.width)));
      rect.setAttribute('height', String(Math.max(4, child.height)));
      rect.setAttribute('rx', '5');
      rect.style.setProperty('fill', `var(--n-${kindOf(child.id) || 'misc'})`);
      rect.setAttribute('tabindex', '0');
      rect.setAttribute('role', 'button');
      rect.setAttribute('aria-label', `Jump to ${SC.info(child.id).name}`);
      rect.dataset.radarId = child.id;
      radarNodes.appendChild(rect);
    }
    const camera = SC.state.t, stage = svg.getBoundingClientRect();
    const visibleX = -camera.x / camera.k, visibleY = -camera.y / camera.k;
    const visibleW = stage.width / camera.k, visibleH = stage.height / camera.k;
    const x = Math.max(bounds.x, Math.min(bounds.x + bounds.w, visibleX));
    const y = Math.max(bounds.y, Math.min(bounds.y + bounds.h, visibleY));
    radarViewport.setAttribute('x', String(x));
    radarViewport.setAttribute('y', String(y));
    radarViewport.setAttribute('width', String(Math.max(0, Math.min(bounds.x + bounds.w, visibleX + visibleW) - x)));
    radarViewport.setAttribute('height', String(Math.max(0, Math.min(bounds.y + bounds.h, visibleY + visibleH) - y)));
    radarPanel.querySelector('[data-radar-count]').textContent = `${children.length} visible cards`;
  }

  kindList.addEventListener('click', (event) => {
    if (event.target.closest('.mt-kind')) {
      lensPanel.hidden = false;
      tracerPanel.hidden = true;
    }
  });
  lensActions.querySelector('[data-lens-clear]').addEventListener('click', () => {
    state.lensKinds = [];
    state.active = null;
    lensStatus.textContent = 'Choose a kind to reveal its traffic.';
    renderLensKinds();
    sync();
  });
  tracerActions.querySelectorAll('[data-trace-mode]').forEach((button) => {
    button.addEventListener('click', () => updateTracerMode(button.dataset.traceMode));
  });
  tracerActions.querySelector('[data-trace-clear]').addEventListener('click', () => {
    state.start = null;
    state.end = null;
    state.active = null;
    state.routeMode = 'route';
    tracerActions.querySelectorAll('[data-trace-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.traceMode === 'route')));
    tracerStatus.textContent = 'Click a start card, then an end card on the map.';
    sync();
  });

  menu.addEventListener('click', (event) => {
    const item = event.target.closest('button');
    if (!item) return;
    if (item.hasAttribute('data-open-lens')) togglePanel(lensPanel);
    else if (item.hasAttribute('data-open-tracer')) togglePanel(tracerPanel);
    else if (item.hasAttribute('data-toggle-radar')) {
      closeMenu();
      closeExportMenu();
      radarPanel.hidden = !radarPanel.hidden;
      syncRadar();
    } else if (item.dataset.styleOption) {
      applyStyle(item.dataset.styleOption);
      closeMenu(true);
    }
  });
  menu.addEventListener('keydown', (event) => {
    const items = [...menu.querySelectorAll('button:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
      event.preventDefault();
    } else if (event.key === 'Home' || event.key === 'End') {
      items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
      event.preventDefault();
    }
  });

  svg.addEventListener('click', (event) => {
    if (state.routeMode !== 'route' || tracerPanel.hidden) return;
    const node = event.target.closest('.node[data-map-item]');
    if (node && handleRoutePick(node.getAttribute('data-map-item'))) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  radarSvg.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const node = event.target.closest('[data-radar-id]');
    if (node) return;
    event.preventDefault();
    radarSvg.setPointerCapture?.(event.pointerId);
    state.radarDrag = { id: event.pointerId, moved: false };
    jumpToPoint(radarPoint(event));
  });
  radarSvg.addEventListener('pointermove', (event) => {
    if (!state.radarDrag || state.radarDrag.id !== event.pointerId) return;
    state.radarDrag.moved = true;
    jumpToPoint(radarPoint(event));
  });
  const endRadarDrag = (event) => {
    if (state.radarDrag?.id === event.pointerId) state.radarDrag = null;
  };
  radarSvg.addEventListener('pointerup', endRadarDrag);
  radarSvg.addEventListener('pointercancel', endRadarDrag);
  radarSvg.addEventListener('click', (event) => {
    const target = event.target.closest('[data-radar-id]');
    if (target) {
      const id = target.dataset.radarId;
      const node = (SC.state.layout.children || []).find((child) => child.id === id);
      if (node) {
        SC.select(id);
        SC.panTo(node.x + node.width / 2, node.y + node.height / 2);
      }
    } else if (!state.radarDrag?.moved) jumpToPoint(radarPoint(event));
  });
  radarSvg.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target.closest('[data-radar-id]');
    if (!target) return;
    event.preventDefault();
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });

  document.addEventListener('pointerdown', (event) => {
    const pickingRoute = state.routeMode === 'route' && !tracerPanel.hidden && event.target.closest('#svg');
    if (!menu.hidden && !menu.contains(event.target) && !trigger.contains(event.target)) closeMenu();
    if (!lensPanel.hidden && !lensPanel.contains(event.target) && !trigger.contains(event.target)) {
      if (!event.target.closest('[data-open-lens]')) lensPanel.hidden = true;
    }
    if (!tracerPanel.hidden && !tracerPanel.contains(event.target) && !trigger.contains(event.target) && !pickingRoute) {
      if (!event.target.closest('[data-open-tracer]')) tracerPanel.hidden = true;
    }
  }, true);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && (!menu.hidden || !lensPanel.hidden || !tracerPanel.hidden || !radarPanel.hidden)) {
      if (!menu.hidden) closeMenu(true);
      else if (!lensPanel.hidden) lensPanel.hidden = true;
      else if (!tracerPanel.hidden) tracerPanel.hidden = true;
      else radarPanel.hidden = true;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const target = event.target;
    if (event.altKey || event.ctrlKey || event.metaKey ||
      target?.matches?.('input, textarea, select') || target?.isContentEditable) return;
    const key = event.key.toLowerCase();
    if (key === 'l') { event.preventDefault(); togglePanel(lensPanel); }
    else if (key === 'r') { event.preventDefault(); togglePanel(tracerPanel); }
    else if (key === 'm') {
      event.preventDefault();
      closeMenu();
      closeExportMenu();
      radarPanel.hidden = !radarPanel.hidden;
      syncRadar();
    }
    else if (key === 's') { event.preventDefault(); cycleStyle(); }
    else if (key === 't') { event.preventDefault(); document.getElementById('theme-toggle')?.click(); }
  }, true);

  SC.on('render', () => {
    if (state.active?.type === 'route' || state.active?.type === 'reach') {
      const current = new Set(graphNodes().map((node) => node.id));
      if (state.active.nodeIds.some((id) => !current.has(id)) || edgeKeys(state.active.edgeIds) !== state.active.edgeKeys) {
        state.active = null;
        state.start = null;
        state.end = null;
        tracerStatus.textContent = 'The map view changed; choose a new route or reach direction.';
      }
    }
    sync();
  });
  SC.on('transform', syncRadar);
  window.addEventListener('resize', syncRadar);
  window.addEventListener('floorplan-theme-change', () => syncRadar());

  const savedStyle = SC.store.get('mapStyle', 'classic');
  applyStyle(STYLE_NAMES.includes(savedStyle) ? savedStyle : 'classic', false);
  renderLensKinds();
  lensStatus.textContent = 'Choose a kind to reveal its traffic.';
  tracerStatus.textContent = 'Click a start card, then an end card on the map.';
  window.FloorplanMapTools = Object.freeze({
    routeSnapshot,
    reachSnapshot,
    closePanels() {
      closeExplorerPanels();
      radarPanel.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    },
  });
})();