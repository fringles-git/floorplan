// Vercel serverless functions: in a project deployed to Vercel, each JavaScript or TypeScript file under its
// api/ folder is one function, served at the file's own address (api/orders/[id].js at /api/orders/[id], an index
// file at its folder's). Files and folders starting with _ or a dot hold code the functions share. A vercel.json
// rewrite can serve the same function at another address too. Next.js has rules of its own for its API routes
// (extract.mjs), so a Next.js project is left alone, and so is a function that runs a router (Express, Hono…),
// whose own routes are the endpoints.
import path from 'node:path';
import { stripJsonComments } from './common.mjs';
import { stripCStyle } from './extract.mjs';

const P = path.posix;
const FUNCTION_FILE = /\.(?:js|mjs|cjs|ts|mts|cts|jsx|tsx)$/;
const NOT_A_FUNCTION = /\.d\.[cm]?ts$|\.(?:test|spec)\.[cm]?[jt]sx?$|\.config\.[cm]?[jt]s$/;
// samples in a test folder are no real deployment (as for the other frameworks)
const TEST_DIR = /(^|\/)(tests?|__tests__|spec|specs|e2e|fixtures?)\//;
const METHODS = 'GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS';
const DEFAULT_EXPORT = /^[ \t]*export\s+default\b|^[ \t]*export\s*\{[^}]{0,500}(?:\bas\s+default\b|\bdefault\s*[,}])|\bmodule\.exports\s*=|^[ \t]*exports\.default\s*=/m;
const NAMED_EXPORT = new RegExp(`^[ \\t]*export\\s+(?:(?:async\\s+)?function|const|let)\\s+(${METHODS})\\b`, 'gm');
const MAX_REWRITES = 500;

