// Endpoints whose address is where their file sits: SvelteKit's src/routes/api/items/+server.ts, and Nuxt's (Nitro's)
// server/api/items/[id].get.ts and server/routes/feed.ts. Next.js's are read in extract.mjs.
import { callArgs } from './common.mjs';

const KIT = /(?:^|\/)routes\/((?:.*\/)?)\+server\.(?:t|j)s$/;
const NUXT = /(?:^|\/)server\/(api|routes)\/(.+)\.[cm]?(?:t|j)s$/;
// server/api/ is a common folder name in any project, so a Nuxt file has to hand over a handler as well
const NUXT_HANDLER = /^[ \t]*export\s+default\s+(?:await\s+)?(?:define\w{0,40}Handler|cachedEventHandler|eventHandler|fromNodeMiddleware|\w{0,60}EventHandler)\s*(?:<|\()/m;

// [id=uuid] and [[lang]] are parameters like [id]; one inside a name ([id].json) reads as {id}.json
const segment = (s) => {
  const t = s.replace(/\[\[([^\]]{1,100})\]\]/g, '[$1]').replace(/\[([^\]=]{1,100})=[^\]]{1,100}\]/g, '[$1]');
  return /^\[[^\]]*\]$/.test(t) ? t : t.replace(/\[([^\]]{1,100})\]/g, '{$1}');
};
const address = (parts) => '/' + parts.filter(Boolean).map(segment).join('/');

export function fileRoutes(file, code, at) {
  const kit = KIT.exec(file);
  if (kit) {
    const path = address(kit[1].split('/').filter((s) => !/^\([^)]*\)$/.test(s)));
    const found = new Map();
    for (const m of code.matchAll(/^[ \t]*export\s+(?:async\s+)?(?:function|const|let)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|fallback)\b/gm)) if (!found.has(m[1])) found.set(m[1], m.index + m[0].search(/\S/));
    // export { handler as GET, handler as POST }
    for (const list of code.matchAll(/^[ \t]*export\s*\{([^}]{0,2000})\}/gm)) for (const m of list[1].matchAll(/(?:^|[\s,])(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|fallback)\s*(?=,|$)/g)) if (!found.has(m[1])) found.set(m[1], list.index);
    return [...found].map(([name, i]) => ({ method: name === 'fallback' ? 'ANY' : name, path, var: null, line: at(i), framework: 'sveltekit' }));
  }
  const nuxt = NUXT.exec(file), handler = nuxt && NUXT_HANDLER.exec(code);
  if (!handler) return [];
  const [, name, method] = /^(.*?)(?:\.(get|post|put|patch|delete|head|options))?(?:\.(?:dev|prod))?$/.exec(nuxt[2]);
  const parts = name.split('/').filter((s) => !/^\([^)]*\)$/.test(s));
  if (parts[parts.length - 1] === 'index') parts.pop();
  return [{ method: method ? method.toUpperCase() : 'ANY', path: address([nuxt[1] === 'api' ? 'api' : '', ...parts]), var: null, line: at(handler.index), framework: 'nuxt' }];
}

/** The framework that runs this file before its endpoints, or null. */
export const hookOf = (file) => (/(^|\/)hooks\.server\.[jt]s$/.test(file) ? 'sveltekit' : /(^|\/)server\/middleware\/[^/]+\.[cm]?[jt]s$/.test(file) ? 'nuxt' : null);

/**
 * A route file's code without its other methods' handlers, so a check in POST says nothing about DELETE beside it.
 * Helpers stay. A handler whose end can't be found stays too.
 */
