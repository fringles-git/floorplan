// Deterministic graph operations shared by the Semantic Lens and Route/Reach tracer.
(() => {
  function lensMatches(nodes, edges, selectedKinds) {
    if (!selectedKinds.length) return null;
    const kinds = new Map(nodes.map((node) => [node.id, node.kind]));
    const nodeIds = new Set(), edgeIds = new Set();
    if (selectedKinds.length === 1) {
      for (const edge of edges) {
        const fromKind = kinds.get(edge.a), toKind = kinds.get(edge.b);
        if (fromKind === selectedKinds[0] || toKind === selectedKinds[0]) {
          edgeIds.add(edge.id);
          nodeIds.add(edge.a);
          nodeIds.add(edge.b);
        }
      }
      for (const [id, kind] of kinds) if (kind === selectedKinds[0]) nodeIds.add(id);
      return { nodeIds, edgeIds, mode: 'traffic' };
    }
    const [first, second] = selectedKinds;
    for (const edge of edges) {
      const fromKind = kinds.get(edge.a), toKind = kinds.get(edge.b);
      if ((fromKind === first && toKind === second) || (fromKind === second && toKind === first)) {
        edgeIds.add(edge.id);
        nodeIds.add(edge.a);
        nodeIds.add(edge.b);
      }
    }
    return { nodeIds, edgeIds, mode: 'direct' };
  }

  function shortestDirectedPath(nodes, edges, start, end) {
    const nodeIds = new Set(nodes.map((node) => node.id));
    if (!nodeIds.has(start) || !nodeIds.has(end)) return null;
    if (start === end) return { nodeIds: [start], edgeIds: [], hops: 0 };
    const outgoing = new Map();
    for (const edge of edges) {
      if (!nodeIds.has(edge.a) || !nodeIds.has(edge.b)) continue;
      if (!outgoing.has(edge.a)) outgoing.set(edge.a, []);
      outgoing.get(edge.a).push(edge);
    }
    const previous = new Map(), queue = [start];
    previous.set(start, null);
    for (let cursor = 0; cursor < queue.length && !previous.has(end); cursor++) {
      const current = queue[cursor];
      for (const edge of outgoing.get(current) || []) {
        if (previous.has(edge.b)) continue;
        previous.set(edge.b, { node: current, edge: edge.id });
        queue.push(edge.b);
        if (edge.b === end) break;
      }
    }
    if (!previous.has(end)) return null;
    const pathNodes = [end], pathEdges = [];
    for (let current = end; current !== start;) {
      const step = previous.get(current);
      pathEdges.push(step.edge);
      current = step.node;
      pathNodes.push(current);
    }
    pathNodes.reverse();
    pathEdges.reverse();
    return { nodeIds: pathNodes, edgeIds: pathEdges, hops: pathEdges.length };
  }

  function directedReach(nodes, edges, start, direction) {
    const nodeIds = new Set(nodes.map((node) => node.id));
    if (!nodeIds.has(start) || !['upstream', 'downstream'].includes(direction)) return null;
    const adjacent = new Map();
    for (const edge of edges) {
      if (!nodeIds.has(edge.a) || !nodeIds.has(edge.b)) continue;
      const from = direction === 'downstream' ? edge.a : edge.b;
      const to = direction === 'downstream' ? edge.b : edge.a;
      if (!adjacent.has(from)) adjacent.set(from, []);
      adjacent.get(from).push({ node: to, edge: edge.id });
    }
    const distances = new Map([[start, 0]]), reachedEdges = new Set(), queue = [start];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = queue[cursor];
      for (const next of adjacent.get(current) || []) {
        reachedEdges.add(next.edge);
        if (distances.has(next.node)) continue;
        distances.set(next.node, distances.get(current) + 1);
        queue.push(next.node);
      }
    }
    return {
      nodeIds: [...distances.keys()],
      edgeIds: [...reachedEdges],
      hops: Math.max(0, ...distances.values()),
      direction,
    };
  }

  window.FloorplanMapToolsCore = Object.freeze({ lensMatches, shortestDirectedPath, directedReach });
})();