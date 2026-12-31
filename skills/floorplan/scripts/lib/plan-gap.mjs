// The plan next to the code: what a blueprint planned (plan.json) that exists, moved or is still missing,
// and what was built without being planned.
//
// comparePlan({ plan, code, side, ownerOf, isCode, open }) — plan and code are both scans (planToScan and scan.mjs).
//   side is the map being built: 'plan' (a blueprint) or 'code'. open holds the endpoints Health found open.
//   Returns { gap, placeOf, pairOf }: graph.gap (counts, and a row per planned file and endpoint), where each planned
//   file is in the code, and the code's endpoint for each planned one.
// joinSides({ gap, placeOf, pairOf, host, other, side }) — the same map seen from its other side. host and other are
//   both graphs ({ files, routes, links, screens }). Returns graph.gap.other: the other side's files, endpoints, links and
//   screens, under the ids the host map uses, so one card is the same card in both lenses. It also gives each row its id.
// summarizeGap(gap) — the line build.mjs prints.
//
// It compares names and addresses only. "Exists" means the file or the endpoint is there, never that it works.

import path from 'node:path';
import { routeSegments, isTestFile } from './routes.mjs';

// names many folders share: finding one elsewhere says nothing about where a planned file went
const COMMON_NAMES = /^(index|main|app|page|layout|route|routes|server|client|config|utils?|helpers?|types?|constants|styles?|schema|models?|views?|urls|mod|lib|__init__|\+page|\+layout|\+server|\+page\.server|\+layout\.server|readme)$/i;

const address = (p) => '/' + routeSegments(p).join('/');
const sameMethod = (a, b) => a === b || a === 'ANY' || b === 'ANY';
const stem = (p) => path.posix.basename(p).replace(/\.[^.]+$/, '');

export function comparePlan({ plan, code, side, ownerOf, isCode = (f) => f.category === 'code', open = new Set() }) {
  const codeFiles = new Map(code.files.map((f) => [f.path, f]));
  const planned = new Map(plan.files.map((f) => [f.path, f]));

  const codeRoutes = code.routes.map((r) => ({ r, at: address(r.path) }));
  const matches = (e) => codeRoutes.filter((x) => x.at === address(e.path) && sameMethod(x.r.method, e.method));

  // ---------- files ----------
  // A planned file somewhere else: same file name, a name worth trusting, and only one candidate on each side.
  // One planned with endpoints must also have at least one of them (lib/auth.ts isn't the planned routes/auth.ts).
  const spare = new Map(), wanted = new Map();
  for (const p of codeFiles.keys()) if (!planned.has(p)) { const b = path.posix.basename(p); spare.set(b, [...(spare.get(b) || []), p]); }
  for (const p of planned.keys()) if (!codeFiles.has(p)) { const b = path.posix.basename(p); wanted.set(b, (wanted.get(b) || 0) + 1); }
  const sameJob = (p, at) => { const eps = plan.routes.filter((e) => e.file === p); return !eps.length || eps.some((e) => matches(e).some((x) => x.r.file === at)); };
  const placeOf = new Map(); // planned path -> where it is in the code
  for (const p of planned.keys()) {
    if (codeFiles.has(p)) { placeOf.set(p, p); continue; }
    const b = path.posix.basename(p), found = spare.get(b) || [];
    if (found.length === 1 && wanted.get(b) === 1 && !COMMON_NAMES.test(stem(p)) && sameJob(p, found[0])) placeOf.set(p, found[0]);
  }

  // ---------- endpoints ----------
  const usedRoutes = new Set(), pairOf = new Map();
  const endpointsOf = new Map();
  for (const e of plan.routes) {
    const hits = matches(e);
    const home = placeOf.get(e.file);
    const hit = hits.find((x) => x.r.file === home) || hits[0];
    for (const x of hits) usedRoutes.add(x.r);
    if (hit) pairOf.set(e, hit.r);
    const key = hit && `${hit.r.method} ${hit.r.path}`;
    const row = {
      m: e.method, p: e.path, name: e.name || '', ...(e.access ? { access: e.access } : {}), ...(e.who ? { who: e.who } : {}),
      s: !hit ? 'missing' : hit.r.file === home ? 'built' : 'moved',
      ...(hit && hit.r.file !== home ? { at: hit.r.file } : {}),
      // planned for some people only, and Health found nothing stopping anyone else
      ...(hit && e.access && e.access !== 'public' && open.has(key) ? { open: true } : {}),
    };
    endpointsOf.set(e.file, [...(endpointsOf.get(e.file) || []), row]);
  }

  // ---------- the plan, part by part ----------
  const parts = new Map();
  const files = { planned: planned.size, built: 0, partial: 0, moved: 0, missing: 0 };
  const endpoints = { planned: plan.routes.length, built: 0, moved: 0, missing: 0, open: 0 };
  for (const [p, f] of planned) {
    const eps = endpointsOf.get(p) || [];
    const at = placeOf.get(p);
    const s = !at ? 'missing' : eps.some((e) => e.s === 'missing') ? 'partial' : at !== p ? 'moved' : 'built';
    files[s]++;
    for (const e of eps) { endpoints[e.s]++; if (e.open) endpoints.open++; }
    const row = { p, name: f.name || '', d: f.desc || '', s };
    if (at && at !== p) row.at = at;
    if (f.screens?.[0]?.url) row.screen = f.screens[0].url;
    if (eps.length) row.eps = eps;
    const id = ownerOf(p);
    if (!parts.has(id)) parts.set(id, { id, files: [] });
    parts.get(id).files.push(row);
  }

  // ---------- built, but not in the plan ----------
  const found = new Set(placeOf.values());
  const extraFiles = code.files.filter((f) => isCode(f) && !found.has(f.path) && !isTestFile(f.path)).map((f) => f.path).sort();
  const extraRoutes = code.routes.filter((r) => !usedRoutes.has(r) && !isTestFile(r.file));
  const gap = {
    side, source: plan.blueprint?.source || '', scannedAt: code.generatedAt || null,
    files, endpoints,
    parts: [...parts.values()],
    extra: {
      fileCount: extraFiles.length, endpointCount: extraRoutes.length,
      files: extraFiles.map((p) => ({ p, n: ownerOf(p) })),
      endpoints: extraRoutes.map((r) => ({ m: r.method, p: r.path, f: r.file })),
    },
  };
  return { gap, placeOf, pairOf };
}