export function handlerOnly(code, method) {
  let out = code;
  for (const m of [...code.matchAll(/^[ \t]*export\s+(?:async\s+)?(function|const|let)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/gm)].reverse()) {
    if (m[2] === method) continue;
    const from = m.index + m[0].length;
    let i = -1;
    if (m[1] === 'function') { const p = /^[^(]{0,200}\(/.exec(code.slice(from, from + 210)); i = p ? callArgs(code, from + p[0].length, 4000)?.end ?? -1 : -1; }
    else {
      const eq = /^[^=]{0,300}=\s{0,20}(?:async\s{1,5})?([\w$.]{0,100}(?:<[^>()]{0,100}>)?)\(/.exec(code.slice(from, from + 500));
      i = eq ? callArgs(code, from + eq[0].length, 40000)?.end ?? -1 : -1;
      if (eq?.[1] && i >= 0) { out = out.slice(0, m.index) + out.slice(i + 1); continue; } // withAuth(async () => { … })
    }
    const open = i < 0 ? null : /^[^{;]{0,300}\{/.exec(code.slice(i, i + 310));
    const end = open && callArgs(code, i + open[0].length, 40000, '}')?.end;
    if (end) out = out.slice(0, m.index) + out.slice(end + 1);
  }
  return out;
}

const READS_CALLER = /\blocals\.\w{0,40}(?:user|session|auth)|\bcookies\.get\(|\bgetCookie\(|\bauthorization\b|\bget(?:Token|Session|User|UserSession)\b|\brequireUserSession\b|\bserverSupabaseUser\b|\bjwt\.?verify\b|\bevent\.context\.\w{0,40}(?:user|session|auth)/i;
const TURNS_AWAY = /\berror\(\s*40[13]\b|\bstatus(?:Code)?\s*:\s*40[13]\b|\brequireUserSession\b|\b(?:sendRedirect|redirect)\([^;\n]{0,200}(?:log-?in|sign-?in|auth)/i;

/**
 * A SvelteKit hook or Nuxt server middleware that turns strangers away, and what it covers: every endpoint of its
 * app, or only the addresses it names (`only`), or all but those (`except`). Null when it doesn't check anyone.
 */
export function hookGuard(kit, file, code) {
  if (!READS_CALLER.test(code) || !TURNS_AWAY.test(code)) return null;
  const only = [], except = [];
  const PATH_TEST = /(!?)\s{0,5}[\w.?]{0,100}\??\.(?:startsWith|includes)\(\s{0,20}["'`](\/[^"'`\n]{0,200})["'`]/g;
  let read = 0;
  for (const m of [...code.matchAll(/\bif\s{0,5}\(/g)].slice(0, 200)) {
    const args = callArgs(code, m.index + m[0].length, 2000);
    const tests = args ? [...code.slice(m.index + m[0].length, args.end).matchAll(PATH_TEST)] : [];
    if (!tests.length) continue;
    read += tests.length;
    const rest = args.end + 1, brace = /^\s*\{/.exec(code.slice(rest, rest + 200));
    const block = brace && callArgs(code, rest + brace[0].length, 20000, '}');
    const body = block ? code.slice(rest, block.end) : code.slice(rest, rest + 500).split(/[;\n]/).find((x) => x.trim()) || '';
    // if (path.startsWith('/admin') && !user) error(401) checks /admin; if (path.startsWith('/login')) return … lets it by
    const checks = TURNS_AWAY.test(body), leaves = !checks && /\breturn\b/.test(body);
    if (!checks && !leaves) return null;
    for (const t of tests) ((t[1] === '!') === checks ? except : only).push(t[2]);
  }
  // an address compared some other way (a pattern, a list, ===, a test kept in a variable): which endpoints it covers, this can't tell
  if (read < [...code.matchAll(PATH_TEST)].length || (!read && /\b(?:pathname|route\.id|event\.path|getRequestURL)\b/.test(code))) return null;
  return { app: file.slice(0, file.search(kit === 'nuxt' ? /server\/middleware\// : /(?:src\/)?hooks\.server\./)), only, except };
}

/** Whether that hook runs a check for this endpoint of the graph. */
export function hookCovers(guard, r) {
  if (!r.f.startsWith(guard.app)) return false;
  const id = '/' + (r.f.split(/(?:^|\/)routes\//)[1] || ''); // event.route.id keeps the (group) folders
  const under = (p) => r.p.startsWith(p) || id.startsWith(p);
  return guard.only.length ? guard.only.some(under) && !guard.except.some(under) : !guard.except.some(under);
}
