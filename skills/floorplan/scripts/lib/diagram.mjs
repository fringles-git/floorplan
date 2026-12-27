// `build.mjs --diagram <type>`: draws one diagram of the map into floorplan/diagram-<type>.html. The input is the map's
// graph.json only, and it must pass the graph contract first. The registry maps each type to its builder; a type with
// no builder yet is listed with its status and refused.
// usage: node build.mjs [root] --diagram architecture [--json]
import path from 'node:path';
import { mapDir, readJsonFile, printJson } from './common.mjs';
import { checkGraph } from './graph-check.mjs';
import { writeFilesAtomic } from './atomic-write.mjs';
import { renderArchitecture } from './diagram-architecture.mjs';
import { renderSequence } from './diagram-sequence.mjs';
import { renderErd } from './diagram-erd.mjs';

export const DIAGRAMS = {
  architecture: { title: 'Architecture', status: 'done', build: renderArchitecture },
  sequence: { title: 'Sequence', status: 'done', build: renderSequence },
  erd: { title: 'ERD', status: 'done', build: renderErd },
  workflow: { title: 'Workflow', status: 'planned', build: null },
  'data-flow': { title: 'Data Flow', status: 'planned', build: null },
  lifecycle: { title: 'Lifecycle', status: 'planned', build: null },
  class: { title: 'Class', status: 'planned', build: null },
  tree: { title: 'Tree', status: 'planned', build: null },
  timeline: { title: 'Timeline', status: 'planned', build: null },
  waterfall: { title: 'Waterfall', status: 'planned', build: null },
};

export const diagramFile = (outDir, type) => path.join(outDir, `diagram-${type}.html`);

/** Writes one diagram, or leaves the previous file as it was. `io` is for tests. */
export function writeDiagram(file, html, io) {
  writeFilesAtomic(new Map([[file, html]]), io);
}

export function availableTypes() {
  return Object.entries(DIAGRAMS).map(([type, d]) => `${type} (${d.status})`).join(', ');
}

export async function runDiagram(args) {
  const root = path.resolve(args._[0] || '.');
  const outDir = path.resolve(args.out || mapDir(root));
  const type = typeof args.diagram === 'string' ? args.diagram : '';
  const fail = async (message) => {
    if (args.json) await printJson({ ok: false, errors: [message], types: Object.keys(DIAGRAMS) }, 1);
    console.error(`✗ ${message}`);
    process.exit(1);
  };
  const entry = DIAGRAMS[type];
  if (!entry) await fail(`${type ? `unknown diagram "${type}"` : 'name a diagram type'}. Available: ${availableTypes()}`);
  if (!entry.build) await fail(`the ${type} diagram is not built yet (status: ${entry.status}). Available now: ${Object.keys(DIAGRAMS).filter((k) => DIAGRAMS[k].build).join(', ')}`);
  const graphFile = path.join(outDir, 'graph.json');
  let graph;
  try { graph = readJsonFile(graphFile); } catch {
    await fail(`there is no ${path.relative(root, graphFile).replace(/\\/g, '/')} here yet: make the map first`);
  }
  const problems = checkGraph(graph);
  if (problems.length) {
    await fail(`graph.json failed its contract check, so no ${type} diagram was drawn (the last good map is left as it was): ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? `; and ${problems.length - 5} more` : ''}`);
  }
  if (type === 'erd' && !graph.dataModel && !graph.meta.blueprint && !graph.meta.knowledge) {
    await fail('this map was made before Floorplan recorded tables: run scan.mjs and build.mjs again, then draw the ERD');
  }
  const file = diagramFile(outDir, type);
  try { writeDiagram(file, entry.build(graph)); } catch (e) {
    await fail(`could not write ${path.relative(root, file).replace(/\\/g, '/')} (${e.message}); the previous file, if any, is still in place`);
  }
  const rel = path.relative(root, file).replace(/\\/g, '/');
  if (args.json) await printJson({ ok: true, type, wrote: [rel] });
  else console.log(`✓ wrote ${rel}`);
}