const routeAt = (f, m, p) => `${f}|${m}|${p}`;

export function joinSides({ gap, placeOf, pairOf, host, other, side }) {
  // ---------- files: a file both sides have is one card, under the host's path ----------
  const onHost = new Set(host.files.map((f) => f.p));
  const plannedAt = new Map([...placeOf].map(([planned, real]) => [real, planned]));
  const twin = side === 'plan' ? (p) => plannedAt.get(p) : (p) => placeOf.get(p);
  const idOf = (p) => { const t = twin(p); return t && onHost.has(t) ? t : p; };

  // ---------- endpoints: the host's keep their numbers, the other side's own come after them ----------
  const at = new Map(host.routes.map((r, i) => [routeAt(r.f, r.m, r.p), i]));
  const twinRoute = new Map(); // the other side's endpoint -> the host's
  for (const [e, c] of pairOf) {
    const planned = routeAt(e.file, e.method, e.path), real = routeAt(c.file, c.method, c.path);
    const [mine, theirs] = side === 'plan' ? [planned, real] : [real, planned];
    if (at.has(mine) && !twinRoute.has(theirs)) twinRoute.set(theirs, at.get(mine));
  }
  let next = host.routes.length;
  const index = other.routes.map((r) => twinRoute.get(routeAt(r.f, r.m, r.p)) ?? next++);
  const otherAt = new Map(other.routes.map((r, i) => [routeAt(r.f, r.m, r.p), index[i]]));
  const ref = (id) => (id.startsWith('f:') ? `f:${idOf(id.slice(2))}` : id.startsWith('r:') ? `r:${index[+id.slice(2)]}` : id);

  // ---------- the id of each row's card, on both lenses ----------
  const drawn = new Set([...onHost, ...other.files.map((f) => idOf(f.p))]);
  const fileRef = (p) => (drawn.has(p) ? { ref: `f:${p}` } : {});
  const pairs = new Map([...pairOf].map(([e, c]) => [routeAt(e.file, e.method, e.path), routeAt(c.file, c.method, c.path)]));
  const routeRef = (planned, real) => {
    const i = side === 'plan' ? at.get(planned) ?? otherAt.get(real) : at.get(real) ?? otherAt.get(planned);
    return i === undefined ? {} : { ref: `r:${i}` };
  };
  for (const part of gap.parts) for (const f of part.files) {
    Object.assign(f, fileRef(side === 'plan' ? f.p : placeOf.get(f.p) && onHost.has(placeOf.get(f.p)) ? placeOf.get(f.p) : f.p));
    for (const e of f.eps || []) { const planned = routeAt(f.p, e.m, e.p); Object.assign(e, routeRef(planned, pairs.get(planned))); }
  }
  for (const f of gap.extra.files) Object.assign(f, fileRef(f.p));
  for (const e of gap.extra.endpoints) Object.assign(e, routeRef(undefined, routeAt(e.f, e.m, e.p)));

  return {
    files: other.files.map((f) => ({ ...f, p: idOf(f.p), ...(idOf(f.p) !== f.p ? { at: f.p } : {}) })),
    routes: other.routes.map((r, i) => ({ ...r, i: index[i], f: idOf(r.f) })),
    links: other.links.map((l) => ({ ...l, a: ref(l.a), b: ref(l.b), ...(l.calls ? { calls: l.calls.map(([ri, line]) => [ri == null ? ri : index[ri], line]) } : {}) })),
    screens: (other.screens || []).map((x) => ({ ...x, file: idOf(x.file), ...(Array.isArray(x.behind) ? { behind: x.behind.map((b) => ({ ...b, id: ref(b.id) })) } : {}) })),
    counts: { files: other.files.length, loc: other.files.reduce((n, f) => n + (f.loc || 0), 0) },
  };
}

export function summarizeGap(gap) {
  const { files: f, endpoints: e, extra: x } = gap;
  const out = [`PLAN AND CODE  ${f.planned - f.missing} of ${f.planned} planned files exist${f.partial ? ` (${f.partial} without all their endpoints)` : ''}${f.moved ? ` (${f.moved} in another place)` : ''} · ${e.planned - e.missing} of ${e.planned} planned endpoints`];
  if (x.fileCount || x.endpointCount) out.push(`  not in the plan: ${x.fileCount} file(s), ${x.endpointCount} endpoint(s)`);
  if (e.open) out.push(`  ! ${e.open} endpoint(s) the plan keeps for some people look open to anyone`);
  return out;
}
