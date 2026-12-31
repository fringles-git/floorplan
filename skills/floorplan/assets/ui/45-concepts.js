// Learn's concept callouts: the patterns the scan spotted in a file, explained where that file's details are shown.
(() => {
  const SC = window.Floorplan;
  if (!SC) return;
  const G = SC.graph;
  const { h } = SC;
  const CATALOG = {
    middleware: ['Middleware', 'Code that runs on a request before (or after) the part that answers it. Good for logging, sign-in checks and headers, and the order it is added in matters.'],
    webhook: ['Webhook', 'An address another service calls when something happens on its side. Check its signature before trusting it, and expect the same event more than once.'],
    scheduled: ['Scheduled job', 'Code that runs on a timer with nobody clicking anything. Make it safe to run twice, and decide what happens if the last run is still going.'],
    'auth-guard': ['Sign-in check', 'A check of who is asking before the code goes on. Being signed in is not the same as being allowed to see this particular record.'],
    rls: ['Row-level security', 'Rules in the database itself about which rows each person can read or change, so they hold even if the app code forgets to check.'],
    optimistic: ['Optimistic update', 'The screen shows the result before the server has confirmed it, so the app feels instant. It needs a way back if the request fails.'],
    cache: ['Caching', 'Keeping an answer around so it does not have to be worked out again. The hard part is knowing when it has gone stale.'],
    retry: ['Retries', 'Trying again when something fails for a moment. It needs a limit and a growing wait, and the action must be safe to repeat.'],
  };

  const style = document.createElement('style');
  style.textContent = `
.cc-list { display: grid; gap: 8px; }
.cc { padding: 10px 12px; border-radius: 12px; background: rgba(var(--ink), .05); border-left: 3px solid var(--k-http); }
.cc b { display: block; font-size: 13px; font-weight: 600; }
.cc p { margin: 4px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--text-2); }
.cc small { display: block; margin-top: 6px; font: 10.5px/1.5 var(--mono); color: var(--text-3); overflow-wrap: anywhere; }
`;
  document.head.appendChild(style);

  // the files a panel is about: one file, an endpoint's file, or everything inside a part
  function filesFor(id) {
    if (typeof id !== 'string') return [];
    if (id.startsWith('x:')) id = id.replace(/^x:(in|out):/, '');
    if (id.startsWith('m:')) id = 'f:' + id.slice(2);
    if (id.startsWith('f:')) return G.files.filter((f) => f.p === id.slice(2));
    if (id.startsWith('r:')) { const r = G.routes[+id.slice(2)]; return r ? G.files.filter((f) => f.p === r.f) : []; }
    if (id.startsWith('n:')) {
      const inside = new Set([id.slice(2)]);
      for (let grew = true; grew;) { grew = false; for (const n of G.nodes) if (n.parent && inside.has(n.parent) && !inside.has(n.id)) { inside.add(n.id); grew = true; } }
      return G.files.filter((f) => inside.has(f.n));
    }
    return [];
  }
  function callouts(id) {
    const found = new Map();
    for (const f of filesFor(id)) for (const pair of Array.isArray(f.cc) ? f.cc : []) {
      const [c, line] = Array.isArray(pair) ? pair : [];
      if (!Object.hasOwn(CATALOG, c) || !Number.isInteger(line)) continue;
      if (!found.has(c)) found.set(c, []);
      found.get(c).push(f.p + ':' + line);
    }
    return found;
  }

  SC.on('panel', ({ selected, container }) => {
    const panel = document.getElementById('panel');
    if (!panel || SC.persona() !== 'learn' || panel.querySelector('.cc-sec')) return;
    if (selected && typeof selected === 'object') return;
    const found = callouts(selected || container);
    if (!found.size) return;
    const sec = document.createElement('div');
    sec.className = 'sec cc-sec';
    sec.innerHTML = '<h3>Concepts here <span class="c">' + found.size + '</span></h3><div class="cc-list">' + [...found].map(([c, where]) =>
      '<div class="cc"><b>' + h(CATALOG[c][0]) + '</b><p>' + h(CATALOG[c][1]) + '</p><small>' + where.slice(0, 3).map(h).join('<br>') + (where.length > 3 ? '<br>and ' + (where.length - 3) + ' more' : '') + '</small></div>').join('') + '</div>';
    // after the header, and after where the part stands between the plan and the real app (47-plan-gap.js)
    const first = panel.querySelector('.sec.gs')?.closest('[data-ext]') || panel.querySelector('.sec');
    if (first?.nextSibling) first.parentNode.insertBefore(sec, first.nextSibling); else panel.appendChild(sec);
  });
})();
