// Go endpoints: net/http (with Go 1.22's "GET /orders/{id}" patterns), Gin, Echo, Fiber, chi and gorilla/mux,
// each under the groups it's registered in. Go code reuses short names (`api`, `r`) in every function, and chi's
// closures shadow `r` on purpose, so a group's prefix belongs to a variable in a place, not to a name in the file:
// the file is walked once, in order, with the prefixes known at that point.
import { phpBrackets as brackets } from './extract.mjs';

const VERBS = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|Get|Post|Put|Patch|Delete|Head|Options)$/;
const ANY = /^(?:HandleFunc|Handle|Any|All)$/;
const WITH_METHOD = /^(?:Handle|Method|MethodFunc|Add)$/; // r.Handle("GET", "/orders", h), chi's r.Method("GET", …)
const NESTS = /^(?:Group|Route|PathPrefix)$/;
const SAME = /^(?:Use|With|Subrouter|Name|Methods)$/; // hand back the router they're called on
const METHOD = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
// client.Post("/orders", "application/json", body) asks another server
const CLIENT = /(?:^|\.)(?:http|\w{0,60}[cC]lient)$/;

/** Go with the inside of every string and rune blanked, offsets kept. `code` has its comments blanked already. */
export function goBare(code) {
  return code.replace(/"(?:[^"\\\n]|\\.)*"|`[^`]*`|'(?:[^'\\\n]|\\.){1,10}'/g, (s) => s[0] + s.slice(1, -1).replace(/[^\n]/g, ' ') + s[0]);
}

const join = (a, b) => (b ? '/' + `${a}/${b}`.split('/').filter(Boolean).join('/') : a);

