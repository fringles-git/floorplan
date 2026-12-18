// A small fingerprint of a file's code that shows how much of it changed, not only that it changed. A content hash
// says "edited" for a typo, and a file's exports stay the same when the code behind them is rewritten; comparing two
// sketches tells those apart without keeping the old source. It holds hashes of lines only, never any of their text.
import { createHash } from 'node:crypto';

const SIZE = 24;  // line hashes kept per file
const WIDTH = 4;  // characters per hash: base64url, 24 bits
/** Below this share of lines in common, the code was rewritten rather than touched up. */
const REWRITTEN = 0.7;
// lines that say nothing about what the file does: brackets or a bare keyword alone, and imports (listed elsewhere)
const SKIP = /^[^\p{L}\p{N}]*$|^(?:import|from|using|use|package|namespace|#include|require)\b[^=(]{0,200}$|^\W{0,5}(?:end|else|return|break|continue|pass)\s{0,5}[;:{]?$/u;

/** The file's distinct lines, hashed, the SIZE smallest hashes of them: the same lines always keep the same ones. */
export function sketch(src) {
  const lines = new Set();
  for (const l of src.split('\n')) { const t = l.trim().replace(/\s+/g, ' '); if (t && !SKIP.test(t.slice(0, 400))) lines.add(t); }
  const hashes = new Set([...lines].map((l) => createHash('sha1').update(l).digest('base64url').slice(0, WIDTH)));
  return [...hashes].sort().slice(0, SIZE).join('');
}

const parts = (s) => s.match(new RegExp(`.{${WIDTH}}`, 'gs')) || [];
/** How alike two files are by their sketches, 0 to 1: lines in both, of the lines in either. */
export function likeness(a, b) {
  const A = new Set(parts(a)), B = new Set(parts(b));
  const either = [...new Set([...A, ...B])].sort().slice(0, SIZE);
  if (!either.length) return 1;
  return either.filter((h) => A.has(h) && B.has(h)).length / either.length;
}
/**
 * Whether the code was rewritten between two sketches: much of it, and more than a line or two, so a changed constant
 * in a three-line file isn't a rewrite. False when either is missing (a map made before sketches).
 */
export function rewritten(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const A = new Set(parts(a)), B = new Set(parts(b));
  const differ = [...A].filter((h) => !B.has(h)).length + [...B].filter((h) => !A.has(h)).length;
  return differ >= 3 && likeness(a, b) < REWRITTEN;
}
