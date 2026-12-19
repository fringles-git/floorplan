// A small fingerprint of a file's code that shows how much of it changed, not only that it changed. A content hash
// says "edited" for a typo, and a file's exports stay the same when the code behind them is rewritten; comparing two
// sketches tells those apart without keeping the old source. It's made of short runs of words and operators, so
// wrapping lines, changing quotes or dropping semicolons changes nothing, and holds their hashes only, never any text.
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
const JS_IMPORT = /^[ \t]*import[ \t]*(?:['"]|(?:[\w$*{]|type\b)[^;'"()=]{0,2000}?\bfrom[ \t]*['"])[^'"\n]{0,500}['"]/gm;
const IMPORT_LINE = /^[ \t]*(?:import|from|using|use|package|namespace|#include|require)\b[^=(\n]{0,200}$/gm;

/** The file's distinct runs of words, hashed, the SIZE smallest hashes of them: the same runs always keep the same ones. */
export function sketch(src) {
  const words = src.replace(JS_IMPORT, '').replace(IMPORT_LINE, '').match(/[\p{L}\p{N}_$]+|[+\-*/%=<>!&|^~?:.@#]+/gu) || [];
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