/** Lines that register endpoints, so their addresses aren't read as requests the file makes. */
export const GO_ROUTE_LINE = /\.(?:HandleFunc|Handle|GET|POST|PUT|PATCH|DELETE|Group|Route|PathPrefix)\(|(?<!\b(?:http|\w{0,60}[cC]lient))\.(?:Get|Post|Put|Patch|Delete|Head|Options|Any|All)\(\s*"[^"]*"\s*,/;

/** The endpoints a Go file registers: [{ method, path, var, line }], each with the prefix of its groups. */
export function goRoutes(code, at) {
  const routes = [];
  if (!/\.\s*(?:Handle|HandleFunc|Any|All|Method|MethodFunc|Add|GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|Get|Post|Put|Patch|Delete|Head|Options)\s*\(/.test(code)) return routes;
  const bare = goBare(code);
  const close = brackets(bare);
  // paths kept in a name, when the file gives it one value: const apiPrefix = "/api"
  const named = new Map();
  for (const m of code.matchAll(/(?<![\w.])([A-Za-z_]\w{0,80})(?:[ \t]+string)?[ \t]*:?=[ \t]*"(\/[^"\n]{0,300})"/g)) named.set(m[1], named.has(m[1]) && named.get(m[1]) !== m[2] ? null : m[2]);

  const env = new Map(); // variable -> prefix, as of here
  const undo = []; // per open block: what its own variables hid
  const declare = (name, prefix) => { undo[undo.length - 1]?.push([name, env.get(name)]); env.set(name, prefix); };
  const result = new Map(); // where a call's bracket closes -> the prefix of what it returns, and the variable it's kept in
  const closures = new Map(); // a func literal's offset -> the prefix of the router it's handed
  let params = null, assign = null;

  const str = /\s{0,200}"((?:[^"\\\n]|\\.){0,500})"\s{0,200}([,)])/y;
  const readString = (i) => { str.lastIndex = i; const m = str.exec(code); return m && { text: m[1], more: m[2] === ',', end: str.lastIndex }; };
  const word = /\s{0,200}([A-Za-z_]\w{0,80})\s{0,200}([,)])/y;
  const readName = (i) => { word.lastIndex = i; const m = word.exec(code); return m && named.get(m[1]) ? { text: named.get(m[1]), more: m[2] === ',', end: word.lastIndex } : null; };
  const literal = /\s{0,200}func\s{0,20}\(/y;

  const tokens = /\b(?:interface|struct)\s{0,20}\{\s{0,20}\}|[{}]|\bfunc\b|\.\s{0,80}([A-Za-z_]\w{0,60})\s{0,20}\(|(?<![\w.])([A-Za-z_][\w.]{0,120})\s{0,20}(:?)=(?!=)/g;
  for (const m of bare.matchAll(tokens)) {
    const [text, call, target, colon] = m, i = m.index;
    if (text === '{') {
      undo.push([]);
      if (params && i >= params.end) { for (const [name, prefix] of params.names) declare(name, prefix); params = null; }
    } else if (text === '}') {
      for (const [name, was] of (undo.pop() || []).reverse()) if (was === undefined) env.delete(name); else env.set(name, was);
    } else if (text === 'func') {
      let open = bare.indexOf('(', i);
      if (open < 0) continue;
      // func (s *Server) Routes(r *gin.Engine): the second brackets are the parameters
      if (i === 0 || bare[i - 1] === '\n') {
        const after = /^\s{0,20}\w{1,100}\s{0,20}\(/.exec(bare.slice(close(open), close(open) + 200));
        if (after && !bare.slice(i + 4, open).trim()) open = close(open) + after[0].length - 1;
      }
      const end = close(open);
      const names = bare.slice(open + 1, Math.min(end - 1, open + 2000)).split(',').map((p) => /^\s*([A-Za-z_]\w*)/.exec(p)?.[1]).filter(Boolean);
      params = { end, names: names.map((name, k) => [name, k ? '' : closures.get(i) || '']) };
    } else if (target) {
      const was = env.get(target) || '';
      const value = i + text.length;
      const copied = /^\s{0,20}([A-Za-z_][\w.]{0,120})[ \t]*(?:[\n;]|$)/.exec(bare.slice(value, value + 200));
      const prefix = (copied && env.get(copied[1])) || '';
      if (colon) declare(target, prefix); else env.set(target, prefix);
      assign = { name: target, was, value };
    } else if (call) {
      const open = i + text.length - 1;
      const before = bare.slice(Math.max(0, i - 200), i).trimEnd();
      const prev = before.endsWith(')') ? result.get(Math.max(0, i - 200) + before.length) : null;
      const recv = prev ? null : /(?<![\w.)\]])[A-Za-z_][\w.]*$/.exec(before)?.[0];
      let kept = prev?.kept, prefix = prev?.prefix || '';
      if (recv) {
        // api := r.Group("/api"): what the call returns is what `api` holds from here on
        kept = assign && !bare.slice(assign.value, i).slice(0, 300).trim().replace(recv, '').trim() ? assign : undefined;
        prefix = (kept && kept.name === recv ? kept.was : env.get(recv)) || '';
      }
      const first = readString(open + 1) || readName(open + 1);
      if (NESTS.test(call)) {
        const inner = first && !/\s/.test(first.text) ? join(prefix, first.text) : prefix;
        literal.lastIndex = first?.more ? first.end : open + 1;
        const fn = literal.exec(bare);
        if (fn) closures.set(fn.index + fn[0].indexOf('func'), inner);
        prefix = inner;
      } else if (VERBS.test(call) || ANY.test(call) || WITH_METHOD.test(call)) {
        const route = first && read(call, first, prefix, recv);
        if (route) routes.push({ ...route, var: null, line: at(i) });
      } else if (!SAME.test(call)) prefix = '';
      result.set(close(open), { prefix, kept });
      if (kept) env.set(kept.name, prefix);
    }
  }
  return routes;

  function read(call, first, prefix, recv) {
    let method = VERBS.test(call) ? call.toUpperCase() : 'ANY', path = first.text;
    if (!first.more || (/^[A-Z][a-z]/.test(call) && VERBS.test(call) && recv && CLIENT.test(recv))) return null; // no handler: a request, not an endpoint
    if (WITH_METHOD.test(call) && METHOD.test(path)) {
      const second = readString(first.end) || readName(first.end);
      if (!second?.more) return null;
      method = path; path = second.text;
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
    if (path ? path[0] !== '/' : !prefix) return null; // api.GET("", list) answers at the group's own address
    return { method, path: join(prefix, path) || '/' };
  }
}
