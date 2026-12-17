// A walkthrough of the commits on this branch, for a pull or merge request description: what was added, changed
// and removed on the map. Writes pr-walkthrough.md and two SVGs into floorplan/. Posts nothing anywhere.
// usage: node build.mjs [root] --pr-walkthrough [--base <ref>] [--language en|fr|es|de|ja|zh] [--json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapDir, keepOutOfGit, readJsonFile, printJson } from './common.mjs';
import { resolveRange, changedBetween, writeTree, indexTree, graphOfTree } from './diff.mjs';
import { resolveLanguage, translator } from './i18n.mjs';
import { compareGraphs, renderSvg, renderMarkdown, isQuietPath } from './walkthrough.mjs';

export async function runPrWalkthrough(args) {
const root = path.resolve(args._[0] || '.');
const outDir = path.resolve(args.out || mapDir(root));
const outRel = path.relative(root, outDir).replace(/\\/g, '/');
const fail = async (message) => {
  if (args.json) await printJson({ ok: false, errors: [message] }, 1);
  console.error(`✗ ${message}`);
  process.exit(1);
};

let arch, range, changes;
const language = resolveLanguage(args.language, outDir);
if (language.error) await fail(language.error);
try { arch = readJsonFile(path.join(outDir, 'architecture.json')); } catch { await fail(`there is no ${outRel}/architecture.json here yet: make the map first`); }
try {
  range = resolveRange(root, args.base === undefined ? null : args.base);
  changes = changedBetween(root, range.base, range.head).filter((c) => !(outRel && c.path.startsWith(outRel + '/')));
} catch (e) { await fail(e.message); }
const t = translator(language.lang);

let diff = null, note = null;
if (!changes.length) note = 'No changes between the two commits.';
else if (changes.every((c) => isQuietPath(c.path))) note = 'Only documentation or lockfiles changed, so there is no diagram.';
else {
  // only the parts and how files belong to them: tours, flows and the rest may name files one commit doesn't have
  const shape = { project: { name: arch.project?.name || 'map' }, nodes: arch.nodes, ...(arch.include ? { include: arch.include } : {}), ...(arch.ignore ? { ignore: arch.ignore } : {}) };
  keepOutOfGit(outDir);
  fs.mkdirSync(path.join(outDir, '.cache'), { recursive: true });
  const work = fs.mkdtempSync(path.join(outDir, '.cache', 'pr-walkthrough-'));
  let error = null;
  try {
    const graph = (side) => {
      const dir = path.join(work, side);
      const count = writeTree(root, range[side], dir, outRel);
      indexTree(root, range[side], dir);
      if (!count) return { nodes: [], files: [], links: [], routes: [] };
      return graphOfTree(dir, shape, path.dirname(path.dirname(fileURLToPath(import.meta.url))));
    };
    diff = compareGraphs(graph('base'), graph('head'), changes);
  } catch (e) { error = e.message; } finally { fs.rmSync(work, { recursive: true, force: true }); }
  if (error) await fail(error);
  if (!diff.parts.some((p) => p.status !== 'same') && !diff.routes.length && !diff.edges.some((e) => e.status !== 'same')) note = 'No part of the map changed, so there is no diagram.';
}

keepOutOfGit(outDir);
language.save();
const svgs = ['light', 'dark'].map((theme) => ({ theme, file: path.join(outDir, `pr-walkthrough-${theme}.svg`) }));
const markdown = renderMarkdown(diff, range, t, { note, files: changes });
const wrote = [];
for (const s of svgs) {
  // a diagram from an earlier run would otherwise be pasted into this one's description
  if (note) fs.rmSync(s.file, { force: true });
  else { fs.writeFileSync(s.file, renderSvg(diff, s.theme, t)); wrote.push(s.file); }
}
const mdFile = path.join(outDir, 'pr-walkthrough.md');
fs.writeFileSync(mdFile, markdown);
wrote.push(mdFile);
const rel = wrote.map((f) => path.relative(root, f).replace(/\\/g, '/'));
if (args.json) await printJson({ ok: true, base: range.base, head: range.head, diagram: !note, wrote: rel });
else {
  await new Promise((done) => process.stdout.write(markdown + '\n', done));
  for (const f of rel) console.error(`✓ wrote ${f}`);
}
}
