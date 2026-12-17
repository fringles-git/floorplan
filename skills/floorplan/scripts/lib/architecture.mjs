import { compileGlob } from './common.mjs';

const DEFAULT_HOTSPOT_THRESHOLDS = Object.freeze({ fanIn: 5, fanOut: 5 });

export function stronglyConnectedComponents(vertices, edges) {
  const adjacency = new Map(vertices.map((id) => [id, new Set()]));
  for (const edge of edges) if (adjacency.has(edge.from) && adjacency.has(edge.to)) adjacency.get(edge.from).add(edge.to);
  for (const [id, next] of adjacency) adjacency.set(id, [...next].sort());

  let index = 0;
  const indexes = new Map(), low = new Map(), componentStack = [], onStack = new Set(), components = [];
  const enter = (id, parent) => {
    indexes.set(id, index);
    low.set(id, index++);
    componentStack.push(id);
    onStack.add(id);
    return { id, parent, next: 0 };
  };
  for (const root of [...vertices].sort()) {
    if (indexes.has(root)) continue;
    const frames = [enter(root, null)];
    while (frames.length) {
      const frame = frames[frames.length - 1], next = adjacency.get(frame.id);
      if (frame.next < next.length) {
        const child = next[frame.next++];
        if (!indexes.has(child)) frames.push(enter(child, frame.id));
        else if (onStack.has(child)) low.set(frame.id, Math.min(low.get(frame.id), indexes.get(child)));
        continue;
      }
      frames.pop();
      if (frame.parent !== null) low.set(frame.parent, Math.min(low.get(frame.parent), low.get(frame.id)));
      if (low.get(frame.id) !== indexes.get(frame.id)) continue;
      const component = [];
      let member;
      do { member = componentStack.pop(); onStack.delete(member); component.push(member); } while (member !== frame.id);
      if (component.length > 1) components.push(component.sort());
    }
  }
  return components.sort((a, b) => a[0].localeCompare(b[0]));
}

function edgeLocations(scan, files) {
  const edges = [];
  for (const edge of scan.edges || []) {
    if (!files.has(edge.from) || !files.has(edge.to)) continue;
    const lines = [...new Set([...(edge.lines || []), edge.line].filter(Number.isInteger))].sort((a, b) => a - b);
    edges.push({ from: edge.from, to: edge.to, kind: 'import', lines });
  }
  for (const edge of scan.http || []) {
    if (!files.has(edge.from) || !files.has(edge.to)) continue;
    edges.push({ from: edge.from, to: edge.to, kind: 'http', lines: Number.isInteger(edge.line) ? [edge.line] : [] });
  }
  return edges;
}

function issueItems(paths, files) {
  const items = new Set();
  for (const path of paths) {
    items.add(`f:${path}`);
    const owner = files.get(path)?.n;
    if (owner) items.add(`n:${owner}`);
  }
  return [...items].sort();
}

function referenceSummary(locations) {
  const refs = locations.slice(0, 12).map((location) =>
    `${location.file}:${location.line}${location.target ? ` -> ${location.target}` : ''}`).join('; ');
  if (!refs) return 'No source-line reference was recorded.';
  return locations.length > 12 ? `${refs}; see ${locations.length - 12} more references in the finding` : refs;
}

function cycleIssues(level, components, edges, graph, files) {
  const componentOf = new Map();
  components.forEach((members, index) => members.forEach((id) => componentOf.set(id, index)));
  const internalEdges = components.map(() => []);
  for (const edge of edges) {
    const from = componentOf.get(level === 'file' ? `f:${edge.from}` : edge.from);
    const to = componentOf.get(level === 'file' ? `f:${edge.to}` : edge.to);
    if (from !== undefined && from === to) internalEdges[from].push(edge);
  }
  return components.map((members, index) => {
    const paths = level === 'file'
      ? members.map((id) => id.slice(2))
      : graph.files.filter((file) => members.includes(`n:${file.n}`)).map((file) => file.p).sort();
    const locations = internalEdges[index]
      .flatMap((edge) => edge.lines.map((line) => ({
        file: edge.sourcePath || edge.from,
        line,
        target: edge.targetPath || edge.to,
        kind: edge.kind,
      })))
      .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.target.localeCompare(b.target));
    const label = level === 'file' ? 'file' : 'module';
    const names = members.map((id) => level === 'file' ? id.slice(2) : graph.nodes.find((node) => `n:${node.id}` === id)?.label || id.slice(2));
    return {
      id: `${level}-cycle-${index + 1}`,
      kind: `${level}-cycle`,
      title: `${label === 'file' ? 'File' : 'Module'} dependency cycle (${members.length})`,
      detail: `These ${members.length} ${label}s depend on one another in a cycle: ${names.join(', ')}.`,
      members,
      items: issueItems(paths, files),
      locations,
      fix: `Break the ${label} dependency cycle involving ${paths.join(', ')}. Start with these source references: ${referenceSummary(locations)}. Keep responsibilities clear, preserve behavior, and avoid unrelated changes.`,
    };
  });
}

