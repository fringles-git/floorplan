// File fingerprints for refresh. A file's fingerprint is the SHA-256 of its bytes plus its size. The scan stores, for each
// mapped file, its fingerprint and the analysis it got from its own content alone (extract, issues, screens, concepts,
// hashes), before the cross-file passes (imports resolved against every file, calls through wrappers, Inertia screens).
// The next scan re-uses that analysis for a file whose fingerprint still matches, and runs the cross-file passes again
// over everything, so a file that now imports a new file is still resolved against it.
// Stored analysis is only trusted when the code that produced it is the same: `analyserDigest` hashes the analysis code.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeFilesAtomic } from './atomic-write.mjs';

export const FINGERPRINTS_SCHEMA = 'floorplan/fingerprints@1';
// what a file's entry keeps about the file itself; everything else in an entry is analysis
const FILE_FIELDS = ['path', 'repo', 'category', 'lang', 'bytes', 'loc', 'tooLarge'];

/** SHA-256 of the bytes, and their count. */
export function fingerprintOf(buf) {
  return { sha: createHash('sha256').update(buf).digest('hex'), size: buf.length };
}

/** A digest of the scanner's own code (scan.mjs and lib/*.mjs): a change to any extractor makes stored analysis stale. */
export function analyserDigest(scriptsDir) {
  const h = createHash('sha256');
  const files = [path.join(scriptsDir, 'scan.mjs'), ...fs.readdirSync(path.join(scriptsDir, 'lib')).filter((n) => n.endsWith('.mjs')).sort().map((n) => path.join(scriptsDir, 'lib', n))];
  for (const f of files) h.update(path.basename(f)).update('\0').update(fs.readFileSync(f)).update('\0');
  return h.digest('hex');
}

/** The analysis a file keeps: its entry without the file's own fields and without the cross-file results. */
export function analysisOf(entry) {
  return JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(entry).filter(([k]) => !FILE_FIELDS.includes(k)))));
}

/**
 * The stored fingerprints from the last scan, as Map(path -> { sha, size, category, lang, analysis }), or null when
 * there is nothing usable (no file, another schema, or analysis made by different code): then every file is analysed.
 */
export function loadPrevious(file, analyser) {
  let j;
  try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  if (j?.schema !== FINGERPRINTS_SCHEMA || j.analyser !== analyser || !j.files || typeof j.files !== 'object') return null;
  return new Map(Object.entries(j.files));
}

/** Writes the scan and its fingerprints together: a failure in either keeps the last good pair. */
export function saveScanState({ scanFile, scanJson, fpFile, fpJson }, io) {
  return writeFilesAtomic(new Map([[scanFile, scanJson], [fpFile, fpJson]]), io);
}

/** The graph's copy: each fingerprint with the file's owning node, for files that are on the map. */
export function fingerprintEntries(fp, files, owner) {
  return {
    analyser: fp.analyser,
    files: files.filter((f) => fp.files[f.path]).map((f) => ({ file: f.path, node: owner.get(f.path), ...fp.files[f.path] })),
  };
}
