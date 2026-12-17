import { execFileSync } from 'node:child_process';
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