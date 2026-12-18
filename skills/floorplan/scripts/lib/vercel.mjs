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
const DEFAULT_EXPORT = /^[ \t]*export\s+default\b|^[ \t]*export\s*\{[^}]{0,500}\bas\s+default\b|\bmodule\.exports\s*=|^[ \t]*exports\.default\s*=/m;
const NAMED_EXPORT = new RegExp(`^[ \\t]*export\\s+(?:(?:async\\s+)?function|const|let)\\s+(${METHODS})\\b`, 'gm');
const MAX_REWRITES = 500;

const json = (text) => { try { const v = JSON.parse(stripJsonComments(text)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

/**
 * The methods a handler answers, read from how it looks at req.method: the ones it names when it turns the others
 * away (`if (req.method !== 'POST') return res.status(405)…`), or when it tells several apart. One that's only
 * singled out (`if (req.method === 'OPTIONS')`) says nothing about the rest, so that's any method.
 */
function branchMethods(code) {
  const found = new Set();
  let refused = /\b405\b/.test(code);
  const one = `(['"\`])(${METHODS})`;
  for (const m of code.matchAll(new RegExp(`\\bmethod\\s*([!=]==?)\\s*${one}\\2`, 'g'))) { found.add(m[3]); if (m[1][0] === '!') refused = true; }
  if (/\bswitch\s*\(\s*(?:\w{1,40}\.)?method\s*\)/.test(code)) for (const m of code.matchAll(new RegExp(`\\bcase\\s+${one}\\1`, 'g'))) found.add(m[2]);
  for (const m of code.matchAll(/\[([^\][]{1,200})\]\s*\.includes\(\s*(?:\w{1,40}\.)?method\b/g)) for (const x of m[1].matchAll(new RegExp(one + '\\1', 'g'))) { found.add(x[2]); refused = true; }
  found.delete('OPTIONS'); // (a CORS preflight)
  found.delete('HEAD');
  return found.size && (refused || found.size > 1) ? [...found] : [];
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
      const code = stripCStyle(read(f.path));
      const address = `/api/${rel.replace(FUNCTION_FILE, '')}`.replace(/\/index$/, '');
      const lineOf = (i) => code.slice(0, i).split('\n').length;
      const add = (method, index) => {
        const r = { file: f.path, method, path: address, line: lineOf(index), handler: null, framework: 'vercel' };
        routes.push(r);
        if (!own.has(shape(address))) own.set(shape(address), []);
        own.get(shape(address)).push(r);
      };
      const before = routes.length;
      const named = new Map([...code.matchAll(NAMED_EXPORT)].map((m) => [m[1], m.index + m[0].search(/\S/)]));
      if (named.size) for (const [method, index] of named) add(method, index);
      else {
        const m = DEFAULT_EXPORT.exec(code);
        if (!m) continue; // exports no handler: code the functions share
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
      if (!source || !destination || !/[^/]/.test(source.replace(/\[[^\]]*\]/g, ''))) continue;
      for (const r of own.get(shape(destination)) || []) {
        if (!routes.some((x) => x.path === source && x.method === r.method && x.file === r.file)) routes.push({ ...r, path: source });
      }
    }
  }
  return { functions };
}
