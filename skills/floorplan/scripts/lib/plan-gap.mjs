// The plan next to the code: what a blueprint planned (plan.json) that exists, moved or is still missing,
// and what was built without being planned.
//
// comparePlan({ plan, code, side, ownerOf, ids, isCode, open }) — plan and code are both scans (planToScan and
//   scan.mjs). side is the map being built: 'plan' (a blueprint) or 'code'. ids maps a file path or
//   "METHOD /path" to its id on that map. open holds the endpoints Health found open. Returns graph.gap.
// summarizeGap(gap) — the line build.mjs prints.
//
// It compares names and addresses only. "Exists" means the file or the endpoint is there, never that it works.

import path from 'node:path';
import { routeSegments, isTestFile } from './routes.mjs';

// names many folders share: finding one elsewhere says nothing about where a planned file went
const COMMON_NAMES = /^(index|main|app|page|layout|route|routes|server|client|config|utils?|helpers?|types?|constants|styles?|schema|models?|views?|urls|mod|lib|__init__|\+page|\+layout|\+server|\+page\.server|\+layout\.server|readme)$/i;
const EXTRA_MAX = 200;

const address = (p) => '/' + routeSegments(p).join('/');
const sameMethod = (a, b) => a === b || a === 'ANY' || b === 'ANY';
const stem = (p) => path.posix.basename(p).replace(/\.[^.]+$/, '');

export function comparePlan({ plan, code, side, ownerOf, ids = new Map(), isCode = (f) => f.category === 'code', open = new Set() }) {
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
  const usedRoutes = new Set();
  const endpointsOf = new Map();
  for (const e of plan.routes) {
    const hits = matches(e);
    const home = placeOf.get(e.file);
    const hit = hits.find((x) => x.r.file === home) || hits[0];
    for (const x of hits) usedRoutes.add(x.r);
    const key = hit && `${hit.r.method} ${hit.r.path}`;
    const row = {
      m: e.method, p: e.path, name: e.name || '', ...(e.access ? { access: e.access } : {}), ...(e.who ? { who: e.who } : {}),
      s: !hit ? 'missing' : hit.r.file === home ? 'built' : 'moved',
      ...(hit && hit.r.file !== home ? { at: hit.r.file } : {}),
      // planned for some people only, and Health found nothing stopping anyone else
      ...(hit && e.access && e.access !== 'public' && open.has(key) ? { open: true } : {}),
    };
    const ref = ids.get(side === 'plan' ? `${e.method} ${e.path}` : key);
    if (ref) row.ref = ref;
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
    const ref = ids.get(side === 'plan' ? p : at);
    if (ref) row.ref = ref;
    if (eps.length) row.eps = eps;
    const id = ownerOf(p);
    if (!parts.has(id)) parts.set(id, { id, files: [] });
    parts.get(id).files.push(row);
  }

  // ---------- built, but not in the plan ----------
  const found = new Set(placeOf.values());
  const extraFiles = code.files.filter((f) => isCode(f) && !found.has(f.path) && !isTestFile(f.path)).map((f) => f.path).sort();
  const extraRoutes = code.routes.filter((r) => !usedRoutes.has(r) && !isTestFile(r.file));
  const refTo = (key) => (side === 'code' && ids.has(key) ? { ref: ids.get(key) } : {});
  return {
    side, source: plan.blueprint?.source || '', scannedAt: code.generatedAt || null,
    files, endpoints,
    parts: [...parts.values()],
    extra: {
      fileCount: extraFiles.length, endpointCount: extraRoutes.length,
      files: extraFiles.slice(0, EXTRA_MAX).map((p) => ({ p, n: ownerOf(p), ...refTo(p) })),
      endpoints: extraRoutes.slice(0, EXTRA_MAX).map((r) => ({ m: r.method, p: r.path, f: r.file, ...refTo(`${r.method} ${r.path}`) })),
    },
  };
}

export function summarizeGap(gap) {
  const { files: f, endpoints: e, extra: x } = gap;
  const out = [`PLAN AND CODE  ${f.planned - f.missing} of ${f.planned} planned files exist${f.partial ? ` (${f.partial} without all their endpoints)` : ''}${f.moved ? ` (${f.moved} in another place)` : ''} · ${e.planned - e.missing} of ${e.planned} planned endpoints`];
  if (x.fileCount || x.endpointCount) out.push(`  not in the plan: ${x.fileCount} file(s), ${x.endpointCount} endpoint(s)`);
  if (e.open) out.push(`  ! ${e.open} endpoint(s) the plan keeps for some people look open to anyone`);
  return out;
}
