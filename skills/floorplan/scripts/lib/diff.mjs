import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const posix = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '');

// --no-renames lists both sides of a rename; --relative keeps paths right when the mapped folder is inside a larger repo
const NAMES = ['diff', '--name-only', '-z', '--no-renames', '--relative'];

function gitDiffNames(cwd, args, label) {
  try {
    return execFileSync('git', ['--no-optional-locks', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      .split('\0')
      .filter(Boolean);
  } catch (e) {
    const detail = e.stderr?.toString().trim();
    throw new Error(`git diff ${label} failed${detail ? `: ${detail}` : ''}`);
  }
}

export function collectChangedFiles(root, repos, base = null) {
  if (base !== null && (typeof base !== 'string' || !base.trim() || base.startsWith('-'))) {
    throw new Error('--base needs a git ref that does not start with "-"');
  }
  if (!Array.isArray(repos) || !repos.length) throw new Error('no git repositories were found');

  const changed = new Set();
  for (const repo of repos) {
    const repoPath = posix(repo.path || '.');
    const cwd = path.resolve(root, repoPath === '.' ? '' : repoPath);
    const prefix = repoPath === '.' ? '' : `${repoPath.replace(/\/$/, '')}/`;
    const runs = base
      ? [gitDiffNames(cwd, [...NAMES, base, '--'], `against ${base} in ${repoPath}`)]
      : [
          gitDiffNames(cwd, [...NAMES, '--'], `unstaged changes in ${repoPath}`),
          gitDiffNames(cwd, [...NAMES, '--cached', '--'], `staged changes in ${repoPath}`),
        ];
    for (const names of runs) for (const name of names) changed.add(posix(prefix + name));
  }
  return [...changed].sort();
}

function addDepth(map, id, depth) {
  if (!id) return;
  const current = map.get(id);
  if (current === undefined || depth < current) map.set(id, depth);
}

export function buildDiffOverlay(graph, changedFiles, base = null) {
  const files = new Map((graph.files || []).map((f) => [f.p, f]));
  const nodes = new Map((graph.nodes || []).map((n) => [n.id, n]));
  const parents = new Map([...nodes].map(([id, n]) => [id, n.parent || null]));
  const changed = [...new Set(changedFiles.map(posix))].sort();
  const distances = new Map();
  const reverse = new Map();

  for (const link of graph.links || []) {
    if (!['import', 'http'].includes(link.k) || !link.a?.startsWith('f:') || !link.b?.startsWith('f:')) continue;
    if (!reverse.has(link.b)) reverse.set(link.b, []);
    reverse.get(link.b).push(link.a);
  }

  const queue = [];
  for (const file of changed) {
    if (!files.has(file)) continue;
    const id = `f:${file}`;
    if (!distances.has(id)) { distances.set(id, 0); queue.push(id); }
  }
  for (let i = 0; i < queue.length; i++) {
    const dependency = queue[i], nextDepth = distances.get(dependency) + 1;
    for (const caller of reverse.get(dependency) || []) {
      if (distances.has(caller)) continue;
      distances.set(caller, nextDepth);
      queue.push(caller);
    }
  }

  const changedNodes = new Map();
  const impactedNodes = new Map();
  const addFileAndAncestors = (map, file, depth) => {
    const f = files.get(file);
    if (!f) return;
    addDepth(map, `f:${file}`, depth);
    let node = f.n;
    while (node && nodes.has(node)) {
      addDepth(map, `n:${node}`, depth);
      node = parents.get(node);
    }
  };
  for (const file of changed) addFileAndAncestors(changedNodes, file, 0);
  for (const [id, depth] of distances) if (depth > 0) addFileAndAncestors(impactedNodes, id.slice(2), depth);

  const affectedEndpoints = [];
  const routeDepths = new Map();
  for (const [index, route] of (graph.routes || []).entries()) {
    const depth = distances.get(`f:${route.f}`);
    if (depth === undefined) continue;
    const id = `r:${index}`;
    routeDepths.set(id, depth);
    affectedEndpoints.push({ id, method: route.m, path: route.p, file: route.f, depth });
  }

  const affectedScreens = [];
  for (const screen of graph.screens || []) {
    const refs = [`f:${screen.file}`, ...(screen.behind || []).map((item) => item.id)];
    const behindDepth = refs.reduce((best, id) => {
      const current = distances.get(id) ?? routeDepths.get(id);
      return current === undefined ? best : Math.min(best, current);
    }, Infinity);
    const depth = distances.get(`f:${screen.file}`) ?? behindDepth;
    if (Number.isFinite(depth)) affectedScreens.push({ id: screen.id, name: screen.name, url: screen.url, file: screen.file, depth });
  }

  const entrypointRanks = (graph.project?.entrypoints || []).flatMap((file) => {
    const depth = distances.get(`f:${file}`);
    if (depth === undefined) return [];
    const screenCount = affectedScreens.filter((screen) =>
      screen.file === file || (graph.screens || []).find((s) => s.id === screen.id)?.behind?.some((item) => item.id === `f:${file}`),
    ).length;
    const endpointCount = affectedEndpoints.filter((route) => route.file === file).length;
    return [{ file, depth, screens: screenCount, endpoints: endpointCount, risk: screenCount * 3 + endpointCount * 2 + 1 }];
  }).sort((a, b) => b.risk - a.risk || a.depth - b.depth || a.file.localeCompare(b.file)).slice(0, 5);

  return {
    schema: 'floorplan/diff-overlay@1',
    generatedAt: new Date().toISOString(),
    base,
    changedFiles: changed,
    unmappedFiles: changed.filter((file) => !files.has(file)),
    changedNodes: [...changedNodes].map(([id, depth]) => ({ id, depth })),
    impactedNodes: [...impactedNodes].map(([id, depth]) => ({ id, depth })),
    affectedScreens: affectedScreens.sort((a, b) => a.depth - b.depth || a.url.localeCompare(b.url)),
    affectedEndpoints: affectedEndpoints.sort((a, b) => a.depth - b.depth || a.method.localeCompare(b.method) || a.path.localeCompare(b.path)),
    topRiskEntrypoints: entrypointRanks,
  };
}

export function summarizeDiffOverlay(overlay) {
  const impacted = overlay.impactedNodes.filter((item) => item.id.startsWith('f:')).length;
  const lines = [
    `DIFF IMPACT  ${overlay.changedFiles.length} changed file(s) · ${impacted} impacted file(s) · ${overlay.affectedScreens.length} screen(s) · ${overlay.affectedEndpoints.length} endpoint(s)`,
  ];
  const unmapped = overlay.unmappedFiles || [];
  if (unmapped.length) lines.push(`  not on the map (deleted, renamed away or not scanned; their importers are not traced): ${unmapped.slice(0, 5).join(', ')}${unmapped.length > 5 ? ` and ${unmapped.length - 5} more` : ''}`);
  for (const entry of overlay.topRiskEntrypoints) {
    lines.push(`  entrypoint ${entry.file} · depth ${entry.depth} · risk ${entry.risk} (${entry.screens} screen(s), ${entry.endpoints} endpoint(s))`);
  }
  for (const screen of overlay.affectedScreens.slice(0, 5)) {
    lines.push(`  screen ${screen.url} · depth ${screen.depth}`);
  }
  return lines;
}

// ---------- committed trees (pr-walkthrough, explainer) ----------
function gitBytes(cwd, args, input) {
  try {
    return execFileSync('git', ['--no-optional-locks', ...args], { cwd, input, maxBuffer: 512 * 1024 * 1024, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('git is not installed, or not on PATH');
    const said = String(e.stderr || '').split('\n').map((l) => l.trim()).filter(Boolean);
    throw new Error(said.find((l) => /^(fatal|error):/.test(l)) || said[0] || `git ${args[0]} failed`);
  }
}
const gitText = (cwd, args) => gitBytes(cwd, args).toString('utf8').trim();
const tryText = (cwd, args) => { try { return gitText(cwd, args); } catch { return null; } };

/** The commit a pull request from HEAD would be compared with: where HEAD left `base`, or the default branch. */
export function resolveRange(cwd, base = null) {
  if (base !== null && (typeof base !== 'string' || !base.trim() || base.startsWith('-'))) throw new Error('--base needs a git ref that does not start with "-"');
  const head = tryText(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  if (!head) throw new Error('this folder is not a git repository with at least one commit');
  const candidates = base ? [base] : ['origin/HEAD', 'main', 'origin/main', 'master', 'origin/master'];
  for (const ref of candidates) {
    if (!tryText(cwd, ['rev-parse', '--verify', '--quiet', ref + '^{commit}'])) continue;
    const from = tryText(cwd, ['merge-base', ref, 'HEAD']);
    if (!from) throw new Error(`${ref} and HEAD have no commit in common (a shallow clone needs more history)`);
    return { base: from, head, ref };
  }
  throw new Error(base ? `--base "${base}" is not a commit git knows here` : 'no main or master branch to compare with; pass --base <ref>');
}

/** [{ status: 'A'|'M'|'D', path }] between two commits, paths relative to cwd. A rename is a delete and an add. */
export function changedBetween(cwd, base, head) {
  const parts = gitBytes(cwd, ['diff', '--name-status', '-z', '--no-renames', '--relative', base, head, '--']).toString('utf8').split('\0');
  const out = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const s = parts[i][0];
    out.push({ status: s === 'A' || s === 'D' ? s : 'M', path: posix(parts[i + 1]) });
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

const MAX_BLOB = 4 * 1024 * 1024;
/**
 * Writes the files of one commit (the part under cwd) into dest. Blobs are read with cat-file, so no checkout
 * filters or hooks run; links and submodules are left out, as is anything too large for the scan to read.
 */
export function writeTree(cwd, sha, dest, mapFolder = 'floorplan') {
  const skip = mapFolder.toLowerCase() + '/';
  const entries = gitBytes(cwd, ['ls-tree', '-r', '-l', '-z', sha]).toString('utf8').split('\0').filter(Boolean).flatMap((row) => {
    const tab = row.indexOf('\t');
    const [mode, type, id, size] = row.slice(0, tab).split(/ +/);
    const p = row.slice(tab + 1);
    if (type !== 'blob' || mode === '120000' || Number(size) > MAX_BLOB) return [];
    const to = path.resolve(dest, p);
    const segments = p.split(/[\\/]/).map((s) => s.toLowerCase());
    if (!to.startsWith(path.resolve(dest) + path.sep) || segments.includes('.git') || (segments.join('/') + '/').startsWith(skip)) return [];
    return [{ id, to }];
  });
  fs.mkdirSync(dest, { recursive: true });
  if (!entries.length) return 0;
  const out = gitBytes(cwd, ['cat-file', '--batch'], entries.map((e) => e.id).join('\n') + '\n');
  let at = 0;
  for (const e of entries) {
    const nl = out.indexOf(10, at);
    const size = Number(out.toString('utf8', at, nl).split(' ')[2]);
    fs.mkdirSync(path.dirname(e.to), { recursive: true });
    fs.writeFileSync(e.to, out.subarray(nl + 1, nl + 1 + size));
    at = nl + 1 + size + 1;
  }
  return entries.length;
}

/**
 * Makes dest answer `git ls-files` with the files of the commit, so the scan sees what it sees in the project
 * (tracked bin/, vendor/ and deep folders included) and not what a walk of a loose folder finds. Objects are
 * borrowed from the project's repository and nothing is checked out.
 */
export function indexTree(cwd, sha, dest) {
  const objects = path.resolve(cwd, gitText(cwd, ['rev-parse', '--git-path', 'objects']));
  const prefix = gitText(cwd, ['rev-parse', '--show-prefix']);
  const format = tryText(cwd, ['rev-parse', '--show-object-format']);
  gitBytes(dest, ['init', '-q', '--template=', ...(format === 'sha256' ? ['--object-format=sha256'] : [])]);
  fs.mkdirSync(path.join(dest, '.git', 'objects', 'info'), { recursive: true });
  fs.writeFileSync(path.join(dest, '.git', 'objects', 'info', 'alternates'), objects.replace(/\\/g, '/') + '\n');
  const tree = prefix ? `${sha}:${prefix.replace(/\/$/, '')}` : sha;
  // a mapped folder that this branch introduces does not exist in the base commit
  const object = tryText(cwd, ['rev-parse', '--verify', '--quiet', tree]);
  const present = object && ['tree', 'commit'].includes(tryText(cwd, ['cat-file', '-t', object]));
  gitBytes(dest, ['read-tree', present ? tree : '--empty']);
}

/** The map of a written-out tree, made with the same scan and build as any other. */
export function graphOfTree(dir, arch, scriptsDir) {
  // inside .git, so it can't collide with a floorplan/ folder of the project's own code
  const out = path.join(dir, '.git', 'floorplan-map');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'architecture.json'), JSON.stringify(arch));
  // the folder sits inside the project, where git would answer for the outer repository (which ignores it)
  const env = { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(dir) };
  const run = (script, ...args) => {
    try { execFileSync(process.execPath, [path.join(scriptsDir, script), dir, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }); }
    catch (e) { throw new Error(`${script} could not read the committed files: ${String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 6).join('\n')}`); }
  };
  run('scan.mjs', '--out', path.join(out, '.cache', 'scan.json'));
  run('build.mjs', '--no-claude-md', '--out', out);
  return JSON.parse(fs.readFileSync(path.join(out, 'graph.json'), 'utf8'));
}

/** A file's text as it is in a commit, or null. */
export function fileAt(cwd, sha, file) {
  try { return gitBytes(cwd, ['cat-file', 'blob', `${sha}:./${file}`]).toString('utf8'); } catch { return null; }
}
export function headOf(cwd) { return tryText(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']); }
