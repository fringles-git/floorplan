// Go endpoints: net/http (with Go 1.22's "GET /orders/{id}" patterns), Gin, Echo, Fiber, chi and gorilla/mux,
// each under the groups it's registered in. Go code reuses short names (`api`, `r`) in every function, and chi's
// closures shadow `r` on purpose, so a router belongs to a variable in a place, not to a name in the file: the file
// is walked once, in order, with the routers known at that point. What a router is handed to (a function in another
// file, chi's Mount) and what's put in front of it are kept for lib/go-checks.mjs, which joins the files together.
import { phpBrackets as brackets, phpBudget as budget } from './extract.mjs';

const VERBS = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|Get|Post|Put|Patch|Delete|Head|Options)$/;
const ANY = /^(?:HandleFunc|Handle|Any|All)$/;
const WITH_METHOD = /^(?:Handle|Method|MethodFunc|Add)$/; // r.Handle("GET", "/orders", h), chi's r.Method("GET", …)
const NESTS = /^(?:Group|Route|PathPrefix)$/;
const SAME = /^(?:Use|With|Subrouter|Name|Methods)$/; // hand back the router they're called on
const METHOD = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
// client.Post("/orders", "application/json", body) asks another server
const CLIENT = /(?:^|\.)(?:http|\w{0,60}[cC]lient)$/;
const KEYWORD = /^(?:if|for|switch|select|return|go|defer|case|func|range|make|len|cap|append|panic|new|string|int|byte|error)$/;

/** Go with the inside of every string and rune blanked, offsets kept. `code` has its comments blanked already. */
export function goBare(code) {
  return code.replace(/"(?:[^"\\\n]|\\.)*"|`[^`]*`|'(?:[^'\\\n]|\\.){1,10}'/g, (s) => s[0] + s.slice(1, -1).replace(/[^\n]/g, ' ') + s[0]);
}

const join = (a, b) => (b ? '/' + `${a}/${b}`.split('/').filter(Boolean).join('/') : a);

