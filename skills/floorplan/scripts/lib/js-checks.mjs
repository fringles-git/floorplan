// Sign-in checks written out in JavaScript or TypeScript rather than named: an inline middleware, a helper a handler
// awaits, a function that wraps handlers. Each is judged by its own code: it must read something that says who is
// calling, and turn callers without it away. A check that lets people without a sign-in through (an optional one), or
// that only covers some addresses, is not one: a false "protected" would hide an open endpoint.
import { callArgs } from './common.mjs';
import { routeChains } from './js-chains.mjs';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// what a caller proves who they are with; a CSRF token, a captcha or a name sent in the body says nothing about that
const CREDENTIAL = /authorization|cookie|session|user|bearer|token|jwt|api[-_]?key|secret|signature/i;
const NOT_CREDENTIAL = /(?:csrf|xsrf|captcha|turnstile)[\w-]{0,30}|token_?bucket\w{0,30}|\b(?:body|query|params)\s*\??\.\s*\w{0,60}/gi;
const REFUSES_BY_ANSWER = /\.\s*(?:status|sendStatus|code|writeHead)\s*\(\s*40[13]\b|\bstatusCode\s*=\s*40[13]\b/g;
const REFUSAL_WORDS = /unauthori[sz]ed|unauthenticated|forbidden|\b40[13]\b|not_?signed_?in|sign[ _-]?in|log[ _-]?in/i;
const THROWS = /\bthrow\s+[^;\n]{1,300}/g;
const NEXT_ERROR = /(?<![\w$.])next\s*\(\s*[^)\s][^;\n]{0,300}/g;
const NEXT = /(?<![\w$.])next\s*\(\s*\)/g;
const RETURN = /\breturn\b/g;
// looking at which address or method was asked for: some may get through unchecked
const PICKS = /\.\s*(?:url|originalUrl|path|baseUrl|method|route)\b|\{[^{}]{0,200}\b(?:url|originalUrl|path|method)\b[^{}]{0,200}\}\s*=\s*req\b/;
const IS_ERROR = /^[\s(]*(!?)\s*(err|error|e)[\s)]*$/;
// says something is missing or wrong
const MISSING = /!|={2,3}\s*(?:null|undefined|false)\b|\bexpired\b/i;

/** The same text with every string's contents blanked, same length, so brackets and words in them don't count. */
const blank = (code) => code.replace(/(['"`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/g, (m, q, s) => q + s.replace(/[^\n]/g, ' ') + q);

const says = (text) => CREDENTIAL.test(text.replace(NOT_CREDENTIAL, ' '));

/**
 * One function's body, to ask who gets past a point in it. Everything is judged by the conditions themselves: a word in
 * a log line or an error message proves nothing.
 */
function reader(body) {
  const bare = blank(body);
  // variables that hold a credential or what was found with it: const token = req.get('authorization'), user = await find(token)
  const held = new Set();
  const mentions = (text) => says(text) || [...text.matchAll(/(?<![\w$.])[A-Za-z_$][\w$]*/g)].some((m) => held.has(m[0]));
  for (let pass = 0; pass < 2; pass++) for (const m of [...body.matchAll(/\b(?:const|let|var)\s+(?:\{([^{}]{1,300})\}|\[([^[\]]{1,200})\]|([A-Za-z_$][\w$]*))[^=\n]{0,100}=(?![=>])([^;\n]{1,300})/g)].slice(0, 200)) {
    if (mentions(m[4])) for (const n of (m[1] || m[2] || m[3]).split(',')) held.add(n.split(':').pop().split('=')[0].trim());
  }

  /** The if that the code after bare.slice(from, to) hangs on, as [start, end] of its condition; a finished one doesn't count. */
  const ifBefore = (from, to) => {
    const text = bare.slice(from, to), m = [...text.matchAll(/(?<![\w$.])if\s*\(/g)].pop();
    const inside = m && callArgs(text, m.index + m[0].length);
    if (!inside || text.slice(inside.end + 1).trimStart().includes('\n')) return null;
    return [from + m.index + m[0].length, from + inside.end];
  };
  /** The if an else at `at` belongs to. */
  const ifOfElse = (at) => {
    let i = at - 1;
    while (i >= 0 && /\s/.test(bare[i])) i--;
    if (bare[i] !== '}') return ifBefore(Math.max(0, bare.lastIndexOf('if', i) - 1), i);
    let depth = 0;
    for (; i >= 0; i--) { if (bare[i] === '}') depth++; else if (bare[i] === '{' && !--depth) break; }
    return i < 0 ? null : ifBefore(Math.max(0, i - 400), i);
  };

  /** What stands between the start of the body and `index`: { gates, blocks, odd }, odd when it's something not followed here. */
  const way = (index) => {
    const blocks = [], gates = [];
    let from = 0, odd = false;
    const step = (to) => {
      const text = bare.slice(from, to), other = /(?:^|[\s}])else\b(?![\s\S]*(?:^|[\s}])else\b)/.exec(text);
      if (/(?<![\w$.])(?:for|while|switch|case|default)\b/.test(text.split('\n').slice(-2).join('\n'))) odd = true;
      const own = ifBefore(from, to);
      if (own) gates.push({ cond: own });
      if (other && (!own || other.index + from > own[1]) && !text.slice(other.index + 5).trimStart().includes('\n')) { const c = ifOfElse(from + other.index + text.slice(other.index).indexOf('else')); if (c) gates.push({ cond: c, not: true }); else odd = true; }
      else if (other && own) odd = true; // else if: hangs on more than its own condition
      const line = text.slice(own ? own[1] - from + 1 : text.lastIndexOf('\n') + 1);
      if (/\?(?!\.|\?)|&&|\|\|/.test(line)) odd = true;
    };
    const stack = [];
    for (let i = 0; i < index; i++) {
      const c = bare[i];
      if (c === '{') { stack.push([from, i]); from = i + 1; }
      else if (c === '}') { stack.pop(); from = i + 1; }
      else if (c === ';') from = i + 1;
    }
    const last = from;
    for (const [a, b] of stack) { from = a; blocks.push({ head: bare.slice(a, b).trim(), at: b }); step(b); }
    from = last; step(index);
    return { gates, blocks, odd, own: bare.slice(last, index) };
  };

  const parts = (cond) => body.slice(...cond).split('||').map((p) => p.split('&&'));
  const sign = (p, callback) => {
    const err = IS_ERROR.exec(blank(p));
    if (err) return { missing: !err[1], about: callback || held.has(err[2]) };
    return { missing: MISSING.test(blank(p).replace(/!!|!={1,2}\s*(?:null\b|undefined\b|-1\b)/g, ' ')), about: mentions(p) };
  };
  // someone with no credential surely meets this condition, or surely doesn't
  const strangerMeets = (cond, cb) => parts(cond).some((p) => p.every((x) => { const s = sign(x, cb); return s.missing && s.about; }));
  const strangerFails = (cond, cb) => parts(cond).every((p) => p.some((x) => { const s = sign(x, cb); return !s.missing && s.about; }));
  // jwt.verify(token, key, (err, user) => { … }): err is about the token
  const callback = (w) => w.blocks.some((b) => /=>$|\bfunction\b[^{]*$/.test(b.head) && mentions(body.slice(Math.max(0, b.at - b.head.length), b.at)));
  const reaches = (w) => !w.odd && w.gates.every((g) => (g.not ? strangerFails : strangerMeets)(g.cond, callback(w)));
  const stopped = (w) => w.gates.some((g) => (g.not ? strangerMeets : strangerFails)(g.cond, callback(w)));
  const inside = (w, word) => w.blocks.filter((b) => new RegExp(`\\b${word}\\b(?:\\s*\\([^)]*\\))?$`).test(b.head)).pop();

  /** The try whose catch starts at `at`: whether a credential is always looked at in it, not only when there is one. */
  const triedAlways = (at) => {
    let i = bare.lastIndexOf('}', bare.lastIndexOf('catch', at)), depth = 0;
    const end = i;
    for (; i >= 0; i--) { if (bare[i] === '}') depth++; else if (bare[i] === '{' && !--depth) break; }
    if (i < 0) return false;
    return [...bare.slice(i, end).matchAll(/[\w$]\s*\(/g)].some((m) => {
      const open = i + m.index + m[0].length, args = callArgs(bare, open), w = way(i + m.index);
      return args && mentions(body.slice(open, args.end)) && !w.odd && !/\b(?:if|catch|log|error|warn|info|debug)\s*$/.test(bare.slice(0, i + m.index + 1)) && w.blocks[w.blocks.length - 1]?.at === i && !w.gates.length;
    });
  };

  /** Whether everyone without a credential is refused at one of `refusals` before reaching any of `exits`. */
  const refuses = (refusals, exits) => {
    const outs = exits.map((m) => ({ index: m.index, w: way(m.index) }));
    if (outs.some(({ w }) => inside(w, 'catch') || w.odd || (w.gates.length && !stopped(w)))) return false;
    const free = outs.filter(({ w }) => !w.gates.length);
    return refusals.some((m) => {
      const w = way(m.index), caught = inside(w, 'catch'), thrown = m[0].startsWith('throw');
      if ((thrown && inside(w, 'try')) || !reaches(w)) return false;
      if (caught) return triedAlways(caught.at) && free.every((f) => f.index < caught.at);
      if (!w.gates.length) return !free.length && outs.length > 0; // if (key === KEY) return next(); res.status(401)
      // it has to end there: without a return, the rest still runs
      const block = w.blocks[w.blocks.length - 1], rest = bare.slice(m.index).split(/[}]/)[0];
      const ends = thrown || /\breturn\b/.test(w.own) || (block && ifBefore(Math.max(0, block.at - 400), block.at) && /\breturn\b/.test(rest));
      return (ends || !free.length) && free.every((f) => f.index > m.index);
    });
  };
  return { bare, way, inside, ifBefore, refuses };
}

const worded = (body, re) => [...body.matchAll(re)].filter((m) => REFUSAL_WORDS.test(m[0]));

/** Whether a middleware's body turns away every caller it can't identify, and lets the rest through. */
function middlewareRefuses(body) {
  const r = reader(body), lets = [...r.bare.matchAll(NEXT)];
  if (!lets.length || lets.length > 20 || PICKS.test(r.bare)) return false;
  return r.refuses([...r.bare.matchAll(REFUSES_BY_ANSWER), ...worded(body, THROWS), ...worded(body, NEXT_ERROR)].slice(0, 20), lets);
}

/** Whether a helper throws for every caller it can't identify (one that returns nothing instead leaves it to its caller). */
function helperRefuses(body) {
  const r = reader(body), returns = [...r.bare.matchAll(RETURN)];
  if (returns.length > 20 || PICKS.test(r.bare) || /\breturn\s*(?:null|undefined|false)?\s*(?:[;}]|\n)/.test(r.bare)) return false;
  return r.refuses(worded(body, THROWS).slice(0, 20), returns);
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
export function writtenChecks(code) {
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
    const r = reader(fn.body), { bare } = r;
    for (const m of [...bare.matchAll(/(?<![\w$.])(await\s+)?([A-Za-z_$][\w$]*)\s*\(/g)].slice(0, 200)) {
      const helper = local(m[2]);
      if (!helper?.body || (helper.async && !m[1])) continue; // not awaited: its error stops nothing
      const args = callArgs(bare, m.index + m[0].length);
      if (!args || !/(?<![\w$.])(?:req|request|c|ctx|context)\b/.test(args.join(',')) || /^\s*\.\s*catch\b/.test(bare.slice(args.end + 1, args.end + 40))) continue;
      // only sometimes, or in a callback: not in front of what the handler does
      const w = r.way(m.index), tried = w.blocks[0];
      if (w.odd || w.gates.length || w.blocks.length > 1 || (tried && !/\btry$/.test(tried.head)) || /=>|\belse\b/.test(w.own.split('\n').pop())) continue;
      if (/(?:[?:(,]|&&|\|\||=>)\s*$/.test(w.own.replace(/(?:[\w$]+\s*[:=]\s*)?$/, ''))) continue;
      // try { user = await verify(req) } catch {}: the handler goes on without a sign-in
      if (tried) {
        const end = tried.at + block(bare, tried.at).length + 2;
        const c = /^\s*catch\b\s*(?:\([^)]*\))?\s*\{/.exec(bare.slice(end, end + 200));
        if (!c) continue;
        const caught = block(bare, end + c[0].length - 1), after = bare.slice(end + c[0].length + caught.length + 1);
        if (after.replace(/^\s*finally\s*\{[^{}]*\}/, '').trim() && (!/\b(?:return|throw)\b/.test(caught) || /\bif\b/.test(caught))) continue;
      }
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
      if (returned.length !== 1 || reader(fn.body).way(returned[0].index).blocks.length) return null;
      text = fn.body;
      at = returned[0].index + 6;
    }
    const inner = functionAt(text, at);
    if (inner) return handler(inner) || middleware(inner) ? name : null;
    const call = /^\s*([A-Za-z_$][\w$]*)\s*\(/.exec(text.slice(at, at + 200))?.[1];
    return call && call !== name && wrapper(call, depth + 1) ? name : null;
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

  /** The arguments of the route call on the line at `start`, or null when it's written some other way. */
  const routeArgs = (start, method, url) => {
    const open = new RegExp(`\\.\\s*${escapeRe(method.toLowerCase())}\\s*(?:<[^>(]{1,80}>)?\\s*\\(`).exec(code.slice(start, start + 400));
    const args = open && callArgs(code, start + open.index + open[0].length, 20000);
    if (args && args.length > 1 && args[0].trim().slice(1, -1) === url) return args;
    const link = chain(start, method, url);
    return link ? [url, ...link.before, ...link.args] : null;
  };
  let chains = null; // `${offset of its line}|${method}|${url}` -> a link of router.route('/orders').get(…).post(…)
  const chain = (start, method, url) => {
    if (!chains) {
      chains = new Map();
      let line = 0;
      for (const link of routeChains(code)) {
        for (let nl; (nl = code.indexOf('\n', line)) >= 0 && nl < link.start;) line = nl + 1;
        const key = `${line}|${link.method}|${link.path}`;
        if (!chains.has(key)) chains.set(key, link);
      }
    }
    return chains.get(`${start}|${method}|${url}`) || null;
  };

  return {
    /** What a chained route runs before its handler: router.route('/orders').all(auth).post(validate, create). Null for any other. */
    chained(start, method, url) {
      const link = chain(start, method, url);
      return link && [...link.before, ...link.args.slice(0, -1)];
    },
    /** What runs for a route: its own arguments, and the functions of this file handed over by name. Not the code below it. */
    code(start, method, url) {
      const args = routeArgs(start, method, url)?.slice(1);
      if (!args) return null;
      const named = args.flatMap((a) => (functionAt(a, 0) ? [] : [...blank(a).matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)(?!\s*[\w$(.:])/g)].slice(0, 20).map((m) => local(m[1])?.body || '')));
      return [...args, ...named].join('\n');
    },
    /** The check handed to app.use(…): its name, '' for one written in place, or null when it isn't one. */
    use: (arg) => judge(arg, middleware),
    /** The check on a route whose method call starts on the line at `start`: { name } ('' when in place), or null. */
    route(start, method, url) {
      const args = routeArgs(start, method, url);
      if (!args) return null;
      for (const arg of args.slice(1, -1)) { const name = judge(arg, middleware); if (name !== null) return { name, via: 'middleware' }; }
      const name = judge(args[args.length - 1], handler);
      return name === null ? null : name && !local(name)?.params.includes('res') ? { name, via: 'middleware' } : { name: '', via: 'inline' };
    },
  };
}