function sourceMatches(selector, node) { return selector === node.id || selector === node.kind; }

export function analyzeArchitecture(graph, scan, arch) {
  const files = new Map((graph.files || []).map((file) => [file.p, file]));
  const nodes = new Map((graph.nodes || []).map((node) => [node.id, node]));
  const edges = edgeLocations(scan, files);
  const fileEdges = edges.map((edge) => ({ from: `f:${edge.from}`, to: `f:${edge.to}` }));
  const fileCycles = stronglyConnectedComponents([...files.keys()].map((file) => `f:${file}`), fileEdges);

  const moduleEdges = edges.flatMap((edge) => {
    const from = files.get(edge.from)?.n, to = files.get(edge.to)?.n;
    return from && to && from !== to ? [{ from: `n:${from}`, to: `n:${to}`, kind: edge.kind, lines: edge.lines, sourcePath: edge.from, targetPath: edge.to }] : [];
  });
  const moduleIds = [...new Set([...files.values()].map((file) => `n:${file.n}`))];
  const moduleCycles = stronglyConnectedComponents(moduleIds, moduleEdges);
  const cycles = [
    ...cycleIssues('file', fileCycles, edges, graph, files),
    ...cycleIssues('module', moduleCycles, moduleEdges, graph, files),
  ];

  const incoming = new Map(), outgoing = new Map(), incident = new Map();
  for (const edge of moduleEdges) {
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, new Set());
    if (!incoming.has(edge.to)) incoming.set(edge.to, new Set());
    if (!incident.has(edge.from)) incident.set(edge.from, []);
    if (!incident.has(edge.to)) incident.set(edge.to, []);
    outgoing.get(edge.from).add(edge.to);
    incoming.get(edge.to).add(edge.from);
    incident.get(edge.from).push(edge);
    incident.get(edge.to).push(edge);
  }
  const hotspots = moduleIds.map((id) => {
    const module = nodes.get(id.slice(2));
    const fanIn = incoming.get(id)?.size || 0, fanOut = outgoing.get(id)?.size || 0;
    return {
      id,
      name: module?.label || id.slice(2),
      fanIn,
      fanOut,
      instability: fanIn + fanOut ? Number((fanOut / (fanIn + fanOut)).toFixed(3)) : 0,
      score: fanIn + fanOut,
      items: [id],
      locations: (incident.get(id) || [])
        .flatMap((edge) => edge.lines.map((line) => ({ file: edge.sourcePath, line, target: edge.targetPath, kind: edge.kind })))
        .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
    };
  }).filter((item) => item.fanIn >= DEFAULT_HOTSPOT_THRESHOLDS.fanIn && item.fanOut >= DEFAULT_HOTSPOT_THRESHOLDS.fanOut)
    .sort((a, b) => b.score - a.score || b.fanIn - a.fanIn || b.fanOut - a.fanOut || a.id.localeCompare(b.id))
    .slice(0, 20)
    .map((item) => ({
      ...item,
      kind: 'coupling-hotspot',
      title: `Coupling hotspot: ${item.name}`,
      detail: `${item.name} has ${item.fanIn} incoming and ${item.fanOut} outgoing module dependencies (instability ${item.instability}).`,
      fix: `Review the coupling around ${item.name} (${item.id}). It has fan-in ${item.fanIn}, fan-out ${item.fanOut}, and instability ${item.instability}. Start with these source references: ${referenceSummary(item.locations)}. Reduce unnecessary dependencies while preserving behavior and keep the change focused.`,
    }));

  const violations = findLayerViolations(arch.layerRules, edges, files, nodes);

  return {
    thresholds: { ...DEFAULT_HOTSPOT_THRESHOLDS },
    cycles,
    hotspots,
    violations,
    counts: { cycles: cycles.length, hotspots: hotspots.length, violations: violations.length },
  };
}