/** Lines that register endpoints, so their addresses aren't read as requests the file makes. */
export const GO_ROUTE_LINE = /\.(?:HandleFunc|Handle|GET|POST|PUT|PATCH|DELETE|Group|Route|PathPrefix)\(|(?<!\b(?:http|\w{0,60}[cC]lient))\.(?:Get|Post|Put|Patch|Delete|Head|Options|Any|All)\(\s*"[^"]*"\s*,/;

/** The endpoints a Go file registers: [{ method, path, var, line }], each with the prefix of its groups. */
export const goRoutes = (code, at) => goFile(code, at).routes;

/**
 * A Go file's endpoints, and what another file needs to finish them: { routes, go: { roots, edges, funcs, imports } }.
 * A root is a router the file didn't make from another one: a parameter, a variable, or a field.
 */
export function goFile(code, at) {
  const routes = [], roots = [], edges = [];
  const bare = goBare(code);
  const close = brackets(bare);
  const spend = budget(bare.length); // functions written inside one another are read once per level, up to a point
  const go = { roots, edges, funcs: goFuncs(code, bare, close), imports: goImports(code), late: /"github\.com\/gorilla\/mux"/.test(code) ? 'all' : /"github\.com\/labstack\/echo/.test(code) ? 'root' : '' };
  // paths kept in a name, when the file gives it one value: const apiPrefix = "/api"
  const named = new Map();
  for (const m of code.matchAll(/(?<![\w.])([A-Za-z_]\w{0,80})(?:[ \t]+string)?[ \t]*:?=[ \t]*"(\/[^"\n]{0,300})"/g)) named.set(m[1], named.has(m[1]) && named.get(m[1]) !== m[2] ? null : m[2]);

  // a router: which root it comes from, the prefix it adds, and what's in front of it. A group copies what its
  // parent has at that moment; a later parent.Use(…) isn't in front of it (except where `late` says otherwise).
  const router = (root, prefix = '', mw = [], parent = null) => ({ root, prefix, mw, parent, level: undo.length });
  const newRoot = (kind, name, more = {}) => { const r = { id: roots.length, kind, name, fn: fn?.key, ...more }; roots.push(r); const v = router(r); r.top = v; return v; };
  const put = (mw, list) => { for (const x of list) if (mw.length < 40) mw.push(x); }; // (a real router has a handful)
  const env = new Map(); // variable -> its router, as of here
  const undo = []; // per open block: what its own variables hid, and whether the block runs only sometimes
  let fn = null; // the function being read
  const declare = (name, v) => { undo[undo.length - 1]?.saved.push([name, env.get(name)]); env.set(name, v); };
  const known = (name) => { let v = env.get(name); if (!v) env.set(name, v = newRoot('free', name)); return v; };
  // `conds` counts the blocks around that run only sometimes, so a deep file isn't counted afresh at every call
  const conds = (depth = undo.length) => undo[depth - 1]?.conds || 0;
  const sometimes = (v) => conds() > conds(Math.min(v.level, undo.length));
  const result = new Map(); // where a call's bracket closes -> the router it returns, and the variable it's kept in
  const closures = new Map(); // a func literal's offset -> the router it's handed
  const later = []; // calls handed the result of a call inside them, read once that one is known
  let params = null, assign = null;

  const servedNames = new Set([...bare.matchAll(/(?:ListenAndServe\w{0,20}\([^()\n]{0,200},\s{0,20}|\bHandler:\s{0,20})([A-Za-z_]\w{0,80})/g)].map((m) => m[1]));
  const lineBefore = (i) => { const t = bare.slice(Math.max(0, i - 300), i); return t.slice(t.lastIndexOf('\n') + 1); };

  const str = /\s{0,200}"((?:[^"\\\n]|\\.){0,500})"\s{0,200}([,)])/y;
  const readString = (i) => { str.lastIndex = i; const m = str.exec(code); return m && { text: m[1], more: m[2] === ',', end: str.lastIndex }; };
  const word = /\s{0,200}([A-Za-z_]\w{0,80})\s{0,200}([,)])/y;
  const readName = (i) => { word.lastIndex = i; const m = word.exec(code); return m && named.get(m[1]) ? { text: named.get(m[1]), more: m[2] === ',', end: word.lastIndex } : null; };
  const literal = /\s{0,200}func\s{0,20}\(/y;

  // what a piece of code names: a function, a call and what it's given, or a function written in place
  const item = (a, b, depth = 0) => {
    while (a < b && /\s/.test(bare[a])) a++;
    const text = bare.slice(a, Math.min(b, a + 400));
    if (/^func\s{0,20}\(/.test(text)) { const o = bare.indexOf('{', close(bare.indexOf('(', a))); return { inline: o > 0 && o < b && spend(close(o) - o) ? summary(code, bare, close, o + 1, close(o) - 1, []) : null }; }
    if (/^\[\]/.test(text)) { const o = bare.indexOf('{', a); return { n: '', inner: o > 0 && o < b ? argsOf(bare, close, o).map(([x, y]) => item(x, y, depth + 1)).filter(Boolean) : [] }; }
    const m = /^&?((?:[A-Za-z_]\w{0,80}\.){0,6}[A-Za-z_]\w{0,80})/.exec(text);
    if (!m || depth > 4) return null;
    let i = a + m[0].length, n = m[1];
    if (i >= b || /^\s*(?:\.\.\.)?\s*$/.test(bare.slice(i, Math.min(b, i + 50)))) {
      const from = env.get(n)?.expr;
      return from && from[0] !== a ? item(from[0], statementEnd(from), depth + 1) : { n, of: typeOf(n) };
    }
    const out = { n, of: typeOf(n), args: [], inner: [] };
    // f(x), T{}.f, f(x)(next), chain.New(f, g).Then(h)
    for (let turn = 0; i < b && turn < 8; turn++) {
      if (bare[i] === '{' && !out.called) { out.of = n; i = close(i); continue; }
      const dot = /^\s*\.\s*([A-Za-z_]\w{0,80})/.exec(bare.slice(i, i + 120));
      if (dot) { if (!out.called) out.n = `${out.n}.${dot[1]}`; i += dot[0].length; continue; }
      if (bare[i] !== '(') break;
      for (const [x, y] of argsOf(bare, close, i)) {
        if (!out.called) out.args.push(code.slice(x, Math.min(y, x + 300)).trim());
        const it = item(x, y, depth + 1);
        if (it) out.inner.push(it);
      }
      out.called = true; i = close(i);
    }
    return out;
  };
  // where the value a variable is given ends, found when it's first needed
  const statementEnd = (from) => {
    if (from[1]) return from[1];
    let end = from[0];
    while (end < bare.length && bare[end] !== '\n' && bare[end] !== ';' && end < from[0] + 2000) end = /[([{]/.test(bare[end]) ? close(end) : end + 1;
    return (from[1] = end);
  };
  // what a variable was made from: h := handler.NewHandler(…), s := &Server{…}
  const typeOf = (n) => { const e = n.includes('.') && env.get(n.slice(0, n.indexOf('.')))?.expr; return e ? /^\s*&?([\w.]{1,120})/.exec(bare.slice(e[0], e[0] + 200))?.[1] : env.get(n.split('.')[0])?.type; };
  const items = (list, v) => list.map(([a, b]) => item(a, b)).filter(Boolean).map((x) => (v && sometimes(v) ? { ...x, maybe: true } : x));
  // the router a piece of code stands for: a variable, or a call that returned one
  const routerAt = ([a, b]) => {
    const t = bare.slice(a, Math.min(b, a + 200)).trim();
    if (/^&?[A-Za-z_][\w.]*$/.test(t)) return env.get(t.replace('&', '')) || null;
    while (b > a && /\s/.test(bare[b - 1])) b--;
    return result.get(b)?.v || null;
  };
  const place = (v) => ({ root: v.root.id, prefix: v.prefix, mw: [...v.mw] });

  const tokens = /\b(?:interface|struct)\s{0,20}\{\s{0,20}\}|[{}]|\bfunc\b|\.\s{0,80}([A-Za-z_]\w{0,60})\s{0,20}\(|(?<![\w.])([A-Za-z_][\w.]{0,120})\s{0,20}(:?)=(?!=)|(?<![\w.])([A-Za-z_]\w{0,80})\(/g;
  for (const m of bare.matchAll(tokens)) {
    const [text, call, target, colon, plain] = m, i = m.index;
    if (text === '{') {
      const line = lineBefore(i);
      undo.push({ saved: [], conds: conds() + (/^\s*(?:\}\s*else\b|if\b|switch\b|select\b)/.test(line) && !/\bfunc\s*\([^{]*$/.test(line) ? 1 : 0) });
      if (params && i >= params.end) { for (const [name, v] of params.names) declare(name, v()); params = null; }
    } else if (text === '}') {
      for (const [name, was] of (undo.pop()?.saved || []).reverse()) if (was === undefined) env.delete(name); else env.set(name, was);
    } else if (text === 'func') {
      let open = bare.indexOf('(', i);
      if (open < 0) continue;
      let own = null;
      // func (s *Server) Routes(r *gin.Engine): the second brackets are the parameters
      if (i === 0 || bare[i - 1] === '\n') {
        const first = open;
        const after = /^\s{0,20}(\w{1,100})\s{0,20}(?:\[[^\]\n]{0,200}\]\s{0,5})?\(/.exec(bare.slice(close(open), close(open) + 400));
        if (after && !bare.slice(i + 4, open).trim()) open = close(open) + after[0].length - 1;
        const me = open !== first && /^\(\s*(\w+)\s+\*?\s*(\w+)/.exec(bare.slice(first, first + 200));
        own = fn = { key: open === first ? bare.slice(i + 4, open).trim().replace(/\[.*/, '') : `${me?.[2] || ''}.${after?.[1] || ''}`, self: me };
      }
      const end = close(open), given = closures.get(i), here = fn;
      const names = argsOf(bare, close, open).map(([a, b]) => /^\s*([A-Za-z_]\w*)/.exec(bare.slice(a, b))?.[1]);
      params = { end, names: names.map((name, k) => [name, () => (k === 0 && given) || (own ? newRoot('param', name, { fn: here.key, k }) : newRoot('closure', name))]).filter(([name]) => name) };
      if (own?.self) params.names.push([own.self[1], () => Object.assign(newRoot('self', own.self[1]), { type: own.self[2] })]);
    } else if (target) {
      const was = env.get(target);
      const value = i + text.length;
      const copied = /^\s{0,20}([A-Za-z_][\w.]{0,120})[ \t]*(?:[\n;]|$)/.exec(bare.slice(value, value + 200));
      let v = copied && env.get(copied[1]);
      if (!v) {
        v = Object.assign(newRoot('local', target), { expr: [value] });
        const made = /^\s{0,20}([A-Za-z_][\w.]{0,120})\(\s{0,20}\w{0,80}\s{0,20}\)[ \t]*(?:[\n;]|$)/.exec(bare.slice(value, value + 260));
        if (made) v.root.from = made[1];
      }
      if (colon) declare(target, v); else env.set(target, v);
      assign = { name: target, was, value };
    } else {
      const open = i + text.length - 1, end = close(open), name = call || plain;
      if (plain && (KEYWORD.test(plain) || /\bfunc\s*(?:\([^)\n]*\)\s*)?$/.test(bare.slice(Math.max(0, i - 200), i)))) continue;
      const before = bare.slice(Math.max(0, i - 200), i).trimEnd();
      const prev = call && before.endsWith(')') ? result.get(Math.max(0, i - 200) + before.length) : null;
      const recv = plain || prev ? null : /(?<![\w.)\]])[A-Za-z_][\w.]*$/.exec(before)?.[0];
      const routing = call && (NESTS.test(call) || SAME.test(call) || VERBS.test(call) || ANY.test(call) || WITH_METHOD.test(call) || call === 'Mount');
      let kept = prev?.kept, v = prev?.v || null;
      if (recv && routing) {
        // api := r.Group("/api"): what the call returns is what `api` holds from here on
        kept = assign && !bare.slice(assign.value, i).slice(0, 300).trim().replace(recv, '').trim() ? assign : undefined;
        v = kept && kept.name === recv ? kept.was || known(recv) : known(recv);
      }
      if (!routing) {
        // a router handed to another function: users.Register(v1.Group("/users")), requireAuth(mux)
        const full = plain || `${recv || '?'}.${call}`;
        const lineFrom = lineBefore(i - (recv ? recv.length : 0));
        const kept2 = /([A-Za-z_]\w*)\s*:?=\s*(?:[\w.]+\()*$/.exec(lineFrom)?.[1];
        const served = /(?:ListenAndServe\w*\([^()]*,|\bServe\([^()]*,|\bHandler\s*[:=]|\breturn)\s*(?:[\w.]+\()*$/.test(lineFrom) || (kept2 && servedNames.has(kept2));
        const list = argsOf(bare, close, open), cond = conds() > 0;
        const type = recv && typeOf(`${recv}.x`);
        const { key } = fn || {};
        const made = result.get(end) || {};
        result.set(end, { ...made, v: null, call: { n: full, of: type } });
        list.forEach((span, k) => {
          const now = routerAt(span), add = (r) => { if (r && edges.length < 5000) edges.push({ n: full, of: type, k, at: place(r), it: served ? item(recv ? i - recv.length : i, end) : null, cond, fn: key }); };
          if (now) add(now); else if (/\)\s*$/.test(bare.slice(Math.max(span[0], span[1] - 50), span[1]))) later.push(() => add(routerAt(span)));
        });
        continue;
      }
      if (!v) v = router(newRoot('unknown', '').root);
      const first = readString(open + 1) || readName(open + 1);
      const rest = argsOf(bare, close, open);
      if (NESTS.test(call)) {
        const inner = router(v.root, first && !/\s/.test(first.text) ? join(v.prefix, first.text) : v.prefix, [...v.mw], v);
        literal.lastIndex = first?.more ? first.end : open + 1;
        const f = literal.exec(bare);
        if (f) closures.set(f.index + f[0].indexOf('func'), inner);
        put(inner.mw, items(rest.slice(first ? 1 : 0).filter(([a]) => !/^\s*func\b/.test(bare.slice(a, a + 40))), v));
        v = inner;
      } else if (call === 'Use') {
        // Fiber: app.Use("/admin", auth) and app.Use([]string{"/a", "/b"}, auth) cover those addresses only
        const at0 = rest[0] && code.slice(rest[0][0], Math.min(rest[0][1], rest[0][0] + 2000)).trim();
        const under = first ? [first.text] : /^\[\]\s*string\s*\{/.test(at0 || '') ? [...at0.matchAll(/"([^"\n]{0,300})"/g)].map((x) => x[1]) : null;
        const given = items(under ? rest.slice(1) : rest, v);
        const maybePath = !under && given.length > 1 && !given[0].inline && !given[0].args && given[0].n; // a name that may be an address
        put(v.mw, given.map((x, k) => ({ ...x, ...(under ? { under: under.map((p) => join(v.prefix, p) || '/') } : {}), ...(maybePath && k ? { after: maybePath } : {}) })));
      } else if (call === 'With') v = router(v.root, v.prefix, [...v.mw, ...items(rest, v)], v);
      else if (call === 'Subrouter') v = router(v.root, v.prefix, [...v.mw], v);
      else if (call === 'Mount') {
        const under = { ...place(v), prefix: first ? join(v.prefix, first.text) : v.prefix };
        const span = rest[1];
        if (first && span) { const sub = routerAt(span), it = item(...span); if (sub?.root.kind === 'local' && !sub.root.from) edges.push({ child: sub.root.id, at: under }); else if (it?.called) edges.push({ n: it.n, of: it.of, made: true, at: { ...under, mw: under.mw } }); }
      } else if (!SAME.test(call)) {
        const route = first && read(call, first, v.prefix, recv);
        if (route) {
          const spans = rest.slice(route.skip);
          delete route.skip;
          // mux.Handle("/api/", requireAuth(api)) puts another router there
          const text = spans.length === 1 ? bare.slice(spans[0][0], Math.min(spans[0][1], spans[0][0] + 500)) : '';
          const sub = ANY.test(call) && !/\bfunc\b/.test(text) ? [...text.matchAll(/(?<![\w.])([A-Za-z_][\w.]*)(?=\s*(?:[),]|$))/g)].map((x) => env.get(x[1])).find((r) => r && r !== v && r.root.kind === 'local' && r.root.used) : null;
          if (sub) edges.push({ child: sub.root.id, at: { ...place(v), prefix: /\bStripPrefix\b/.test(text) ? route.path : '', mw: [...v.mw, ...items(spans, v)] } });
          else {
            v.root.used = true;
            routes.push({ ...route, var: null, line: at(i), root: v.root.id, mw: [...v.mw], on: v, own: items(spans) });
          }
        }
      }
      result.set(end, { v, kept });
      if (kept) env.set(kept.name, v);
    }
  }
  for (const f of later) f();
  // gorilla/mux and Echo's own Use cover the routes registered before it too
  for (const r of routes) {
    if (go.late) for (let v = r.on; v; v = v.parent) if (go.late === 'all' || !v.parent) for (const x of v.mw) if (!r.mw.includes(x)) r.mw.push(x);
    delete r.on;
  }
  for (const r of roots) { r.mw = r.top.mw; delete r.top; }
  return { routes, go };

  function read(call, first, prefix, recv) {
    let method = VERBS.test(call) ? call.toUpperCase() : 'ANY', path = first.text, skip = 1;
    if (!first.more || (/^[A-Z][a-z]/.test(call) && VERBS.test(call) && recv && CLIENT.test(recv))) return null; // no handler: a request, not an endpoint
    if (WITH_METHOD.test(call) && METHOD.test(path)) {
      const second = readString(first.end) || readName(first.end);
      if (!second?.more) return null;
      method = path; path = second.text; skip = 2;
    } else if (!VERBS.test(call) && !ANY.test(call)) return null;
    // Go 1.22: "GET /orders/{id}", "example.com/orders", "/files/{path...}", "/{$}"
    if (/^Handle/.test(call)) {
      const p = /^(?:([A-Z]{3,10})[ \t]+)?[\w.:-]{0,200}(\/.*)?$/.exec(path);
      if (!p) return null;
      if (p[1]) method = p[1];
      path = p[2] ?? (path ? null : '');
      if (path == null) return null;
      path = path.replace(/\{\$\}$/, '').replace(/\{\w+\.\.\.\}$/, '*');
    }
    if (path ? path[0] !== '/' : !prefix && !/^(?:param)$/.test(env.get(recv)?.root.kind)) return null; // api.GET("", list) answers at the group's own address
    return { method, path: join(prefix, path) || '/', skip };
  }
}

/** The arguments between the brackets that open at `open`, as [start, end] offsets. */
function argsOf(bare, close, open) {
  const end = close(open) - 1, out = [];
  let from = open + 1;
  for (let i = from; i < end; i++) {
    const c = bare[i];
    if (c === '(' || c === '[' || c === '{') i = close(i) - 1;
    else if (c === ',') { out.push([from, i]); from = i + 1; }
  }
  if (bare.slice(from, Math.min(end, from + 500)).trim()) out.push([from, end]);
  return out;
}

const goImports = (code) => {
  const out = {};
  const open = /^import\s*\(/m.exec(code), end = open ? code.indexOf(')', open.index) : -1;
  const block = end < 0 ? '' : code.slice(open.index + open[0].length, end);
  for (const m of [...block.matchAll(/(?:^|[\n;])\s*(?:([\w.]+)[ \t]+)?"([^"\n]+)"/g), ...code.matchAll(/^import\s+(?:([\w.]+)\s+)?"([^"\n]+)"/gm)]) out[m[1] || m[2].replace(/\/v\d+$/, '').split('/').pop().replace(/^go-|\.v\d+$/g, '')] = m[2];
  return out;
};

const FUNC = /^func[ \t]+(?:\(\s*(?:\w+[ \t]+)?\*?\s*(\w+)[^)\n]{0,100}\)[ \t]*)?(\w+)[ \t]*(?:\[[^\]\n]{0,200}\])?\(/gm;

/** Every top-level function: { name, recv, ret, ...summary }. */
function goFuncs(code, bare, close) {
  const out = [];
  for (const m of bare.matchAll(FUNC)) {
    const open = m.index + m[0].length - 1, after = close(open);
    let body = after;
    while (body < bare.length && bare[body] !== '{' && bare[body] !== '\n') body = bare[body] === '(' ? close(body) : /^(?:interface|struct)\s*\{/.test(bare.slice(body, body + 20)) ? close(bare.indexOf('{', body)) : body + 1;
    if (bare[body] !== '{') continue;
    const params = argsOf(bare, close, open).map(([a, b]) => /^\s*([A-Za-z_]\w*)/.exec(bare.slice(a, b))?.[1]);
    out.push({ name: m[2], recv: m[1] || '', ret: /^\s*\(?\s*\*?\s*(?:\w+\.)?(\w+)/.exec(bare.slice(after, body))?.[1] || '', ...summary(code, bare, close, body + 1, close(body) - 1, params) });
  }
  return out;
}

// a request being looked at: its headers, cookies or session, or itself handed to something that may
const READS_CALLER = /\b(?:Header|GetHeader|Cookies?|BasicAuth|Authorization|Locals|Context\(\)\.Value|FormValue|Query|TLS)\b|\.Get\(|(?<!\b(?:Error|JSON|Render|Respond|Redirect|Write\w{0,20}|String|Status|SendString|ServeHTTP|next|Next|Printf?|Println|Info|Warn|Debug)\s{0,2})\((?:[^()\n]{0,80},\s{0,5})?(?:r|req|request|c|ctx)\s{0,5}[,)]/;
// refusing a forged form or another site's page says nothing about who is calling
const FORGERY = /[cx]srf|origin|referr?er/i;
const REFUSES = /(?<![=!]=\s{0,3}(?:http\.|fiber\.)?|case\s{1,5}(?:http\.|fiber\.)?|\w)(?:Status)?(?:(Unauthorized|401|ErrUnauthorized|Unauthenticated)|(Forbidden|403|ErrForbidden))(?!\w)|\b(?:Redirect|RedirectTo)\([^\n]{0,200}(?:log-?in|sign-?in)/gi;
const ABOUT_CALLER = /\b\w*(?:user|token|session|role|admin|claims|auth|permission|principal|account)\w*/i;
const GOES_ON = /\.Next\(\s*\)|\bnext\s*\(|\bnext\.\w+\(|\b(?:h|handler)\.ServeHTTP\(/;
// a branch for callers who sent nothing, or for some addresses, or a switch that turns the check off
const MISSING = /==\s*(?:""|nil|0|false)|!\s*[\w(]|\berr\w*\s*!=\s*nil|\b(?:Path|URL|RequestURI|FullPath)\b/;

/**
 * What a function does with a caller: where it turns one away, whether it also lets one through who sent nothing, and
 * the functions it leaves that to. { no: [{ gate, soft }], always, pass, skipper, calls: [{ n, how }] }
 */
function summary(code, bare, close, from, to, params) {
  const blocks = []; // [start, end, header] of each if/else, in order
  const text = bare.slice(from, to), real = code.slice(from, to);
  for (const m of text.matchAll(/(?<!\w)(?:if\b|case\b|else\s*\{)/g)) {
    if (blocks.length > 400) return { no: [], calls: [], pass: true }; // nothing a check looks like
    const i = from + m.index;
    if (m[0] === 'case') { const next = /\n\s*(?:case\b|default\b|\})/.exec(bare.slice(i + 4, Math.min(to, i + 4000))); blocks.push([i, i + 4 + (next?.index ?? 0), 'case']); continue; }
    let o = i;
    while (o < to && bare[o] !== '{' && o < i + 2000) o = bare[o] === '(' ? close(o) : o + 1;
    if (bare[o] === '{') blocks.push([o, Math.min(close(o), to), m[0] === 'if' ? code.slice(i + 2, o).trim() : 'else', i]);
  }
  const around = (i) => blocks.filter(([a, b]) => a <= i && i < b);
  const inHead = (i) => blocks.find(([a, , , s]) => s !== undefined && s <= i && i < a);
  const no = [], calls = [];
  let pass = false, skipper = false, always = false;
  for (const m of [...real.matchAll(REFUSES)].slice(0, 60)) {
    const i = from + m.index;
    if (inHead(i)) continue;
    const chain = around(i);
    const gate = chain.map(([, , h]) => /^(!?)\s*(\w+)$/.exec(h)).find((g) => g && params.includes(g[2]));
    const soft = !!m[2];
    if (soft && !ABOUT_CALLER.test(real)) continue;
    if (chain.some(([, , h]) => FORGERY.test(h))) continue;
    no.push({ ...(gate ? { gate: [params.indexOf(gate[2]), !gate[1]] } : {}), ...(soft ? { soft } : {}) });
    if (!chain.length) always = true;
  }
  for (const m of [...text.matchAll(new RegExp(GOES_ON.source, 'g'))].slice(0, 60)) {
    const chain = around(from + m.index);
    if (!chain.length) always = false;
    if (chain.some(([, , h]) => /\bSkip\w*\b|\.Next\s*(?:\(|!=)/.test(h))) skipper = true;
    else if (chain.some(([, , h]) => MISSING.test(h))) pass = true;
  }
  for (const m of [...text.matchAll(/(?<![\w.])((?:[A-Za-z_]\w{0,80}\.){0,5}[A-Za-z_]\w{0,80})\(/g)].slice(0, 200)) {
    if (KEYWORD.test(m[1]) || /(?:^|\.)(?:ServeHTTP|[nN]ext)$/.test(m[1])) continue; // letting the request go on isn't a check
    const i = from + m.index, head = inHead(i), chain = around(i);
    const body = head && bare.slice(head[0], head[1]);
    const gate = chain.map(([, , h]) => /^(!?)\s*(\w+)$/.exec(h)).find((g) => g && params.includes(g[2]));
    // what it's handed that a check could turn on: true, false, or one of this function's own parameters
    const given = params.length || /\b(?:true|false)\b/.test(bare.slice(i, i + 300)) ? argsOf(bare, close, i + m[0].length - 1).slice(0, 8).map(([x, y]) => { const t = bare.slice(x, Math.min(y, x + 90)).trim(); return /^(?:true|false)$/.test(t) ? t : params.includes(t) ? params.indexOf(t) : null; }) : [];
    calls.push({ n: m[1], ...(gate ? { gate: [params.indexOf(gate[2]), !gate[1]] } : {}), ...(given.some((x) => x !== null) ? { given } : {}), how: head ? (/\breturn\b/.test(body) && !GOES_ON.test(body) && !chain.length ? 'must' : 'may') : chain.length ? 'may' : 'must', ...(/\b(?:Skip|Next\s*:|Filter\s*:)/.test(bare.slice(i, Math.min(close(i + m[0].length - 1), i + 2000))) ? { skip: true } : {}) });
  }
  return { no, calls, always, pass, skipper, ...(READS_CALLER.test(real) || ABOUT_CALLER.test(text.replace(/\b\w*(?:Unauthorized|Unauthenticated)\w*/g, '')) ? { reads: true } : {}) };
}
