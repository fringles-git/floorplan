// Joins a Go project's files: which address a router ends up under when it's handed to a function in another file
// (users.Register(v1.Group("/users"))) or mounted (chi's r.Mount("/users", users.Routes())), and whether something in
// front of each endpoint turns away callers who aren't signed in. A check counts for what its code does, not for its
// name: AuthMiddleware(false) and OptionalAdmin let strangers in. What can't be told is said so, never called safe.
import { isTestFile } from './routes.mjs';

const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const join = (a, b) => '/' + `${a}/${b}`.split('/').filter(Boolean).join('/');

// checks that come with a library: by import path and function
const LIBRARY = [
  [/labstack\/echo-jwt/, /^(?:JWT|WithConfig)$/], [/labstack\/echo\/v\d+\/middleware|labstack\/echo\/middleware/, /^(?:JWT|KeyAuth|BasicAuth)(?:WithConfig)?$/],
  [/gin-gonic\/gin$/, /^BasicAuth(?:ForRealm)?$/], [/go-chi\/jwtauth/, /^Authenticator$/], [/go-chi\/chi(?:\/v\d+)?\/middleware/, /^BasicAuth$/],
  [/gofiber\/(?:contrib\/(?:v\d+\/)?(?:jwt|paseto)|jwt|keyauth|basicauth)(?:\/v\d+)?$|gofiber\/fiber\/v\d+\/middleware\/(?:basicauth|keyauth)$/, /^New$/],
];
const isCheck = (lib, name) => !!lib && LIBRARY.some(([p, n]) => p.test(lib) && n.test(name));
const worse = (a, b) => (a.v === 'yes' ? a : b.v === 'yes' ? b : a.v === 'maybe' ? a : b);

