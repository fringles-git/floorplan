// The contract of graph.json, checked after build.mjs assembles it and before anything is written.
// architecture.json is checked when it is read (build.mjs); this checks what the build made of it: every
// reference in the graph resolves, the required fields are there, and the health counts add up. A problem
// stops the build with the last good files left in place.

export const GRAPH_SCHEMA = 'floorplan/graph@1';
export const NODE_KINDS = ['ui', 'service', 'worker', 'library', 'feature', 'data', 'config', 'test', 'script', 'infra', 'external', 'misc'];
export const EDGE_KINDS = ['import', 'call', 'http', 'rpc', 'event', 'queue', 'data', 'config'];
const SEVERITIES = ['high', 'medium', 'low'];

/** Returns the list of problems in the graph; an empty list means it is sound. */
export function checkGraph(graph) {
  const problems = [];
  const bad = (msg) => problems.push(msg);
  if (!graph || typeof graph !== 'object' || Array.isArray(graph)) return ['graph must be an object'];
  if (graph.schema !== GRAPH_SCHEMA) bad(`schema must be "${GRAPH_SCHEMA}", not ${JSON.stringify(graph.schema)}`);
  if (!graph.meta || typeof graph.meta !== 'object') bad('meta is required');
  if (typeof graph.project?.name !== 'string' || !graph.project.name) bad('project.name is required');
  if (!Array.isArray(graph.nodes)) return [...problems, 'nodes must be an array'];

  // ids that other parts may refer to
  const nodeIds = new Set();
  graph.nodes.forEach((n, i) => {
    const where = `nodes[${i}]`;
    if (!n || typeof n !== 'object') return bad(`${where} must be an object`);
    if (typeof n.id !== 'string' || !n.id) return bad(`${where}.id is required`);
    if (nodeIds.has(n.id)) bad(`${where}.id "${n.id}" is listed twice`);
    nodeIds.add(n.id);
    if (typeof n.label !== 'string' || !n.label) bad(`${where} ("${n.id}").label is required`);
    if (!NODE_KINDS.includes(n.kind)) bad(`${where} ("${n.id}").kind "${n.kind}" is not a node kind`);
  });
  graph.nodes.forEach((n) => {
    if (n?.parent && !nodeIds.has(n.parent)) bad(`node "${n.id}".parent "${n.parent}" does not exist`);
  });

  const files = new Set(Array.isArray(graph.files) ? graph.files.map((f) => f?.p) : []);
  const routeCount = Array.isArray(graph.routes) ? graph.routes.length : 0;
  // a symbol step is "s:<file path>#<index in that file's symbols>" (build.mjs resolves sym: steps to it)
  const symbolCount = new Map((Array.isArray(graph.files) ? graph.files : []).map((f) => [f?.p, Array.isArray(f?.s) ? f.s.length : 0]));
  const isSymbolRef = (ref) => {
    const m = /^s:(.+)#(\d+)$/.exec(ref);
    return !!m && symbolCount.has(m[1]) && Number(m[2]) < symbolCount.get(m[1]);
  };
  // a reference is "n:<node id>", "f:<file path>", "r:<index in routes>" or "s:<file path>#<symbol index>", as build.mjs writes them
  const known = (ref) => typeof ref === 'string' && (
    (ref.startsWith('n:') && nodeIds.has(ref.slice(2))) ||
    (ref.startsWith('f:') && files.has(ref.slice(2))) ||
    (/^r:\d+$/.test(ref) && Number(ref.slice(2)) < routeCount) ||
    isSymbolRef(ref));

  (Array.isArray(graph.links) ? graph.links : []).forEach((l, i) => {
    const where = `links[${i}]`;
    if (!known(l?.a)) bad(`${where}.a "${l?.a}" does not resolve to a node, file or route`);
    if (!known(l?.b)) bad(`${where}.b "${l?.b}" does not resolve to a node, file or route`);
    if (!EDGE_KINDS.includes(l?.k)) bad(`${where}.k "${l?.k}" is not an edge kind`);
  });

  const flowIds = new Set();
  (Array.isArray(graph.flows) ? graph.flows : []).forEach((f, i) => {
    const where = `flows[${i}]`;
    if (typeof f?.id !== 'string' || !f.id) bad(`${where}.id is required`);
    else if (flowIds.has(f.id)) bad(`${where}.id "${f.id}" is listed twice`);
    else flowIds.add(f.id);
    if (typeof f?.title !== 'string') bad(`${where}.title is required`);
    if (!Array.isArray(f?.steps) || f.steps.length < 2) bad(`${where}.steps needs at least 2 steps`);
    (f?.steps || []).forEach((s, j) => { if (!known(s?.ref)) bad(`${where}.steps[${j}].ref "${s?.ref}" does not resolve`); });
  });

  (Array.isArray(graph.tour) ? graph.tour : []).forEach((s, i) => {
    if (!known(s?.ref)) bad(`tour[${i}].ref "${s?.ref}" does not resolve`);
  });

  const domainIds = new Set();
  (Array.isArray(graph.domains) ? graph.domains : []).forEach((d, i) => {
    if (typeof d?.id !== 'string' || !d.id) bad(`domains[${i}].id is required`);
    else if (domainIds.has(d.id)) bad(`domains[${i}].id "${d.id}" is listed twice`);
    else domainIds.add(d.id);
    (Array.isArray(d?.flows) ? d.flows : []).forEach((f, j) => {
      (Array.isArray(f?.steps) ? f.steps : []).forEach((s, k) => { if (!known(s?.ref)) bad(`domains[${i}].flows[${j}].steps[${k}].ref "${s?.ref}" does not resolve`); });
    });
  });

  // the diff overlay: the nodes it marks as impacted must be nodes of this map
  const overlay = graph.diffOverlay;
  if (overlay !== undefined && overlay !== null) {
    if (!Array.isArray(overlay.changedFiles)) bad('diffOverlay.changedFiles must be a list');
    (Array.isArray(overlay.impactedNodes) ? overlay.impactedNodes : []).forEach((it, i) => {
      if (!known(it?.id)) bad(`diffOverlay.impactedNodes[${i}].id "${it?.id}" does not resolve`);
    });
  }

  // health: every issue has an id, a kind and a known severity, and the summary counts them
  const health = graph.health;
  if (health !== undefined && health !== null) {
    const issues = Array.isArray(health.issues) ? health.issues : null;
    if (!issues) bad('health.issues must be a list');
    else {
      const counts = { high: 0, medium: 0, low: 0 };
      const ids = new Set();
      issues.forEach((it, i) => {
        if (typeof it?.id !== 'string' || !it.id) return bad(`health.issues[${i}].id is required`);
        if (ids.has(it.id)) bad(`health.issues[${i}].id "${it.id}" is listed twice`);
        ids.add(it.id);
        if (typeof it.kind !== 'string' || !it.kind) bad(`health.issues[${i}] ("${it.id}").kind is required`);
        if (!SEVERITIES.includes(it.severity)) bad(`health.issues[${i}] ("${it.id}").severity "${it.severity}" is not high, medium or low`);
        else counts[it.severity]++;
      });
      // The summary counts every issue, but a list can leave some out: dismissed issues are kept in the list and not
      // counted, and a blueprint (review: true) keeps only the first 40 of each kind. So the counts are only compared
      // when neither applies.
      if (health.summary) for (const s of SEVERITIES) {
        if (!Number.isInteger(health.summary[s]) || health.summary[s] < 0) bad(`health.summary.${s} must be a whole number`);
        else if (!Array.isArray(health.dismissed) && !health.review && health.summary[s] !== counts[s]) bad(`health.summary.${s} is ${health.summary[s]} but ${counts[s]} issues have that severity`);
      }
    }
  }
  // fingerprints: each names a mapped file once, with the node that owns the file, and a SHA-256 and size
  if (graph.fingerprints !== undefined && graph.fingerprints !== null) {
    const fpFiles = graph.fingerprints.files;
    if (!Array.isArray(fpFiles)) bad('fingerprints.files must be a list');
    else {
      const owners = new Map((Array.isArray(graph.files) ? graph.files : []).map((f) => [f?.p, f?.n]));
      const seen = new Set();
      fpFiles.forEach((e, i) => {
        const where = `fingerprints.files[${i}]`;
        if (!owners.has(e?.file)) return bad(`${where}.file "${e?.file}" is not a mapped file`);
        if (seen.has(e.file)) bad(`${where}.file "${e.file}" is listed twice`);
        seen.add(e.file);
        if (e.node !== owners.get(e.file) || !nodeIds.has(e.node)) bad(`${where}: "${e.file}" belongs to node "${owners.get(e.file)}", not "${e.node}"`);
        if (typeof e.sha !== 'string' || !/^[0-9a-f]{64}$/.test(e.sha)) bad(`${where}.sha must be a SHA-256 hex digest`);
        if (!Number.isInteger(e.size) || e.size < 0) bad(`${where}.size must be a whole number of bytes`);
      });
    }
  }
  return problems;
}