const json = (text) => { try { const v = JSON.parse(stripJsonComments(text)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

/**
 * The methods a handler answers, read from how it looks at req.method: the ones it names when it turns the others
 * away (`if (req.method !== 'POST') return res.status(405)…`), or when it tells several apart. One that's only
 * singled out (`if (req.method === 'OPTIONS')`) says nothing about the rest, so that's any method, and so does one
 * singled out to be turned away (`if (req.method === 'GET') return res.status(405)…`).
 */
function branchMethods(code) {
  const found = new Set(), away = new Set();
  let refusals = (code.match(/\b405\b/g) || []).length, refused = false;
  const one = `(['"\`])(${METHODS})`;
  // the rest of a condition on the method, and the statement or short block it leads to
  const after = (i) => {
    const rest = code.slice(i, i + 700), m = /^([^{;]{0,300}?)\)\s*\{/.exec(rest);
    const end = m ? braceEnd(rest, m[0].length - 1) : rest.search(/[;}]/);
    return { cond: m ? m[1] : /^([^;]{0,300}?)\)\s*[\w$]/.exec(rest)?.[1] || '', then: end < 0 ? rest.slice(0, 210) : rest.slice(m ? m[0].length : 0, end), block: !!m };
  };
  // `=== 'GET') return res.status(405)`: that method is turned away
  const turnsAway = (i) => { const { then } = after(i); return then.length <= 300 && /\b405\b/.test(then); };
  // `!== 'GET')` followed by an error: the others are. One that only does more for them (a sign-in check) says nothing.
  const turnsOthersAway = (i) => { const { cond, then } = after(i); return !(/&&/.test(cond) && !/\bmethod\b/.test(cond)) && (/\b(?:40[045]|501)\b|\bthrow\b|not.?allowed/i.test(then) || /^[\s)]*return(?:\s+\w{1,40}\.end\(\s*\))?\s*;?\s*$/.test(then)); };
  const branch = (method, i) => { if (turnsAway(i)) { away.add(method); refusals--; } else found.add(method); };
  for (const m of code.matchAll(new RegExp(`\\bmethod\\s*([!=]==?)\\s*${one}\\2`, 'g'))) {
    if (m[1][0] === '!') { if (turnsOthersAway(m.index + m[0].length)) { found.add(m[3]); refused = true; } } else branch(m[3], m.index + m[0].length);
  }
  if (/\bswitch\s*\(\s*(?:\w{1,40}\.)?method\s*\)/.test(code)) for (const m of code.matchAll(new RegExp(`\\bcase\\s+${one}\\1`, 'g'))) branch(m[2], m.index + m[0].length);
  const listedOnly = []; // a list that's only looked at counts if the others are turned away somewhere
  for (const m of code.matchAll(/(!\s*(?:\(\s*)?)?\[([^\][]{1,200})\]\s*\.includes\(\s*(?:\w{1,40}\.)?method\b/g)) {
    const listed = [...m[2].matchAll(new RegExp(one + '\\1', 'g'))].map((x) => x[2]);
    const end = m.index + m[0].length;
    if (m[1]) { if (turnsOthersAway(end)) { for (const x of listed) found.add(x); refused = true; } } else if (turnsAway(end)) { for (const x of listed) away.add(x); refusals--; } else listedOnly.push(...listed);
  }
  if (refused || refusals > 0) for (const x of listedOnly) found.add(x);
  for (const x of ['OPTIONS', 'HEAD', ...away]) found.delete(x); // (OPTIONS is a CORS preflight)
  return found.size && (refused || refusals > 0 || (found.size > 1 && !away.size)) ? [...found] : [];
}

/** Where the { at `open` closes, outside strings, or -1 within 20,000 characters. */
function braceEnd(code, open) {
  let depth = 0, quote = '';
  for (let i = open; i < code.length && i < open + 20000; i++) {
    const c = code[i];
    if (quote) { if (c === '\\') i++; else if (c === quote || (c === '\n' && quote !== '`')) quote = ''; }
    else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{' || c === '(') depth++;
    else if ((c === '}' || c === ')') && !--depth) return i;
  }
  return -1;
}

/**
 * A function's code as one method runs it: without the branches only other methods take (`if (req.method === 'GET')
 * { … }`, `case 'GET':`, another exported method), so a sign-in check in one of them isn't taken for this one's.
 */
export function methodCode(code, method) {
  const drop = []; // [from, to)
  const statementEnd = (i) => {
    while (i < code.length && /\s/.test(code[i])) i++;
    if (code[i] === '{') { const e = braceEnd(code, i); return e < 0 ? -1 : e + 1; }
    for (let k = i; k < code.length && k < i + 2000; k++) { if (code[k] === '(' || code[k] === '{') { const e = braceEnd(code, k); if (e < 0) return -1; k = e; } else if (code[k] === ';' || code[k] === '\n') return k + 1; }
    return -1;
  };
  for (const m of [...code.matchAll(/\bif\s*\(/g)].slice(0, 200)) {
    const open = m.index + m[0].length - 1;
    if (!/\bmethod\b/.test(code.slice(open, open + 300))) continue;
    const shut = braceEnd(code, open);
    if (shut < 0 || shut - open > 500) continue;
    const cond = code.slice(open + 1, shut);
    const test = new RegExp(`\\bmethod\\s*([!=])==?\\s*(['"\`])(${METHODS})\\2`, 'g');
    const parts = cond.split('||').map((p) => [...p.matchAll(test)]);
    if (parts.some((p) => p.length !== 1)) continue; // not only about the method
    const not = parts[0][0][1] === '!';
    if (parts.some((p) => (p[0][1] === '!') !== not) || (not && parts.length > 1)) continue;
    const listed = parts.some((p) => p[0][3] === method);
    const then = statementEnd(shut + 1);
    if (then < 0) continue;
    if (listed === not) drop.push([shut + 1, then]);
    // the else is for the others, as long as the method is all the condition asks
    else if (!cond.includes('&&') && method !== 'ANY') { const e = /^\s*else\b/.exec(code.slice(then, then + 200)); const end = e ? statementEnd(then + e[0].length) : -1; if (end > 0) drop.push([then, end]); }
  }
  // case 'GET': … up to the next case; one with nothing in it shares the next one's code
  const cases = [...code.matchAll(new RegExp(`\\b(?:case\\s+(['"\`])(${METHODS})\\1|default)\\s*:`, 'g'))].slice(0, 200);
  let shared = [];
  for (const [k, m] of cases.entries()) {
    const from = m.index + m[0].length, sw = code.lastIndexOf('switch', m.index);
    const brace = sw < 0 ? -1 : code.indexOf('{', sw), last = brace < 0 ? -1 : braceEnd(code, brace);
    const to = Math.min(cases[k + 1]?.index ?? Infinity, last > 0 ? last : Infinity);
    shared.push(m[2] || 'default');
    if (to === Infinity || !code.slice(from, to).trim()) continue;
    const known = cases.some((x) => x[2] === method);
    if (!shared.includes(method) && !(shared.includes('default') && !known)) drop.push([from, to]);
    shared = [];
  }
  for (const m of code.matchAll(NAMED_EXPORT)) {
    if (m[1] === method) continue;
    const end = statementEnd(m.index + m[0].length);
    if (end > 0) drop.push([m.index, end]);
  }
  let out = '', from = 0;
  for (const [a, b] of drop.sort((x, y) => x[0] - y[0])) { if (b <= from) continue; if (a > from) out += code.slice(from, a); from = Math.max(from, b); }
  return out + code.slice(from);
}

/** The project's file a relative import in `file` leads to, or undefined. */
function importedFile(file, spec, has) {
  const to = P.join(P.dirname(file), spec), bare = to.replace(/\.[cm]?jsx?$/, '');
  return [to, ...['.ts', '.tsx', '.mts', '.js', '.mjs', '.cjs', '.jsx', '/index.ts', '/index.js'].map((x) => bare + x)].find((p) => p !== file && has(p));
}
/** Each `export { a, b as GET } [from '…']` in the code, as { names: [{ name, as }], spec, index }. */
function exportLists(code) {
  return [...code.matchAll(/^[ \t]*export\s*\{([^}]{0,1000})\}(?:\s*from\s*(['"])([^'"\n]{1,300})\2)?/gm)].slice(0, 100).map((m) => ({
    names: m[1].split(',').map((x) => /^([\w$]+)(?:\s+as\s+([\w$]+))?$/.exec(x.trim())).filter(Boolean).map((x) => ({ name: x[1], as: x[2] || x[1] })),
    spec: m[3], index: m.index + m[0].search(/\S/),
  }));
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const IS_METHOD = new RegExp(`^(?:${METHODS})$`);

/** Each `export * from './…'` in the code, as { spec, index }. */
const exportStars = (code) => [...code.matchAll(/^[ \t]*export\s*\*\s*from\s*['"](\.[^'"\n]{1,300})['"]/gm)].slice(0, 50).map((m) => ({ spec: m[1], index: m.index + m[0].search(/\S/) }));

/** The HTTP methods a file exports, itself or from another file (export { GET } from, export * from): Map of method -> index. */
function exportedMethods(file, has, read, seen = new Set()) {
  const found = new Map();
  if (seen.has(file) || seen.size >= 20) return found;
  seen.add(file);
  const code = stripCStyle(read(file));
  for (const m of code.matchAll(NAMED_EXPORT)) found.set(m[1], m.index + m[0].search(/\S/));
  for (const x of exportLists(code)) for (const n of x.names) if (IS_METHOD.test(n.as) && !found.has(n.as)) found.set(n.as, x.index);
  for (const x of exportStars(code)) {
    const to = importedFile(file, x.spec, has);
    if (to) for (const method of exportedMethods(to, has, read, seen).keys()) if (!found.has(method)) found.set(method, x.index);
  }
  return found;
}

/** A function's code, with comments blanked: its file's, and the files' it passes on (export { default } from '../src/orders.js'), however many lead there. */
export function functionCode(file, has, read) {
  const code = new Map(), seen = new Set(), todo = [[file, null]]; // a file, and the export of it that's passed on (null: the function's own)
  while (todo.length && seen.size < 40) {
    const [f, want] = todo.shift();
    if (seen.has(`${f}|${want}`) || (!code.has(f) && code.size >= 12)) continue;
    seen.add(`${f}|${want}`);
    if (!code.has(f)) code.set(f, stripCStyle(read(f)));
    // (`default as database` passes on something else than a handler)
    const wanted = (as) => (want === null ? as === 'default' || IS_METHOD.test(as) : as === want);
    for (const x of exportLists(code.get(f))) if (x.spec?.startsWith('.')) for (const n of x.names) if (wanted(n.as)) todo.push([importedFile(f, x.spec, has), n.name]);
    if (want === null || IS_METHOD.test(want)) for (const x of exportStars(code.get(f))) {
      const to = importedFile(f, x.spec, has);
      if (to) for (const method of exportedMethods(to, has, read).keys()) if (wanted(method)) todo.push([to, method]);
    }
    while (todo.length && !todo[0][0]) todo.shift();
  }
  return [...code.values()].join('\n');
}

// making a server or router whose own routes are the endpoints: express(), new Hono(), Fastify({ … })
const MAKES_ROUTER = /(?<![\w$.])(?:express(?:\.Router)?|[Ff]astify|new\s+(?:Hono|Koa|Elysia|OpenAPIHono))\s*(?:<[^;()]{0,200}>\s*)?\(/;
/** What each name a file imports stands for: name -> { spec, name }, its name there ('default' for a default import or a whole module). */
function importsOf(code) {
  const found = new Map();
  const list = (text, spec, sep) => { for (const x of text.split(',').slice(0, 100)) { const [name, as = name] = x.trim().replace(/^type\s+/, '').split(sep); if (/^[\w$]{1,60}$/.test(as)) found.set(as, { spec, name }); } };
  for (const m of [...code.matchAll(/^[ \t]*import\b(?!\s+type\b)([^;'"]{1,1000}?)\bfrom\s*['"]([^'"\n]{1,300})['"]/gm)].slice(0, 300)) {
    const braces = /\{([^}]*)\}/.exec(m[1]);
    if (braces) list(braces[1], m[2], /\s+as\s+/);
    const whole = /^\s*(?:\*\s*as\s+)?([\w$]{1,60})/.exec(m[1])?.[1];
    if (whole) found.set(whole, { spec: m[2], name: 'default' });
  }
  for (const m of [...code.matchAll(/\b(?:const|let|var)\s+(?:([\w$]{1,60})|\{([^}]{0,500})\})\s*=\s*require\(\s*['"]([^'"\n]{1,300})['"]\s*\)(?:\.([\w$]{1,60}))?/g)].slice(0, 300)) {
    if (m[1]) found.set(m[1], { spec: m[3], name: m[4] || 'default' }); else list(m[2], m[3], /\s*:\s*/);
  }
  return found;
}
/** Whether what the file exports by default is a router: one it makes, or one another file of the project does. */
function exportsRouter(file, has, read, routed) {
  const parsed = new Map(), seen = new Set();
  const fileOf = (f) => { if (!parsed.has(f)) { const code = stripCStyle(read(f)); parsed.set(f, { code, imports: importsOf(code) }); } return parsed.get(f); };
  // the { … } of a function that starts at `at`
  const bodyAt = (code, at) => { const open = /^[^;{}]{0,400}?\)[^;{}()]{0,200}\{/.exec(code.slice(at, at + 800)); const end = open ? braceEnd(code, at + open[0].length - 1) : -1; return end > 0 ? code.slice(at + open[0].length, end) : null; };
  // what a function that starts at `at` runs: its { … }, or what an arrow without one gives
  const runs = (code, at) => {
    const arrow = /^[^;{}]{0,400}?=>\s*(?![\s{])([^;]{1,300})/.exec(code.slice(at, at + 800));
    return arrow ? arrow[1].split(/\n(?=[^\s.)?:])/)[0] : bodyAt(code, at) ?? '';
  };
  // app, serverless(app), (req, res) => app(req, res); a function is judged by handsOver
  const expression = (f, text) => {
    const spec = /^\s*require\(\s*['"]([^'"\n]{1,300})['"]\s*\)(?:\.([\w$]{1,60}))?/.exec(text);
    if (spec) return imported(f, { spec: spec[1], name: spec[2] || 'default' });
    if (MAKES_ROUTER.test(text)) return true;
    return [...new Set(text.match(/(?<![\w$.'"])[A-Za-z_$][\w$]{0,60}/g) || [])].slice(0, 40).some((name) => local(f, name));
  };
  const imported = (f, { spec, name }) => { const to = spec.startsWith('.') && importedFile(f, spec, has); return !!to && ((name === 'default' && routed.has(to)) || exported(to, name)); };
  const local = (f, name) => {
    const key = `${f}|${name}`;
    if (seen.has(key) || seen.size >= 100) return false;
    seen.add(key);
    const { code, imports } = fileOf(f);
    if (imports.has(name)) return imported(f, imports.get(name));
    const n = escapeRe(name);
    const made = new RegExp(`\\b(?:const|let|var)\\s+${n}(?![\\w$])\\s*(?::[^=;\\n]{1,100})?=\\s*([^\\n;]{1,200})`).exec(code);
    if (made) return isFunction(made[1]) ? routes(f, code, made.index + made[0].length - made[1].length) : expression(f, made[1]);
    const fn = new RegExp(`\\bfunction\\s+${n}(?![\\w$])`).exec(code);
    return !!fn && routes(f, code, fn.index);
  };
  const isFunction = (text) => /^(?:async\b|function\b|\([^()]{0,300}\)\s*(?::[^=]{1,100})?=>|[\w$]{1,60}\s*=>)/.test(text);
  // a function that makes a router and returns it: createApp()
  const makesOne = (code, at) => {
    const body = bodyAt(code, at);
    return !!body && MAKES_ROUTER.test(body) && [...body.matchAll(/\breturn\s+([^\n;]{1,200})/g)].slice(0, 20).some(([, given]) => MAKES_ROUTER.test(given)
      || (/^[\w$]{1,60}$/.test(given.trim()) && MAKES_ROUTER.test(new RegExp(`\\b(?:const|let|var)\\s+${escapeRe(given.trim())}(?![\\w$])[^=;\\n]{0,100}=([^\\n;]{1,200})`).exec(body)?.[1] || '')));
  };
  // a function that hands the request to a router: app(req, res), app.handle(req), serverless(app)(req, res). One that
  // only makes a router, and answers the request itself, is a handler like any other
  const handsOver = (f, text) => [...text.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]{0,60})(?:\.[\w$]{1,60}){0,3}\s*\(\s*(?:(?:['"]request['"]\s*,\s*)?(?:req|request)\b|([\w$]{1,60})\s*\)\s*\(\s*(?:req|request)\b)/g)].slice(0, 20).some((m) => local(f, m[2] || m[1]));
  const routes = (f, code, at) => makesOne(code, at) || handsOver(f, runs(code, at));
  const exported = (f, name) => {
    // (files can lead back to each other)
    const key = `${f}|export ${name}`;
    if (seen.has(key) || seen.size >= 100) return false;
    seen.add(key);
    const { code } = fileOf(f);
    for (const x of exportLists(code)) for (const n of x.names) if (n.as === name) return x.spec ? imported(f, { spec: x.spec, name: n.name }) : local(f, n.name);
    if (name === 'default') {
      const m = /(?:^[ \t]*export\s+default\b|\bmodule\.exports\s*=|^[ \t]*exports\.default\s*=)([^\n;]{0,300})/m.exec(code);
      if (!m) return false;
      const at = m.index + m[0].length - m[1].length;
      if (isFunction(m[1].trim())) return handsOver(f, runs(code, at));
      return expression(f, m[1]);
    }
    if (new RegExp(`\\bexports(?:\\.${escapeRe(name)}\\s*=|\\s*=\\s*\\{[^}]{0,1000}(?<![\\w$])${escapeRe(name)}(?![\\w$]))|^[ \\t]*export\\s+(?:async\\s+)?(?:const|let|var|function)\\s+${escapeRe(name)}(?![\\w$])`, 'm').test(code)) return local(f, name);
    return exportStars(code).some((x) => imported(f, { spec: x.spec, name }));
  };
  return exported(file, 'default');
}

/** A vercel.json address as the map writes one: :id as [id], :path* and (.*) as [...path]; null when it's another pattern. */
function rewritePath(source) {
  if (typeof source !== 'string' || !source.startsWith('/') || source.length > 300) return null;
  const p = source.replace(/:(\w+)[*+]|:(\w+)\(\.[*+]\)/g, (m, a, b) => `[...${a || b}]`).replace(/\(\.[*+]\)/g, '[...path]').replace(/:(\w+)(?![\w(?])/g, '[$1]');
  return /^[\w\-./~@%[\]]+$/.test(p) ? p.replace(/(.)\/$/, '$1') : null;
}
/** An address with each parameter's name left out, to compare a rewrite's destination with a function's own. */
const shape = (p) => p.replace(/\[[^\]/]*\]/g, '[]').replace(/\.(?:js|ts|mjs)$/, '').replace(/\/index$/, '').replace(/(.)\/$/, '$1');

/**
 * The function address a rewrite's destination reaches, among `shapes`: itself, or the closest one with a parameter
 * there (/api/users/123 is api/users/[id].js), a fixed part before a [parameter], and that before a [...rest].
 */
function functionAt(destination, shapes) {
  const own = shape(destination);
  if (shapes.has(own)) return own;
  const want = own.split('/');
  let best = null, bestRank = '';
  for (const [key, [{ path: address }]] of shapes) {
    const parts = address.split('/');
    let rank = '', i = 0;
    for (; i < parts.length && rank !== null; i++) {
      if (/^\[\.\.\./.test(parts[i])) { rank = want.length > i ? rank + '1' : null; i = want.length; break; }
      else if (i >= want.length) rank = null;
      else if (/^\[[^\]]*\]$/.test(parts[i])) rank += '2';
      else rank = parts[i] === want[i] ? rank + '3' : null;
    }
    if (rank !== null && i >= want.length && rank > bestRank) [best, bestRank] = [key, rank];
  }
  return best;
}

/**
 * Puts each Vercel function's endpoints on the map.
 * @param files scan files ({ path, tooLarge })
 * @param routes the scan's routes ({ file, method, path, line }), added to
 * @param read (path) => file text, '' when it can't be read
 * @returns { functions: [{ file, path, routes }] }
 */
export function vercelRoutes(files, routes, read) {
  const functions = [];
  const paths = new Set(files.map((f) => f.path));
  const inDir = (dir, name) => (dir === '.' ? name : `${dir}/${name}`);
  const projects = new Map(); // folder -> its vercel.json
  for (const f of files) {
    const base = P.basename(f.path), dir = P.dirname(f.path);
    if (f.tooLarge || (base !== 'vercel.json' && base !== 'package.json') || TEST_DIR.test(f.path) || projects.has(dir)) continue;
    const pkgFile = inDir(dir, 'package.json');
    const pkg = paths.has(pkgFile) ? json(read(pkgFile)) : {};
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (deps.next || ['js', 'mjs', 'cjs', 'ts', 'mts'].some((x) => paths.has(inDir(dir, `next.config.${x}`)))) continue;
    const config = inDir(dir, 'vercel.json');
    if (!paths.has(config) && !deps.vercel && !deps['@vercel/node']) continue;
    projects.set(dir, paths.has(config) ? json(read(config)) : {});
  }
  if (!projects.size) return { functions };

  const routed = new Set(routes.map((r) => r.file));
  for (const [dir, config] of projects) {
    const own = new Map(); // address with its parameters' names left out -> [route]
    const api = inDir(dir, 'api/');
    for (const f of files) {
      if (!f.path.startsWith(api) || f.tooLarge || !FUNCTION_FILE.test(f.path) || NOT_A_FUNCTION.test(f.path) || routed.has(f.path)) continue;
      const rel = f.path.slice(api.length);
      if (TEST_DIR.test('/' + rel) || rel.split('/').some((s) => /^[_.]/.test(s))) continue;
      const has = (p) => paths.has(p), code = functionCode(f.path, has, read), ownCode = stripCStyle(read(f.path));
      const address = `/api/${rel.replace(FUNCTION_FILE, '')}`.replace(/\/index$/, '');
      const lineOf = (i) => code.slice(0, i).split('\n').length;
      const add = (method, index) => {
        const r = { file: f.path, method, path: address, line: lineOf(index), handler: null, framework: 'vercel' };
        routes.push(r);
        if (!own.has(shape(address))) own.set(shape(address), []);
        own.get(shape(address)).push(r);
      };
      const before = routes.length;
      const named = exportedMethods(f.path, has, read);
      if (named.size) for (const [method, index] of named) add(method, index);
      else {
        const m = DEFAULT_EXPORT.exec(ownCode);
        if (!m || exportsRouter(f.path, has, read, routed)) continue; // exports no handler: code the functions share; or an app whose routes are the endpoints
        const index = m.index + m[0].search(/\S/);
        const methods = branchMethods(code);
        for (const method of methods.length ? methods : ['ANY']) add(method, index);
      }
      functions.push({ file: f.path, path: address, routes: routes.length - before });
    }
    // rewrites: the same function at another address
    for (const w of (Array.isArray(config.rewrites) ? config.rewrites : []).slice(0, MAX_REWRITES)) {
      const source = rewritePath(w?.source);
      const destination = typeof w?.destination === 'string' ? rewritePath(w.destination.split(/[?#]/)[0]) : null;
      // (an address that is all wildcard would claim every request the app makes)
      if (!source || !destination || (source !== '/' && !/[^/]/.test(source.replace(/\[[^\]]*\]/g, '')))) continue;
      for (const r of own.get(functionAt(destination, own)) || []) {
        if (!routes.some((x) => x.path === source && x.method === r.method && x.file === r.file)) routes.push({ ...r, path: source });
      }
    }
  }
  return { functions };
}