/** file path -> its routes, each with where it answers and what checks the caller: [{ route, prefix, check }] */
export function placeGoRoutes(files, read) {
  const own = files.filter((f) => f.go && !isTestFile(f.path));
  if (!own.length) return new Map();
  const dirs = new Set(own.map((f) => dirOf(f.path)));
  const modules = new Map(); // folder with a go.mod -> its module path
  for (const d of dirs) for (let x = d; ; x = dirOf(x)) { if (!modules.has(x)) modules.set(x, /^\s*module\s+"?([^\s"]+)/m.exec(read(x ? `${x}/go.mod` : 'go.mod') || '')?.[1] || null); if (!x) break; }
  const folderOf = (spec) => { for (const [d, mod] of modules) if (mod && (spec === mod || spec.startsWith(mod + '/'))) { const sub = spec.slice(mod.length + 1), p = [d, sub].filter(Boolean).join('/'); if (dirs.has(p)) return p; } return null; };

  const byName = new Map(), inDir = new Map(); // functions by `repo|name`, and by `folder|name`
  const put = (m, k, x) => { if (!m.has(k)) m.set(k, []); m.get(k).push(x); };
  for (const f of own) for (const fn of f.go.funcs) { Object.assign(fn, { f }); put(byName, `${f.repo ?? ''}|${fn.name}`, fn); put(inDir, `${dirOf(f.path)}|${fn.name}`, fn); }

  // the functions a name in this file can mean; `lib` when it's from outside the project
  const find = (f, n, of) => {
    const parts = n.split('.'), name = parts.pop(), q = parts[0], here = dirOf(f.path);
    if (!parts.length) return { fns: (inDir.get(`${here}|${name}`) || []).filter((x) => !x.recv) };
    const spec = parts.length === 1 && !of && f.go.imports[q];
    if (spec) { const d = folderOf(spec); return d == null ? { fns: [], lib: spec } : { fns: (inDir.get(`${d}|${name}`) || []).filter((x) => !x.recv) }; }
    let all = (byName.get(`${f.repo ?? ''}|${name}`) || []).filter((x) => x.recv);
    if (of && all.length > 1) {
      // h := handler.NewHandler(…): the type that returns, else what's in that package
      const [p, t] = of.includes('.') ? of.split('.') : [null, of];
      const d = p && f.go.imports[p] ? folderOf(f.go.imports[p]) : here;
      const type = (inDir.get(`${d}|${t}`) || []).find((x) => !x.recv)?.ret || t;
      const near = all.filter((x) => x.recv === type && dirOf(x.f.path) === d);
      all = near.length ? near : all.filter((x) => dirOf(x.f.path) === d);
    }
    return { fns: all };
  };

  // what a function does with a caller who isn't signed in: yes (turned away), maybe, or no
  const busy = new Set();
  const judge = (f, s, args, { handler = false, skip = false } = {}, depth = 0) => {
    if (!s) return 'no';
    if (busy.has(s) || depth > 5) return 'no';
    busy.add(s);
    try {
      let v = 'no';
      const up = (x) => { if (x === 'yes' || v === 'no') v = x; };
      // behind a parameter (`if must { … }`): on, off, or can't tell
      const gated = (g) => { const given = args?.[g[0]]; return given !== 'true' && given !== 'false' ? null : (given === 'true') === g[1]; };
      let reads = !!s.reads;
      for (const r of s.no || []) {
        if (r.gate) { const on = gated(r.gate); if (on === null) { up('maybe'); continue; } if (!on) continue; }
        up(r.soft && handler ? 'maybe' : 'yes');
      }
      // return jwtware.New(…): a library's check, made in the project's own function
      for (const c of handler ? [] : s.calls || []) if (!c.gate && c.how === 'must' && isCheck(find(f, c.n).lib, c.n.split('.').pop())) return c.skip ? 'maybe' : 'yes';
      for (const c of v === 'yes' ? [] : s.calls || []) {
        const { fns } = find(f, c.n);
        if (!fns.length || fns.length > 12) continue;
        if (fns.some((x) => x.reads)) reads = true;
        const on = c.gate ? gated(c.gate) : true;
        if (on === false) continue;
        if (fns.every((x) => x.always)) { up(on ? 'yes' : 'maybe'); if (v === 'yes') break; continue; }
        if (handler && c.how === 'may') continue;
        const handed = c.given?.map((x) => (typeof x === 'number' ? args?.[x] : x));
        const each = fns.map((x) => judge(x.f, x, handed, { handler, skip: c.skip }, depth + 1));
        if (each.every((x) => x === 'yes')) { up(c.how === 'must' && on ? 'yes' : 'maybe'); reads = true; }
        else if (!handler && each.some((x) => x !== 'no')) up('maybe');
        if (v === 'yes') break;
      }
      // refusing without ever looking at the request isn't about who is calling
      if (v === 'yes' && !reads && !(s.calls || []).some((c) => find(f, c.n).fns.some((x) => x.reads))) return 'maybe';
      if (v === 'yes' && !handler && (s.pass || (s.skipper && skip))) return 'maybe';
      return v;
    } finally { busy.delete(s); }
  };

  const NONE = { v: 'no' };
  const check = (f, it, handler = false) => {
    if (!it) return NONE;
    let out = NONE;
    if (it.inline) out = { v: judge(f, it.inline, null, { handler }), ...(handler ? { own: true } : {}) };
    else if (it.n) {
      const { fns, lib } = find(f, it.n, it.of), name = it.n.split('.').pop();
      const skip = /\bSkip|\b(?:Next|Filter)\s*:/.test((it.args || []).join(' '));
      if (fns.length) {
        const each = fns.map((x) => judge(x.f, x, it.args, { handler, skip }));
        out = { v: each.every((x) => x === each[0]) ? each[0] : 'maybe', name, ...(handler ? { own: true } : {}) };
      } else if (isCheck(lib, name)) out = { v: skip ? 'maybe' : 'yes', name };
      else if (!handler) out = { v: 'unknown', name };
    }
    // app.Use(cfg.AdminPath, auth): an address that isn't written here, unless the name is a function
    const loose = it.maybe || (it.after && ((x) => !x.fns.length && !x.lib)(find(f, it.after)));
    if (loose && out.v === 'yes') out = { ...out, v: 'maybe' };
    // requireAuth(list): the function inside is the endpoint's own
    for (const x of it.inner || []) { const c = check(x.f || f, x, handler || !!it.n); if (c.v === 'yes' || c.v === 'maybe') out = worse(loose && c.v === 'yes' ? { ...c, v: 'maybe' } : c, out); }
    return out;
  };

  // `at`: where the router they were put on answers, for the ones that cover one address of it
  const wrap = (f, list, at = '') => (list || []).map((it) => ({ f, it, ...(it.under ? { under: it.under.map((p) => join(at, p)) } : {}) }));
  const under = (pre, path) => { const a = pre.split('/').filter(Boolean), b = path.split('/').filter(Boolean); return a.length <= b.length && a.every((x, i) => x === b[i] || x === '*' || x[0] === ':'); };
  const rootsOf = new Map(); // `file|function` -> the routers it makes
  for (const f of own) for (const r of f.go.roots) if (r.kind === 'local' && r.fn) put(rootsOf, `${f.path}|${r.fn}`, r);
  const keyOf = (fn) => (fn.recv ? `${fn.recv}.${fn.name}` : fn.name);
  // who hands a router to each function, and where each router is mounted
  const handed = new Map(), mounted = new Map(), wrapped = new Map();
  const sites = new Map();
  for (const f of own) for (const e of f.go.edges) if (e.n) { const k = `${f.repo ?? ''}|${e.n.split('.').pop()}|${e.k}`; sites.set(k, (sites.get(k) || 0) + 1); }
  for (const f of own) for (const e of f.go.edges) {
    if (e.child !== undefined) { put(mounted, `${f.path}|${e.child}`, { f, at: e.at }); continue; }
    const { fns } = find(f, e.n, e.of);
    if (e.made) { if (fns.length === 1) for (const r of rootsOf.get(`${fns[0].f.path}|${keyOf(fns[0])}`) || []) put(mounted, `${fns[0].f.path}|${r.id}`, { f, at: e.at }); continue; }
    // several types share the name: only a single call (a loop over them) can mean all of them
    if (fns.length === 1 || (fns.length > 1 && sites.get(`${f.repo ?? ''}|${e.n.split('.').pop()}|${e.k}`) === 1)) for (const fn of fns) put(handed, `${fn.f.path}|${keyOf(fn)}|${e.k}`, { f, at: e.at, cond: e.cond });
    if (e.it) put(wrapped, `${f.path}|${e.at.root}`, { f, it: { ...e.it, inner: [], maybe: e.cond } });
  }
  const byField = new Map(); // `folder|field` -> routers kept there: s.router = chi.NewRouter()
  for (const f of own) for (const r of f.go.roots) if (r.kind === 'local' && r.name.includes('.')) put(byField, `${dirOf(f.path)}|${r.name.split('.').pop()}`, { f, r });

  // every place a router ends up: [{ prefix, mw, lost }]
  const places = (f, id, seen) => {
    const r = f.go.roots[id], key = `${f.path}|${id}`;
    if (!r || seen.has(key) || seen.size > 20) return [];
    const next = new Set(seen).add(key), front = wrapped.get(key) || [];
    const from = (list) => list.flatMap((e) => places(e.f, e.at.root, next).slice(0, 50).map((p) => ({ prefix: join(p.prefix, e.at.prefix), mw: [...p.mw, ...wrap(e.f, e.at.mw, p.prefix), ...front], lost: p.lost }))).slice(0, 50);
    if (r.kind === 'param') { const got = from(handed.get(`${f.path}|${r.fn}|${r.k}`) || []); return got.length ? got : [{ prefix: '', mw: front, lost: r.fn.split('.').pop() }]; }
    const at = from(mounted.get(key) || []);
    if (at.length) return at;
    let mw = front;
    if (r.from) for (const fn of find(f, r.from).fns.slice(0, 3)) for (const x of rootsOf.get(`${fn.f.path}|${keyOf(fn)}`) || []) mw = [...mw, ...wrap(fn.f, x.mw)];
    if (r.kind === 'free') {
      const kept = byField.get(`${dirOf(f.path)}|${r.name.split('.').pop()}`) || [];
      // set up in another function: what's in front of it there may or may not come first
      if (kept.length === 1 && !(kept[0].f === f && kept[0].r === r)) return places(kept[0].f, kept[0].r.id, next).map((p) => ({ ...p, mw: [...p.mw, ...wrap(kept[0].f, kept[0].r.mw), ...mw] }));
      if (!f.go.imports[r.name] && (/^\w+$/.test(r.name) || kept.length > 1)) return [{ prefix: '', mw, lost: r.name.split('.').pop() }];
    }
    return [{ prefix: '', mw }];
  };

  const memo = new Map();
  const checkOf = (f, it, handler) => { if (handler) return check(f, it, true); if (!memo.has(it)) memo.set(it, check(f, it)); return memo.get(it); };
  const out = new Map();
  for (const f of own) {
    if (!f.routes?.length) continue;
    const at = new Map();
    out.set(f.path, f.routes.flatMap((route) => {
      if (!at.has(route.root)) { const p = places(f, route.root, new Set()); at.set(route.root, p.length ? p : [{ prefix: '', mw: [], lost: 'its router' }]); }
      const echo = f.go.late === 'root', list = route.own || [];
      const mine = list.map((it, i) => checkOf(f, it, i === (echo ? 0 : list.length - 1) && !it.called)).reduce(worse, NONE);
      return at.get(route.root).map((p) => {
        const full = join(p.prefix, route.path);
        const all = [...p.mw, ...wrap(f, route.mw, p.prefix)].filter((x) => !x.under || x.under.some((u) => under(u, full))).map((x) => checkOf(x.f, x.it));
        let c = [...all, mine].reduce(worse, NONE);
        const unknown = c.v === 'yes' || c.v === 'maybe' ? [] : [...all, ...list.map((it) => checkOf(f, it, false))].filter((x) => x.v === 'unknown').map((x) => x.name);
        if (c.v !== 'yes' && c.v !== 'maybe') c = p.lost ? { v: 'lost', name: p.lost } : { v: 'no' };
        return { route, prefix: p.prefix, check: { v: c.v, ...(c.name ? { name: c.name } : {}), ...(c.own ? { own: true } : {}), ...(unknown.length ? { unknown: [...new Set(unknown)] } : {}) } };
      });
    }));
  }
  return out;
}
