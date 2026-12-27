// Sign-in checks written out in JavaScript or TypeScript rather than named: an inline middleware, a helper a handler
// awaits, a function that wraps handlers. Each is judged by its own code: it must read something that says who is
// calling, and turn callers without it away. A check that lets people without a sign-in through (an optional one), or
// that only covers some addresses, is not one: a false "protected" would hide an open endpoint.
import { callArgs } from './common.mjs';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// what a caller proves who they are with; a CSRF token or a captcha says nothing about that
const CREDENTIAL = /authorization|cookie|session|\buser\b|bearer|token|jwt|api[-_]?key|secret|signature/i;
const NOT_CREDENTIAL = /(?:csrf|xsrf|captcha|turnstile)[\w-]{0,30}/gi;
const REFUSES_BY_ANSWER = /\.\s*(?:status|sendStatus|code|writeHead)\s*\(\s*40[13]\b|\bstatusCode\s*=\s*40[13]\b/g;
const REFUSAL_WORDS = /unauthori[sz]ed|unauthenticated|forbidden|\b40[13]\b|not_?signed_?in|sign[ _-]?in|log[ _-]?in/i;
const REFUSES_BY_ERROR = /\bthrow\s+[^;\n]{1,300}|(?<![\w$.])next\s*\(\s*[^)\s][^;\n]{0,300}/g;
const NEXT = /(?<![\w$.])next\s*\(\s*\)/g;
// looking at which address or method was asked for: some may get through unchecked
const PICKS = /\.\s*(?:url|originalUrl|path|baseUrl|method|route)\b|\{[^{}]{0,200}\b(?:url|originalUrl|path|method)\b[^{}]{0,200}\}\s*=\s*req\b/;
// a condition that holds when something is missing or wrong
const MISSING = /!|\berr(?:or)?\b|={2,3}\s*(?:null|undefined|false)\b|\bexpired\b/i;
/** if (!token || token !== KEY) is one; if (token && !valid(token)) isn't: it lets through a caller with no token at all. */
const negative = (cond) => cond.replace(/!!|!={1,2}\s*(?:null\b|undefined\b|-1\b)/g, ' ').split('||').some((part) => part.split('&&').every((p) => MISSING.test(p)));

/** The same text with every string's contents blanked, same length, so brackets and words in them don't count. */
const blank = (code) => code.replace(/(['"`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/g, (m, q, s) => q + s.replace(/[^\n]/g, ' ') + q);

/** What encloses each position of a function's body: the text before each { still open there, and its start. */
function enclosing(bare, index) {
  const open = [];
  let from = 0;
  for (let i = 0; i < index; i++) {
    const c = bare[i];
    if (c === '{') { open.push({ head: bare.slice(from, i).trim(), at: i }); from = i + 1; }
    else if (c === '}') { open.pop(); from = i + 1; }
    else if (c === ';') from = i + 1;
  }
  return { open, own: bare.slice(from, index).split('\n').slice(-3).join('\n') };
}
/** The condition of the if that what follows `text` hangs on, or null: a finished if on an earlier line doesn't count. */
function condition(text) {
  const m = [...text.matchAll(/(?<![\w$.])if\s*\(/g)].pop();
  const inside = m && callArgs(text, m.index + m[0].length);
  if (!inside) return null;
  return text.slice(inside.end + 1).trimStart().includes('\n') ? null : text.slice(m.index + m[0].length, inside.end);
}

/** Whether this refusal is reached by callers who prove nothing: no condition on the way needs a credential to be there. */
function reachedWithout(bare, index) {
  const { open, own } = enclosing(bare, index);
  return [...open.map((o) => o.head), own].every((head) => {
    if (/\b(?:for|while|switch|case)\b/.test(head)) return false;
    const cond = condition(head);
    return cond === null || negative(cond);
  });
}

const says = (code) => CREDENTIAL.test(code.replace(NOT_CREDENTIAL, ' '));

/** Whether an error thrown here lands in a catch of the same function. */
const caught = (bare, index) => enclosing(bare, index).open.some((o) => /\btry$/.test(o.head));

/** Whether a middleware's body turns away every caller it can't identify, and lets the rest through. */
function middlewareRefuses(body) {
  const bare = blank(body);
  if (!says(body) || PICKS.test(bare)) return false;
  const lets = [...bare.matchAll(NEXT)];
  if (!lets.length) return false;
  // if (!token) return next(): the check is optional
  for (const m of lets) {
    const { open, own } = enclosing(bare, m.index);
    const cond = [...open.map((o) => o.head), own].map(condition).filter((c) => c !== null);
    if (cond.some((c) => negative(c) && !/!\s*err|\berr(?:or)?\s*={2,3}\s*null/.test(c)) || open.some((o) => /\bcatch\b/.test(o.head))) return false;
  }
  if ([...bare.matchAll(REFUSES_BY_ANSWER)].some((m) => reachedWithout(bare, m.index))) return true;
  return [...body.matchAll(REFUSES_BY_ERROR)].some((m) => REFUSAL_WORDS.test(m[0]) && reachedWithout(bare, m.index) && !(m[0].startsWith('throw') && caught(bare, m.index)));
}

/** Whether a helper throws for every caller it can't identify (one that returns nothing instead leaves it to its caller). */
function helperRefuses(body) {
  const bare = blank(body);
  if (!says(body) || /\breturn\s*(?:null|undefined|false)?\s*(?:[;}]|\n)/.test(bare)) return false;
  return [...body.matchAll(/\bthrow\s+[^;\n]{1,300}/g)].some((m) => REFUSAL_WORDS.test(m[0]) && reachedWithout(bare, m.index) && !caught(bare, m.index));
}

/** The text from the bracket at `open` to the one that closes it, outside strings, or ''. */
function block(code, open) {
  const inside = code[open] === '{' ? callArgs(code, open + 1, 20000, '}') : null;
  return inside ? code.slice(open + 1, inside.end) : '';
}

/** A function written at `at` (function (a) { … }, async (a) => …, a => …): { params, body, returns }, or null. */
function functionAt(code, at) {
  const head = /^\s*(async\s+)?(?:function\b\s*[\w$]*\s*(?:<[^>(]{1,80}>)?\s*\(|(?:<[^>(]{1,80}>)?\s*\(|([A-Za-z_$][\w$]*)\s*=>)/.exec(code.slice(at, at + 300));
  if (!head) return null;
  let i = at + head[0].length, params = head[2] ? [head[2]] : null;
  const arrow = !/^\s*(?:async\s+)?function\b/.test(head[0]);
  if (!params) {
    params = callArgs(code, i);
    if (!params) return null;
    i = params.end + 1;
    const after = (arrow ? /^\s*(?::[^=;{}]{1,200})?\s*=>/ : /^\s*(?::[^;{}]{1,200})?(?=\s*\{)/).exec(code.slice(i, i + 300));
    if (!after) return null;
    i += after[0].length;
  }
  i += /^\s*/.exec(code.slice(i, i + 200))[0].length;
  const names = params.map((p) => /^\s*([A-Za-z_$][\w$]*)/.exec(p)?.[1] || '');
  if (code[i] === '{') { const body = block(code, i); return body ? { params: names, async: !!head[1], body } : null; }
  return arrow ? { params: names, async: !!head[1], body: '', returns: i } : null; // an arrow that only returns something, at `returns`
}

/** The checks one file writes out. `code` has its comments stripped. */
export function writtenChecks(code, namedGuard) {
  const known = new Map();
  let defs = null; // name -> where it's defined, or null when that's more than one place; the file is read once
  const definitions = () => {
    defs = new Map();
    for (const m of code.matchAll(/(?<![\w$.])(?:(?:async\s{1,5})?function\s{1,5}([A-Za-z_$][\w$]{0,60})(?![\w$])|(?:const|let|var)\s{1,5}([A-Za-z_$][\w$]{0,60})\s{0,5}(?::[^=\n]{1,120})?=(?![=>]))/g)) {
      const name = m[1] || m[2];
      defs.set(name, defs.has(name) ? null : m[1] ? m.index : m.index + m[0].length);
    }
    return defs;
  };
  /** The function a name stands for here, when it's defined exactly once. */
  const local = (name) => {
    if (!name) return null;
    if (!known.has(name)) { const at = (defs || definitions()).get(name); known.set(name, at == null ? null : functionAt(code, at)); }
    return known.get(name);
  };

  const middleware = (fn) => !!fn && fn.params.length >= 2 && fn.params.length <= 3 && middlewareRefuses(fn.body);

  /** Whether a handler starts by calling a helper of this file that throws for strangers: const id = await verify(req). */
  const handler = (fn) => {
    if (!fn?.body) return false;
    const bare = blank(fn.body);
    for (const m of [...bare.matchAll(/(?<![\w$.])(await\s+)?([A-Za-z_$][\w$]*)\s*\(/g)].slice(0, 200)) {
      const helper = local(m[2]);
      if (!helper?.body || (helper.async && !m[1])) continue; // not awaited: its error stops nothing
      const args = callArgs(bare, m.index + m[0].length);
      if (!args || !/(?<![\w$.])(?:req|request|c|ctx|context)\b/.test(args.join(',')) || /^\s*\.\s*catch\b/.test(bare.slice(args.end + 1, args.end + 40))) continue;
      const { open, own } = enclosing(bare, m.index);
      // only sometimes, or in a callback: not in front of what the handler does
      if (open.some((o) => !/\btry$/.test(o.head)) || condition(own) !== null) continue;
      const lines = own.split('\n'), here = lines.pop(), before = lines.pop() || '';
      if (/\belse\b|=>|\?|&&|\|\|/.test(here) || /(?:[?:(,]|&&|\|\||=>|\belse)\s*$/.test(before)) continue;
      // try { user = await verify(req) } catch {}: the handler goes on without a sign-in
      const inTry = open.find((o) => /\btry$/.test(o.head));
      if (inTry && !/\bawait\b|\bres\b|\breply\b/.test(block(bare, inTry.at).slice(args.end - inTry.at))) continue;
      // work already done before the check isn't behind it
      if (/\bawait\b/.test(bare.slice(0, m.index))) continue;
      if (helperRefuses(helper.body)) return true;
    }
    return false;
  };

  /** Whether calling this function gives back a handler that checks: (h) => async (req, res) => { await verify(req); … } */
  const wrapper = (name, depth = 0) => {
    const fn = depth < 4 && local(name);
    if (!fn) return null;
    let at = fn.returns, text = code;
    if (at == null) {
      const returned = [...blank(fn.body).matchAll(/\breturn\b(?!\s*[;}\n])/g)];
      if (returned.length !== 1 || enclosing(blank(fn.body), returned[0].index).open.length) return null;
      text = fn.body;
      at = returned[0].index + 6;
    }
    const inner = functionAt(text, at);
    if (inner) return handler(inner) || middleware(inner) ? name : null;
    const call = /^\s*([A-Za-z_$][\w$]*)\s*\(/.exec(text.slice(at, at + 200))?.[1];
    return call && call !== name && (namedGuard(call) || wrapper(call, depth + 1)) ? name : null;
  };

  /** One argument of a call: an inline function, the name of one here, or a call to one here that returns one. */
  const judge = (arg, judgeFn) => {
    const text = arg.trim();
    if (/^[A-Za-z_$][\w$]*$/.test(text)) return judgeFn(local(text)) ? text : null;
    const call = /^([A-Za-z_$][\w$]*)\s*\(/.exec(text)?.[1];
    if (call && call !== 'async' && call !== 'function') return wrapper(call);
    const fn = functionAt(text, 0);
    return fn && judgeFn(fn) ? '' : null;
  };

  return {
    /** The check handed to app.use(…): its name, '' for one written in place, or null when it isn't one. */
    use: (arg) => judge(arg, middleware),
    /** The check on a route whose method call starts on the line at `start`: { name } ('' when in place), or null. */
    route(start, method, url) {
      const line = code.slice(start, start + 400);
      const open = new RegExp(`\\.\\s*${escapeRe(method.toLowerCase())}\\s*(?:<[^>(]{1,80}>)?\\s*\\(`).exec(line);
      const args = open && callArgs(code, start + open.index + open[0].length, 20000);
      if (!args || args.length < 2 || args[0].trim().slice(1, -1) !== url) return null;
      for (const arg of args.slice(1, -1)) { const name = judge(arg, middleware); if (name !== null) return { name, via: 'middleware' }; }
      const name = judge(args[args.length - 1], handler);
      return name === null ? null : name && !local(name)?.params.includes('res') ? { name, via: 'middleware' } : { name: '', via: 'inline' };
    },
  };
}