function findLayerViolations(layerRules, edges, files, nodes) {
  const violations = [];
  const addViolation = ({ ruleIndex, from, to, reason, edges: matched }) => {
    if (!matched.length) return;
    const locations = matched.flatMap((edge) => edge.lines.map((line) => ({
      file: edge.from, line, target: edge.to, kind: edge.kind,
    }))).sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.target.localeCompare(b.target));
    const paths = [...new Set(matched.flatMap((edge) => [edge.from, edge.to]))].sort();
    const referenceList = referenceSummary(locations);
    const layerLabel = `layerRules[${ruleIndex + 1}] (${from} must not depend on ${to})`;
    violations.push({
      id: `layer-rule-${ruleIndex + 1}-${from}-${to}`,
      kind: 'layer-rule-violation',
      title: `Layer rule: ${from} cannot depend on ${to}`,
      detail: `${locations.length} ${locations.length === 1 ? 'dependency' : 'dependencies'} from ${from} to ${to} ${locations.length === 1 ? 'violates' : 'violate'} ${reason ? `the rule: ${reason}.` : layerLabel + '.'}`,
      rule: ruleIndex,
      from,
      to,
      items: issueItems(paths, files),
      locations,
      fix: `Fix the ${locations.length} dependency reference${locations.length === 1 ? '' : 's'} that violate ${layerLabel}${reason ? `: ${reason}` : ''}. Start with ${referenceList}. Keep the layer boundary intact and preserve behavior; update or add tests for the affected code.`,
    });
  };

  if (Array.isArray(layerRules)) {
    for (const [ruleIndex, rule] of layerRules.entries()) {
      const kinds = rule.kinds || ['import'];
      const fromIds = new Set([...nodes.values()].filter((node) => sourceMatches(rule.from, node)).map((node) => node.id));
      const toIds = new Set([...nodes.values()].filter((node) => sourceMatches(rule.to, node)).map((node) => node.id));
      const matched = edges.filter((edge) => kinds.includes(edge.kind)
        && fromIds.has(files.get(edge.from)?.n) && toIds.has(files.get(edge.to)?.n));
      addViolation({ ruleIndex, from: rule.from, to: rule.to, edges: matched });
    }
    return violations;
  }

  if (!layerRules || typeof layerRules !== 'object' || Array.isArray(layerRules)) return violations;
  const layers = Object.entries(layerRules.layers || {}).map(([name, patterns]) => ({
    name,
    matchers: (Array.isArray(patterns) ? patterns : [patterns]).map(compileGlob),
  }));
  const layerOf = (file) => layers.find((layer) => layer.matchers.some((matcher) => matcher.test(file)))?.name;
  const claimed = new Set();
  for (const [ruleIndex, rule] of (layerRules.rules || []).entries()) {
    const kinds = rule.kinds || ['import'];
    const matchedByPair = new Map();
    for (const edge of edges) {
      if (claimed.has(edge)) continue;
      if (!kinds.includes(edge.kind)) continue;
      const from = layerOf(edge.from), to = layerOf(edge.to);
      if (!from || !to || from === to || from !== rule.from) continue;
      const forbidden = rule.allow ? !rule.allow.includes(to) : (rule.disallow || []).includes(to);
      if (!forbidden) continue;
      claimed.add(edge); // one finding per reference: the first rule that forbids it, as in archify
      const key = `${from}\0${to}`;
      if (!matchedByPair.has(key)) matchedByPair.set(key, { from, to, edges: [] });
      matchedByPair.get(key).edges.push(edge);
    }
    for (const pair of [...matchedByPair.values()].sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))) {
      addViolation({ ruleIndex, from: pair.from, to: pair.to, reason: rule.reason, edges: pair.edges });
    }
  }
  return violations;
}
