// A small fingerprint of a file's code that shows how much of it changed, not only that it changed. A content hash
// says "edited" for a typo, and a file's exports stay the same when the code behind them is rewritten; comparing two
// sketches tells those apart without keeping the old source. It's made of short runs of words and operators, so
// wrapping lines, changing quotes, dropping semicolons or adding comments changes nothing, and holds their hashes only, never any text.
import { createHash } from 'node:crypto';

const SIZE = 32;  // hashes kept per file
const WIDTH = 4;  // characters per hash: base64url, 24 bits
const RUN = 3;    // words per run
/** Below this share of runs in common, the code was rewritten rather than touched up. */
const REWRITTEN = 0.6;
/** …and at least this many differ, so a changed constant in a three-line file isn't a rewrite. */
const ENOUGH = 8;
// imports say nothing about what the file does, and are listed elsewhere
// (a JavaScript one can span lines; it ends in a quoted path, and has no bracket or = before it as code would)
const JS_IMPORT = /^[ \t]*import[ \t]*(?:['"]|(?:[\w$*{]|type\b)(?:[^;'"()=\n]|\n(?![ \t]*import\b)){0,2000}?\bfrom[ \t]*['"])[^'"\n]{0,500}['"]/gm;
// (not in SQL, where `from customers` is the query itself)
const IMPORT_LINE = /^[ \t]*(?:import|from|using|use|package|namespace|#include|require)\b[^=(\n]{0,200}$/gm;

const HASH = new Set(['python', 'ruby', 'shell', 'powershell', 'r', 'elixir', 'perl', 'yaml', 'toml', 'terraform', 'dockerfile', 'make', 'graphql', 'nim', 'julia', 'gdscript', 'php']);
const DASHES = new Set(['sql', 'lua', 'haskell', 'elm', 'ada']);
const NO_SLASHES = new Set(['css', 'python', 'ruby', 'shell', 'powershell', 'r', 'elixir', 'perl', 'yaml', 'sql', 'lua', 'haskell']); // (// is an operator, or part of an address)
const TRIPLE = new Set(['python', 'elixir', 'gdscript']);

/** The code without its comments (and Python's docstrings): explaining it isn't rewriting it. Text in strings stays. One pass. */
function uncommented(src, lang) {
  const hash = HASH.has(lang), dashes = DASHES.has(lang), slashes = !NO_SLASHES.has(lang), blocks = lang === 'css' || lang === 'sql' || slashes;
  let out = '', kept = 0, i = 0;
  const skipTo = (end, from = i) => { out += src.slice(kept, from) + ' '; kept = i = end < 0 ? src.length : end; };
  const past = (text, from) => { const at = src.indexOf(text, from); return at < 0 ? -1 : at + text.length; };
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (TRIPLE.has(lang) && (c === '"' || c === "'") && d === c && src[i + 2] === c) {
      const end = past(c.repeat(3), i + 3), before = src.slice(Math.max(0, i - 200), i);
      if (/(?:^|\n)[ \t]*(?:@\w+[ \t]+)?$/.test(before)) skipTo(end); else i = end < 0 ? src.length : end;
    } else if (c === '\\') i += 2; // (an escaped slash in a pattern, /\//, starts no comment)
    else if (lang === 'rust' && c === "'" && /^'[A-Za-z_]\w*(?!')\b/.test(src.slice(i, i + 60)) && src[i + 2] !== "'") i += 2; // a lifetime: &'a str
    else if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length && src[i] !== c && (src[i] !== '\n' || c === '`'); i++) if (src[i] === '\\') i++;
      i++;
    } else if (blocks && c === '/' && d === '*') skipTo(past('*/', i + 2));
    else if (c === '<' && d === '!' && src.startsWith('<!--', i)) skipTo(past('-->', i + 4));
    else if (lang === 'powershell' && c === '<' && d === '#') skipTo(past('#>', i + 2));
    else if ((slashes && c === '/' && d === '/' && src[i - 1] !== ':') || (dashes && c === '-' && d === '-') || (hash && c === '#' && d !== '[' && (!i || /\s/.test(src[i - 1])))) skipTo(src.indexOf('\n', i));
    else i++;
  }
  return out + src.slice(kept);
}

/** The file's distinct runs of words, hashed, the SIZE smallest hashes of them: the same runs always keep the same ones. */
export function sketch(src, lang = '') {
  const code = uncommented(src, lang).replace(JS_IMPORT, '');
  const words = (lang === 'sql' ? code : code.replace(IMPORT_LINE, '')).match(/[\p{L}\p{N}_$]+|[+\-*/%=<>!&|^~?:.@#]+/gu) || [];
  const runs = new Set();
  for (let i = 0; i < Math.max(1, words.length - RUN + 1) && words.length; i++) runs.add(words.slice(i, i + RUN).join(' '));
  const hashes = new Set([...runs].map((r) => createHash('sha1').update(r).digest('base64url').slice(0, WIDTH)));
  return [...hashes].sort().slice(0, SIZE).join('');
}

const parts = (s) => s.match(new RegExp(`.{${WIDTH}}`, 'gs')) || [];
/** How alike two files are by their sketches, 0 to 1: runs in both, of the runs in either. */
export function likeness(a, b) {
  const A = new Set(parts(a)), B = new Set(parts(b));
  const either = [...new Set([...A, ...B])].sort().slice(0, SIZE);
  if (!either.length) return 1;
  return either.filter((h) => A.has(h) && B.has(h)).length / either.length;
}
/**
 * Whether the code was rewritten between two sketches: much of it, and more than a few words. False when either is missing (a map made before sketches).
 */
export function rewritten(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const A = new Set(parts(a)), B = new Set(parts(b));
  const differ = [...A].filter((h) => !B.has(h)).length + [...B].filter((h) => !A.has(h)).length;
  return differ >= ENOUGH && likeness(a, b) < REWRITTEN;
}
