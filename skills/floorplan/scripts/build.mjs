#!/usr/bin/env node
// floorplan builder: validate floorplan/architecture.json against the scan, assign every file to a
// node, attach import/HTTP/external edges, and write floorplan/graph.json + floorplan/index.html.
//
// usage: node build.mjs [root] [--arch <file>] [--scan <file>] [--out <dir>] [--check] [--language en|fr|es|de|ja|zh] [--diff [--base <ref>]] [--json] [--unattended]
//
// --json prints one JSON object (floorplan/build-result@1) instead of the report; the report is in it as
// "report". Exits 1 on errors either way, and still prints the object if the build stops on something unexpected.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileGlob, globProblem, parseArgs, fmtNum, mapDir, keepOutOfGit, toPosix, unattendedMode, printJson, readJsonFile, notMapped } from './lib/common.mjs';
import { fallbackFileName, fallbackRouteName, routeKey, jargonIn } from './lib/names.mjs';
import { buildHealth, withDismissed, dismissalFor, maskSecrets } from './lib/health.mjs';
import { scriptJson, scriptCode, withPolicy, editorTemplate } from '../assets/page-safety.mjs';
import { buildPlanHealth, planToScan } from './lib/blueprint.mjs';
import { comparePlan, joinSides, summarizeGap } from './lib/plan-gap.mjs';
import { buildScreens } from './lib/screens.mjs';
import { writeClaudeMd } from './lib/claudemd.mjs';
import { detectAgent } from './lib/agent.mjs';
import { buildDiffOverlay, collectChangedFiles, summarizeDiffOverlay } from './lib/diff.mjs';
import { analyzeArchitecture } from './lib/architecture.mjs';
import { buildAutoTour } from './lib/tour.mjs';
import { runPrWalkthrough } from './lib/pr-walkthrough.mjs';
import { runExplainer } from './lib/explainer.mjs';
import { runDiagram } from './lib/diagram.mjs';
import { resolveLanguage, translator, writingInstruction, LABELS } from './lib/i18n.mjs';
import { CONCEPT_IDS } from './lib/concepts.mjs';
import { checkGraph } from './lib/graph-check.mjs';
import { writeFilesAtomic } from './lib/atomic-write.mjs';
import { fingerprintEntries } from './lib/fingerprint.mjs';
import { VERSION } from './lib/version.mjs';
import { buildDataModel } from './lib/data-model.mjs';
import { readKnowledge, knowledgeToScan, buildKnowledgeHealth } from './lib/knowledge.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.resolve(HERE, '..');
const args = parseArgs(process.argv.slice(2));
// what --json prints when the build can't get as far as its report: one error, in the usual shape
const stopped = (msg) => ({ schema: 'floorplan/build-result@1', ok: false, errors: [msg], warnings: [], report: `✗ ${msg}` });
// --json promises one JSON object on stdout whatever happens. If the build stops on something nobody planned for
// (a file it can't write, a bug), the object says so instead of leaving stdout empty. It carries only the error's
// code or kind, because an error's message can quote a line of someone's file; the whole error goes to stderr.
if (args.json) {
  let once = false;
  process.on('uncaughtException', (e) => {
    if (once) return;
    once = true;
    process.exitCode = 1;
    console.error(e);
    const kind = [e?.code, e?.name].find((v) => typeof v === 'string' && /^\w{1,40}$/.test(v)) || 'Error';
    printJson(stopped(`build stopped unexpectedly (${kind}); see stderr`), 1);
  });
}
const unattended = unattendedMode(args);
// two modes that read the map instead of building it, each in its own file; each ends the process
if (args['pr-walkthrough']) { await runPrWalkthrough(args); process.exit(); }
if (args.explainer) { await runExplainer(args); process.exit(); }
if (args.diagram !== undefined) { await runDiagram(args); process.exit(); }
const agent = detectAgent(args);
// --knowledge <dir> draws a folder of Markdown notes instead of code: its map goes in <dir>/floorplan unless a project folder is given
const knowledgeDir = args.knowledge === undefined ? null : typeof args.knowledge === 'string' ? path.resolve(args.knowledge) : '';
if (knowledgeDir && args._[0] && path.resolve(args._[0]) !== knowledgeDir) {
  console.error('✗ with --knowledge the notes folder is the project: build.mjs --knowledge <folder> (the map goes in <folder>/floorplan/)');
  process.exit(1);
}
const root = path.resolve(knowledgeDir || args._[0] || '.');
const outDir = path.resolve(args.out || mapDir(root));
const archFile = path.resolve(args.arch || path.join(outDir, 'architecture.json'));
const scanFile = path.resolve(args.scan || path.join(outDir, '.cache', 'scan.json'));

export const NODE_KINDS = ['ui', 'service', 'worker', 'library', 'feature', 'data', 'config', 'test', 'script', 'infra', 'external'];
export const EDGE_KINDS = ['import', 'call', 'http', 'rpc', 'event', 'queue', 'data', 'config'];

const errors = [];
const warnings = [];
const err = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

const fail = async (msg) => {
  if (args.json) await printJson(stopped(msg), 1);
  console.error(`✗ ${msg}`); process.exit(1);
};
let kb = null, knowledge = null;
if (knowledgeDir !== null) {
  if (!knowledgeDir || !fs.existsSync(knowledgeDir) || !fs.statSync(knowledgeDir).isDirectory()) await fail('--knowledge needs the folder of notes: build.mjs --knowledge <folder>');
  kb = readKnowledge(knowledgeDir);
  if (!kb.pages.length) await fail(`no Markdown notes (.md, .markdown, .mdx) found in ${knowledgeDir}`);
  knowledge = knowledgeToScan(kb, knowledgeDir);
  if (kb.capped) warn(`only the first ${kb.pages.length} notes are mapped; ${kb.omitted} more were left out (the limit keeps the map readable)`);
}
if (!kb && !fs.existsSync(scanFile)) await fail(`No scan at ${scanFile}. Run: node ${path.join(SKILL_DIR, 'scripts', 'scan.mjs')} "${root}"`);
if (!kb && !fs.existsSync(archFile)) await fail(`No architecture file at ${archFile}. Write it first (see references/schema.md).`);
const scan = kb ? knowledge.scan : readJsonFile(scanFile);
let arch;
try { arch = kb ? knowledge.arch : readJsonFile(archFile); } catch (e) { await fail(`architecture.json is not valid JSON: ${e.message}`); }

// ---------- validate shape ----------
const isStr = (v) => typeof v === 'string' && v.length > 0;
const isStrArr = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
function closest(word, options) {
  let best = null, bestD = Infinity;
  for (const o of options) {
    const d = lev(word, o);
    if (d < bestD) { bestD = d; best = o; }
  }
  return bestD <= Math.max(2, word.length / 3) ? best : null;
}
function lev(a, b) {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]; dp[0] = i;
    for (let j = 1; j <= b.length; j++) { const tmp = dp[j]; dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = tmp; }
  }
  return dp[b.length];
}
const didYouMean = (w, opts) => { const c = closest(w, opts); return c ? ` — did you mean "${c}"?` : ''; };
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** What a value is, in the words an error uses: "null", "a list", "text", "a number". */
const kindOf = (v) => v === null ? 'null' : Array.isArray(v) ? 'a list' : typeof v === 'string' ? 'text' : `a ${typeof v}`;

if (!isObj(arch)) await fail('architecture.json must be an object');

// ---------- secrets in written text ----------
// The map never stores a secret's value. Health masks what it finds in code; this masks what was written:
// labels, summaries, descriptions and notes in architecture.json, descriptions/, recent-work.json and the
// other files below, and the comments the scan picked up. The map gets the masked text, the files on disk stay
// as they are, and a warning names the file and field (never the value) so whoever wrote it can take it out.
const hiddenSecrets = [];
const scrub = (text, file, field) => {
  if (typeof text !== 'string' || !text) return text;
  const out = maskSecrets(text);
  if (out !== text) hiddenSecrets.push({ file, field });
  return out;
};
/** Masks the string (or list-of-strings) fields `keys` of obj in place. */
const scrubFields = (obj, keys, file, where) => {
  if (!obj || typeof obj !== 'object') return;
  for (const k of keys) {
    if (typeof obj[k] === 'string') obj[k] = scrub(obj[k], file, `${where}${where ? '.' : ''}${k}`);
    else if (Array.isArray(obj[k])) obj[k] = obj[k].map((v, i) => scrub(v, file, `${where}${where ? '.' : ''}${k}[${i}]`));
  }
};
{
  const A = 'architecture.json';
  scrubFields(arch.project, ['name', 'summary', 'description'], A, 'project');
  if (Array.isArray(arch.nodes)) arch.nodes.forEach((n, i) => scrubFields(n, ['label', 'summary', 'details', 'tags'], A, `nodes[${i}]`));
  if (Array.isArray(arch.edges)) arch.edges.forEach((e, i) => scrubFields(e, ['label', 'description'], A, `edges[${i}]`));
  if (Array.isArray(arch.flows)) arch.flows.forEach((f, i) => { scrubFields(f, ['title', 'description'], A, `flows[${i}]`); if (Array.isArray(f?.steps)) f.steps.forEach((s, j) => scrubFields(s, ['note'], A, `flows[${i}].steps[${j}]`)); });
  if (Array.isArray(arch.domains)) arch.domains.forEach((d, i) => {
    scrubFields(d, ['title', 'description'], A, `domains[${i}]`);
    if (Array.isArray(d?.flows)) d.flows.forEach((f, j) => {
      scrubFields(f, ['title', 'description'], A, `domains[${i}].flows[${j}]`);
      if (Array.isArray(f?.steps)) f.steps.forEach((s, k) => scrubFields(s, ['title', 'note'], A, `domains[${i}].flows[${j}].steps[${k}]`));
    });
  });
  if (Array.isArray(arch.tour)) arch.tour.forEach((s, i) => scrubFields(s, ['title', 'note'], A, `tour[${i}]`));
  if (Array.isArray(arch.layerRules?.rules)) arch.layerRules.rules.forEach((r, i) => scrubFields(r, ['reason'], A, `layerRules.rules[${i}]`));
  if (Array.isArray(arch.annotations)) arch.annotations.forEach((a, i) => scrubFields(a, ['note', 'tags'], A, `annotations[${i}]`));
}
// what the scan read from the code: comments and docstrings, and a blueprint's names and descriptions from plan.json
for (const f of scan.files || []) {
  if (scan.blueprint) scrubFields(f, ['name', 'desc', 'doc'], 'plan.json', `files["${f.path}"]`);
  else scrubFields(f, ['name', 'desc', 'doc'], f.path, 'comment');
  if (Array.isArray(f.symbols)) for (const s of f.symbols) scrubFields(s, ['doc'], f.path, `${s.name}`);
}
for (const r of scan.routes || []) scrubFields(r, ['name', 'desc', 'doc', 'who', 'publicBecause'], r.file, `${r.method} ${r.path}`);
if (scan.blueprint) scrubFields(scan.blueprint, ['source', 'stack', 'assumptions'], 'plan.json', '');

// ---------- the other side: the plan behind a code map, or the code behind a blueprint (lib/plan-gap.mjs) ----------
// Never an error: a map is still a map when its plan is broken or its code couldn't be scanned.
let otherSide = null;
if (scan.blueprint) {
  const f = path.join(path.dirname(scanFile), 'code-scan.json'); // written by plan.mjs
  if (fs.existsSync(f)) try { otherSide = readJsonFile(f); } catch (e) { warn(`code-scan.json is not valid JSON, so the plan isn't compared with the code: ${e.message}`); }
} else if (!scan.knowledge && fs.existsSync(path.join(outDir, 'plan.json'))) {
  try {
    const { scan: planned, errors: bad } = planToScan(readJsonFile(path.join(outDir, 'plan.json')), root);
    if (bad.length) warn(`plan.json has ${bad.length} problem(s), so the code isn't compared with it: ${bad[0]}`);
    else {
      for (const f of planned.files) scrubFields(f, ['name', 'desc'], 'plan.json', `files["${f.path}"]`);
      for (const r of planned.routes) scrubFields(r, ['name', 'desc', 'who', 'publicBecause'], 'plan.json', `${r.method} ${r.path}`);
      scrubFields(planned.blueprint, ['source', 'stack', 'assumptions'], 'plan.json', '');
      otherSide = planned;
    }
  } catch (e) { warn(`plan.json is not valid JSON, so the code isn't compared with it: ${e.message}`); }
}
// what the plan has that the code doesn't yet: flows and the tour written for the plan may still point there
const stillPlanned = new Set(), stillPlannedRoutes = new Set();
if (otherSide && !scan.blueprint) {
  const have = new Set((scan.files || []).map((f) => f.path)), haveRoutes = new Set((scan.routes || []).map(routeKey));
  for (const f of otherSide.files) if (!have.has(f.path)) stillPlanned.add(f.path);
  for (const r of otherSide.routes) if (!haveRoutes.has(routeKey(r))) stillPlannedRoutes.add(routeKey(r));
}
let notBuiltYet = 0;

// ---------- patterns ----------
// Globs in paths, exclude, ignore, packages and hosts: a pattern that isn't valid (or is long or wild enough to
// make matching slow) is a build error naming where it is, never a crash.
const MAX_PATTERNS = 500;
const NEVER = { glob: '', specificity: -1, test: () => false };
const globsAt = (list, where, prep = (g) => g) => {
  if (!Array.isArray(list)) return [];
  if (list.length > MAX_PATTERNS) err(`${where} has ${list.length} patterns; at most ${MAX_PATTERNS} are allowed`);
  return list.slice(0, MAX_PATTERNS).map((g, i) => {
    if (typeof g !== 'string') return NEVER;
    const problem = globProblem(prep(g));
    if (!problem) return compileGlob(prep(g));
    const shown = g.length > 60 ? `${g.slice(0, 57)}…` : g;
    err(`${where}[${i}] ${JSON.stringify(shown)} is not a valid pattern: ${problem}`);
    return NEVER;
  });
};
if (!arch.project || !isStr(arch.project.name)) err('project.name is required');
if (!Array.isArray(arch.nodes) || !arch.nodes.length) err('nodes must be a non-empty array');
const nodes = Array.isArray(arch.nodes) ? arch.nodes : [];
const archEdges = Array.isArray(arch.edges) ? arch.edges : [];
const flows = Array.isArray(arch.flows) ? arch.flows : [];
const annotations = Array.isArray(arch.annotations) ? arch.annotations : [];
const layerRules = arch.layerRules === undefined ? [] : arch.layerRules;
const include = isStrArr(arch.include) ? arch.include : ['code'];
const ignoreGlobs = globsAt(isStrArr(arch.ignore) ? arch.ignore : [], 'ignore');
// who the descriptions are written for: "everyone" (plain language, default) or "developers"
const AUDIENCES = ['everyone', 'developers'];
// the map's language: --language, else what config.json remembers, else English
const language = resolveLanguage(args.language, outDir);
if (language.error) err(language.error);
const lang = language.lang;
if (arch.audience !== undefined && !AUDIENCES.includes(arch.audience)) err(`audience "${arch.audience}" must be one of ${AUDIENCES.join(', ')}${didYouMean(String(arch.audience), AUDIENCES)}`);
const audience = AUDIENCES.includes(arch.audience) ? arch.audience : 'everyone';
// the editor "Open in editor" opens: a preset's name or a link template (assets/page-safety.mjs); VS Code if unset
const editor = editorTemplate(arch.editor);
if (editor.error) err(`editor ${editor.error}`);

const byId = new Map();
nodes.forEach((n, i) => {
  const where = `nodes[${i}]${n?.id ? ` ("${n.id}")` : ''}`;
  if (!n || typeof n !== 'object') return err(`${where} must be an object`);
  if (!isStr(n.id)) return err(`${where}.id is required`);
  if (!/^[A-Za-z0-9_.\-]+$/.test(n.id)) err(`${where}.id may only use letters, digits, "_", "-" and "."`);
  if (n.id === 'unassigned') err(`${where}.id "unassigned" is reserved`);
  if (byId.has(n.id)) err(`${where}.id duplicates an earlier node`);
  byId.set(n.id, n);
  if (!isStr(n.label)) err(`${where}.label is required`);
  if (!NODE_KINDS.includes(n.kind)) err(`${where}.kind "${n.kind}" must be one of ${NODE_KINDS.join(', ')}${didYouMean(String(n.kind), NODE_KINDS)}`);
  for (const k of ['paths', 'exclude', 'packages', 'hosts', 'tags']) if (n[k] !== undefined && !isStrArr(n[k])) err(`${where}.${k} must be an array of strings`);
  if (n.kind === 'external' && n.paths?.length) warn(`${where} is external but has paths; external nodes normally own no files`);
});
const ids = [...byId.keys()];
for (const n of nodes) {
  if (n?.parent === undefined) continue;
  if (!byId.has(n.parent)) err(`node "${n.id}".parent "${n.parent}" does not exist${didYouMean(n.parent, ids)}`);
}
const validateRuleKinds = (rule, where) => {
  if (rule.kinds !== undefined && (!isStrArr(rule.kinds) || !rule.kinds.length || rule.kinds.some((kind) => !['import', 'http'].includes(kind)))) {
    err(`${where}.kinds must be a non-empty array containing only "import" and "http"`);
  }
};
if (Array.isArray(layerRules)) {
  layerRules.forEach((rule, i) => {
    const where = `layerRules[${i}]`;
    if (!isObj(rule)) return err(`${where} must be an object`);
    if (!isStr(rule.from)) err(`${where}.from must be a node id or node kind`);
    if (!isStr(rule.to)) err(`${where}.to must be a node id or node kind`);
    if (isStr(rule.from) && !nodes.some((node) => node.id === rule.from || node.kind === rule.from)) err(`${where}.from "${rule.from}" does not match a node id or kind`);
    if (isStr(rule.to) && !nodes.some((node) => node.id === rule.to || node.kind === rule.to)) err(`${where}.to "${rule.to}" does not match a node id or kind`);
    validateRuleKinds(rule, where);
  });
} else if (!isObj(layerRules)) {
  err('layerRules must be an object with layers and rules, or an array of direct node rules');
} else {
  const rawLayers = layerRules.layers;
  if (!isObj(rawLayers) || !Object.keys(rawLayers).length) err('layerRules.layers must define at least one layer');
  const layerNames = isObj(rawLayers) ? Object.keys(rawLayers) : [];
  for (const [name, patterns] of Object.entries(isObj(rawLayers) ? rawLayers : {})) {
    const list = isStr(patterns) ? [patterns] : patterns;
    if (!isStrArr(list) || !list.length) err(`layerRules.layers.${name} must be a non-empty string or array of path patterns`);
    globsAt(isStrArr(list) ? list : [], `layerRules.layers.${name}`);
  }
  if (!Array.isArray(layerRules.rules) || !layerRules.rules.length) err('layerRules.rules must contain at least one rule');
  (Array.isArray(layerRules.rules) ? layerRules.rules : []).forEach((rule, i) => {
    const where = `layerRules.rules[${i}]`;
    if (!isObj(rule)) return err(`${where} must be an object`);
    if (!isStr(rule.from) || !layerNames.includes(rule.from)) err(`${where}.from must name a layer in layerRules.layers`);
    const hasAllow = rule.allow !== undefined, hasDisallow = rule.disallow !== undefined;
    if (hasAllow === hasDisallow) err(`${where} must contain exactly one of allow or disallow`);
    const targets = hasAllow ? rule.allow : rule.disallow;
    if (!isStrArr(targets) || targets.some((name) => !layerNames.includes(name))) err(`${where}.allow/disallow must contain only known layer names`);
    if (rule.reason !== undefined && !isStr(rule.reason)) err(`${where}.reason must be text`);
    validateRuleKinds(rule, where);
  });
}
// cycles + depth
const depthOf = new Map();
const depth = (id, seen = new Set()) => {
  if (depthOf.has(id)) return depthOf.get(id);
  if (seen.has(id)) { err(`node "${id}" is part of a parent cycle`); return 0; }
  seen.add(id);
  const n = byId.get(id);
  const d = n?.parent && byId.has(n.parent) ? depth(n.parent, seen) + 1 : 0;
  depthOf.set(id, d);
  return d;
};
ids.forEach((id) => depth(id));

// ---------- files ----------
const filesAll = scan.files;
const fileByPath = new Map(filesAll.map((f) => [f.path, f]));
const included = filesAll.filter((f) => include.includes(f.category) && !ignoreGlobs.some((g) => g.test(f.path)));
const includedSet = new Set(included.map((f) => f.path));
// what the map leaves out, by kind (and by "ignore"), so a small board doesn't look like a scan that missed things
const leftOut = notMapped(filesAll, include, filesAll.filter((f) => include.includes(f.category) && !includedSet.has(f.path)).length);

// ---------- assign files to nodes ----------
// A node's `exclude` also applies to its descendants, so "web excludes tests" holds all the way down.
const nodeWhere = (n) => `nodes[${nodes.indexOf(n)}]${n?.id ? ` ("${n.id}")` : ''}`;
const ownGlobs = new Map(nodes.filter((n) => n?.id).map((n) => [n, {
  paths: globsAt(isStrArr(n.paths) ? n.paths : [], `${nodeWhere(n)}.paths`),
  exclude: globsAt(isStrArr(n.exclude) ? n.exclude : [], `${nodeWhere(n)}.exclude`),
}]));
const inheritedExcludes = (n, seen = new Set()) => {
  if (!n || seen.has(n.id)) return [];
  seen.add(n.id);
  return [...(ownGlobs.get(n)?.exclude || []), ...(n.parent ? inheritedExcludes(byId.get(n.parent), seen) : [])];
};
const matchers = nodes.filter((n) => n?.id && isStrArr(n.paths ?? [])).map((n, order) => ({
  id: n.id, order, depth: depthOf.get(n.id) || 0,
  paths: ownGlobs.get(n).paths, exclude: inheritedExcludes(n), hits: new Array(ownGlobs.get(n).paths.length).fill(0),
}));
const owner = new Map();
let ambiguous = 0;
const ambiguousEx = [];
/** The part whose globs claim a path, and the sibling that claims it equally, if any. */
function claim(p, hit = () => {}) {
  let best = null, bestKey = null, tie = null;
  for (const m of matchers) {
    if (m.exclude.some((g) => g.test(p))) continue;
    let spec = -1;
    m.paths.forEach((g, i) => { if (g.test(p)) { hit(m, i); spec = Math.max(spec, g.specificity); } });
    if (spec < 0) continue;
    const key = [m.depth, spec];
    if (!best || key[0] > bestKey[0] || (key[0] === bestKey[0] && key[1] > bestKey[1])) { best = m; bestKey = key; tie = null; }
    else if (key[0] === bestKey[0] && key[1] === bestKey[1]) tie = m.id;
  }
  return { best, tie };
}
for (const f of included) {
  const { best, tie } = claim(f.path, (m, i) => { m.hits[i]++; });
  if (tie) { ambiguous++; if (ambiguousEx.length < 3) ambiguousEx.push(`${f.path} (${best.id} vs ${tie})`); }
  owner.set(f.path, scan.knowledge?.community?.[f.path] || (best ? best.id : 'unassigned'));
}
for (const m of matchers) m.hits.forEach((h, i) => { if (!h && m.paths[i] !== NEVER && ![...stillPlanned].some((p) => m.paths[i].test(p))) warn(`node "${m.id}" path "${m.paths[i].glob}" matches no included file`); });
if (ambiguous) warn(`${ambiguous} file(s) matched two sibling nodes equally; the first declared won. Make globs more specific or add an exclude. e.g. ${ambiguousEx.join('; ')}`);

// ---------- endpoints ----------
const resolveEndpoint = (ref, where) => {
  if (!isStr(ref)) { err(`${where} must be a node id or file path`); return null; }
  if (byId.has(ref)) return `n:${ref}`;
  const p = ref.replace(/^file:/, '');
  if (includedSet.has(p)) return `f:${p}`;
  if (fileByPath.has(p)) { err(`${where} "${ref}" is a file that is not included (category ${fileByPath.get(p).category}); point at its node instead`); return null; }
  if (stillPlanned.has(p)) { notBuiltYet++; return null; }
  err(`${where} "${ref}" is neither a node id nor a scanned file${didYouMean(ref, ids)}`);
  return null;
};

// ---------- links ----------
// externals: packages / hosts claimed by nodes
const extIds = scan.externals.map((e) => e.id);
const pkgMatchers = nodes.filter((n) => n?.id && isStrArr(n.packages) && n.packages.length).map((n) => ({ id: n.id, globs: globsAt(n.packages, `${nodeWhere(n)}.packages`, (p) => (p.includes(':') ? p : `*:${p}`)), hits: 0 }));
const hostMatchers = nodes.filter((n) => n?.id && isStrArr(n.hosts) && n.hosts.length).map((n) => ({ id: n.id, globs: globsAt(n.hosts, `${nodeWhere(n)}.hosts`, (h) => h.toLowerCase()), hits: 0 }));
/**
 * The connections among a scan's files, its endpoints and the parts. `has` holds the files on the map, `routeList` its
 * endpoints in order. Used for the map itself, and quietly (no errors, warnings or counts) for the other side of a plan.
 */
function collectLinks(src, has, routeList, { quiet = false } = {}) {
  const links = new Map(); // key -> link
  const addLink = (a, b, k, extra = {}) => {
    if (!a || !b || a === b) return;
    const key = `${a}|${b}|${k}`;
    let l = links.get(key);
    if (!l) { l = { a, b, k, w: 0 }; links.set(key, l); }
    l.w += extra.w || 1;
    if (extra.names?.length) l.names = [...new Set([...(l.names || []), ...extra.names])].slice(0, 40);
    if (extra.label) { l.labels = l.labels || []; if (!l.labels.includes(extra.label) && l.labels.length < 40) l.labels.push(extra.label); }
    if (extra.inferred) l.inferred = true;
    if (extra.desc) l.desc = extra.desc;
    if (extra.route !== undefined) { l.calls = l.calls || []; if (l.calls.length < 80) l.calls.push([extra.route, extra.callLine || 0]); }
  };
  const hit = (m) => { if (m && !quiet) m.hits++; return m; };
  const routeIdx = new Map(routeList.map((r, i) => [`${r.file}|${r.method}|${r.path}`, i]));
  for (const e of src.edges) if (has.has(e.from) && has.has(e.to)) addLink(`f:${e.from}`, `f:${e.to}`, 'import', { w: e.count || 1, names: e.names });
  for (const h of src.http) if (has.has(h.from) && has.has(h.to)) addLink(`f:${h.from}`, `f:${h.to}`, 'http', { label: `${h.method} ${h.path}`, inferred: true, route: routeIdx.get(`${h.to}|${h.method}|${h.path}`), callLine: h.line });
  for (const e of src.extEdges) {
    if (!has.has(e.from)) continue;
    const m = hit(pkgMatchers.find((pm) => pm.globs.some((g) => g.test(e.pkg))));
    if (m) addLink(`f:${e.from}`, `n:${m.id}`, 'import', { w: e.count, names: [e.pkg.split(':')[1]] });
  }
  for (const h of src.hosts) {
    if (!has.has(h.from)) continue;
    const m = hit(hostMatchers.find((hm) => hm.globs.some((g) => g.test(h.host))));
    if (m) addLink(`f:${h.from}`, `n:${m.id}`, 'http', { label: h.host, inferred: true });
  }
  // a blueprint's planned links from files to outside services and data stores (plan.json "services"/"data")
  for (const e of src.nodeLinks || []) {
    if (!has.has(e.from)) continue;
    if (!byId.has(e.to)) { if (!quiet) err(`plan.json: "${e.from}" names "${e.to}" in its ${e.kind === 'data' ? 'data' : 'services'}, which is not a node id in architecture.json${didYouMean(e.to, ids)}`); continue; }
    addLink(`f:${e.from}`, `n:${e.to}`, EDGE_KINDS.includes(e.kind) ? e.kind : 'call', { label: e.label });
  }
  archEdges.forEach((e, i) => {
    const where = `edges[${i}]`;
    if (!quiet && !EDGE_KINDS.includes(e?.kind)) err(`${where}.kind "${e?.kind}" must be one of ${EDGE_KINDS.join(', ')}${didYouMean(String(e?.kind), EDGE_KINDS)}`);
    const at = (ref, field) => (quiet ? quietRef(ref, has) : resolveEndpoint(ref, `${where}.${field}`));
    const a = at(e?.from, 'from'), b = at(e?.to, 'to');
    if (a && b && EDGE_KINDS.includes(e.kind)) addLink(a, b, e.kind, { label: e.label, desc: e.description, w: 1 });
  });
  return links;
}
/** A reference in architecture.json as an id, or null: no error when it isn't there. */
const quietRef = (ref, has) => { if (!isStr(ref)) return null; if (byId.has(ref)) return `n:${ref}`; const p = ref.replace(/^file:/, ''); return has.has(p) ? `f:${p}` : null; };
const routesIn = scan.routes.filter((r) => includedSet.has(r.file));
const links = collectLinks(scan, includedSet, routesIn);
for (const pm of pkgMatchers) if (!pm.hits) warn(`node "${pm.id}" packages match nothing imported. Known: ${extIds.slice(0, 8).join(', ')}…`);
for (const hm of hostMatchers) if (!hm.hits) warn(`node "${hm.id}" hosts match no host called from code`);

// ---------- flows + annotations ----------
const outFlows = [];
flows.forEach((fl, i) => {
  const where = `flows[${i}]`;
  if (!isStr(fl?.id) || !isStr(fl?.title)) err(`${where} needs id and title`);
  if (!Array.isArray(fl?.steps) || fl.steps.length < 2) { err(`${where}.steps needs at least 2 steps`); return; }
  const steps = fl.steps.map((s, j) => ({ ref: resolveEndpoint(s?.node, `${where}.steps[${j}].node`), note: s?.note || '' })).filter((s) => s.ref);
  if (steps.length >= 2) outFlows.push({ id: fl.id, title: fl.title, description: fl.description || '', steps });
});
// Flows people requested from the map (saved by serve.mjs). Steps use stable refs —
// "route:METHOD /path" and "sym:<file>#<name>" — so they survive rebuilds; stale steps are dropped.
const customFile = path.join(outDir, 'custom-flows.json');
if (fs.existsSync(customFile)) {
  let custom = [];
  try { custom = readJsonFile(customFile).flows || []; } catch (e) { warn(`custom-flows.json is not valid JSON: ${e.message}`); }
  const routeAt = new Map(routesIn.map((r, i) => [routeKey(r), i]));
  const resolveStep = (ref) => {
    if (typeof ref !== 'string') return null;
    if (ref.startsWith('route:')) { const i = routeAt.get(ref.slice(6)); return i == null ? null : `r:${i}`; }
    if (ref.startsWith('sym:')) {
      const [p, name] = [ref.slice(4, ref.lastIndexOf('#')), ref.slice(ref.lastIndexOf('#') + 1)];
      const i = (fileByPath.get(p)?.symbols || []).findIndex((s) => s.name === name);
      return includedSet.has(p) && i >= 0 ? `s:${p}#${i}` : null;
    }
    if (ref.startsWith('n:')) return byId.has(ref.slice(2)) ? ref : null;
    if (ref.startsWith('f:')) return includedSet.has(ref.slice(2)) ? ref : null;
    return null;
  };
  let dropped = 0;
  custom.forEach((fl, i) => { scrubFields(fl, ['title', 'description'], 'custom-flows.json', `flows[${i}]`); if (Array.isArray(fl?.steps)) fl.steps.forEach((s, j) => scrubFields(s, ['note'], 'custom-flows.json', `flows[${i}].steps[${j}]`)); });
  for (const fl of custom) {
    const steps = (fl.steps || []).map((s) => ({ ref: resolveStep(s.ref), note: s.note || '' })).filter((s) => s.ref);
    dropped += (fl.steps || []).length - steps.length;
    if (steps.length >= 2 && isStr(fl.id) && !outFlows.some((x) => x.id === fl.id)) outFlows.push({ id: fl.id, title: fl.title || 'Flow', description: fl.description || '', steps, custom: true });
  }
  if (dropped) warn(`${dropped} step(s) in custom-flows.json point at code that no longer exists and were left out.`);
}
// "Start here" tour: 3-8 narrated stops (node id or file path), written by Claude in architecture.json
const outTour = [];
if (arch.tour !== undefined) {
  if (!Array.isArray(arch.tour)) err('tour must be an array of { node, title, note }');
  else arch.tour.forEach((s, i) => {
    const ref = resolveEndpoint(s?.node, `tour[${i}].node`);
    if (ref) outTour.push({ ref, title: isStr(s.title) ? s.title : '', note: isStr(s.note) ? s.note : '' });
  });
}
// business domains: capabilities, each with ordered flows whose steps point at a part, a file or an endpoint
const outDomains = [];
if (arch.domains !== undefined) {
  if (!Array.isArray(arch.domains)) err('domains must be an array of { id, title, flows }');
  else {
    const routeAt = new Map(routesIn.map((r, i) => [routeKey(r), i]));
    const resolveStepRef = (ref, where) => {
      if (!isStr(ref) || !ref.startsWith('route:')) return resolveEndpoint(ref, where);
      const i = routeAt.get(ref.slice(6));
      if (i == null && stillPlannedRoutes.has(ref.slice(6))) { notBuiltYet++; return null; }
      if (i == null) { err(`${where} "${ref}" is not an endpoint the scan found (write it as "route:GET /api/orders")`); return null; }
      return `r:${i}`;
    };
    const seen = new Set();
    arch.domains.forEach((d, i) => {
      const where = `domains[${i}]`;
      if (!isObj(d)) return err(`${where} must be an object`);
      if (!isStr(d.id)) err(`${where}.id is required`);
      else if (seen.has(d.id)) err(`${where}.id "${d.id}" duplicates an earlier domain`);
      seen.add(d.id);
      if (!isStr(d.title)) err(`${where}.title is required`);
      if (!Array.isArray(d.flows) || !d.flows.length) return err(`${where}.flows needs at least 1 flow`);
      const domainFlows = [];
      d.flows.forEach((f, j) => {
        const at = `${where}.flows[${j}]`;
        if (!isObj(f) || !isStr(f.title)) return err(`${at}.title is required`);
        if (!Array.isArray(f.steps) || !f.steps.length) return err(`${at}.steps needs at least 1 step`);
        const steps = f.steps.map((s, k) => ({ ref: resolveStepRef(s?.node, `${at}.steps[${k}].node`), title: isStr(s?.title) ? s.title : '', note: isStr(s?.note) ? s.note : '' })).filter((s) => s.ref);
        if (steps.length) domainFlows.push({ title: f.title, description: isStr(f.description) ? f.description : '', steps });
      });
      if (domainFlows.length) outDomains.push({ id: String(d.id), title: d.title, description: isStr(d.description) ? d.description : '', flows: domainFlows });
    });
  }
}
if (notBuiltYet) warn(`${notBuiltYet} step(s) or edge(s) in architecture.json point at planned files or endpoints that aren't built yet and were left out. They come back once the code exists.`);
// "Recent work": what Claude just changed, per task, framed against what the user asked for
// (floorplan/recent-work.json, rewritten on every make/update). Stale refs are warnings, never errors.
let outRecent = null;
const recentFile = path.join(outDir, 'recent-work.json');
if (fs.existsSync(recentFile)) {
  let rw = null;
  try { rw = readJsonFile(recentFile); } catch (e) { warn(`recent-work.json is not valid JSON: ${e.message}`); }
  const routeIdx = new Map(routesIn.map((r, i) => [routeKey(r), i]));
  const resolveRecent = (ref) => {
    if (!isStr(ref)) return null;
    const s = ref.trim().replace(/^\.\//, '').replace(/^(route:|file:)/, '');
    if (/^n:/.test(s)) return byId.has(s.slice(2)) ? s : null;
    if (/^f:/.test(s)) return includedSet.has(s.slice(2)) ? s : null;
    if (byId.has(s)) return 'n:' + s;
    if (includedSet.has(s)) return 'f:' + s;
    const m = /^([A-Za-z]+)\s+(\/\S*)$/.exec(s);
    if (m && routeIdx.has(`${m[1].toUpperCase()} ${m[2]}`)) return `r:${routeIdx.get(`${m[1].toUpperCase()} ${m[2]}`)}`;
    return null;
  };
  if (rw && !Array.isArray(rw.tasks)) warn('recent-work.json needs a "tasks" array (an empty one clears the highlights)');
  else if (rw) {
    const tasks = [], items = [], missing = [];
    rw.tasks.forEach((t, ti) => {
      scrubFields(t, ['title', 'request', 'summary', 'status'], 'recent-work.json', `tasks[${ti}]`);
      if (Array.isArray(t?.items)) t.items.forEach((it, ii) => scrubFields(it, ['note'], 'recent-work.json', `tasks[${ti}].items[${ii}]`));
      if (!isStr(t?.title)) return warn(`recent-work.json tasks[${ti}] needs a title`);
      tasks.push({ title: t.title, request: isStr(t.request) ? t.request : '', summary: isStr(t.summary) ? t.summary : '', ...(isStr(t.status) ? { status: t.status } : {}) });
      for (const it of Array.isArray(t.items) ? t.items : []) {
        const id = resolveRecent(it?.ref);
        if (!id) { missing.push(it?.ref); continue; }
        items.push({ id, task: tasks.length - 1, change: it.change === 'new' ? 'new' : 'changed', note: isStr(it.note) ? it.note : '' });
      }
    });
    if (missing.length) warn(`recent-work.json: ${missing.length} ref(s) aren't on the map and were left out (use a file path, a node id or "METHOD /path"): ${missing.slice(0, 5).map(String).join(', ')}${missing.length > 5 ? '…' : ''}`);
    outRecent = { updatedAt: isStr(rw.updatedAt) ? rw.updatedAt : fs.statSync(recentFile).mtime.toISOString(), tasks, items };
  }
}
const notes = new Map();
annotations.forEach((a, i) => {
  if (!isStr(a?.path) || !isStr(a?.note)) return err(`annotations[${i}] needs path and note`);
  if (!includedSet.has(a.path)) return err(`annotations[${i}].path "${a.path}" is not an included file`);
  notes.set(a.path, { note: a.note, tags: isStrArr(a.tags) ? a.tags : undefined });
});
for (const ep of arch.project?.entrypoints || []) if (!includedSet.has(ep)) warn(`project.entrypoints "${ep}" is not an included file`);

// ---------- names + descriptions (floorplan/descriptions/*.json) ----------
const descDir = path.join(outDir, 'descriptions');
const fileDesc = new Map(), routeDesc = new Map();
const seenFileDesc = new Map(), seenRouteDesc = new Map();
function checkDescriptionOwner(seen, kind, key, name) {
  const previous = seen.get(key);
  if (previous) warn(`Duplicate ${kind} description for ${JSON.stringify(key)} in descriptions/${previous} and descriptions/${name}.`);
  seen.set(key, name);
}
const routeKeys = new Set(routesIn.map(routeKey));
let staleFiles = 0, staleRoutes = 0;
const staleEx = [];
if (fs.existsSync(descDir)) {
  for (const name of fs.readdirSync(descDir).filter((n) => n.endsWith('.json')).sort()) {
    let d;
    try { d = readJsonFile(path.join(descDir, name)); } catch (e) { err(`descriptions/${name} is not valid JSON: ${e.message}`); continue; }
    // a file that holds something else (null, a list, text), or whose files or routes hold the wrong kind of thing, is named and left out;
    // files or routes left empty (missing or null) is fine
    if (!isObj(d)) { err(`descriptions/${name} must be an object like { "files": { … }, "routes": { … } }, not ${kindOf(d)}`); continue; }
    const wrong = ['files', 'routes'].filter((k) => d[k] != null && !isObj(d[k]));
    for (const k of wrong) err(`descriptions/${name}: "${k}" must be an object, not ${kindOf(d[k])}`);
    if (wrong.length) continue;
    for (const [p, v] of Object.entries(d.files || {})) {
      if (args.check) checkDescriptionOwner(seenFileDesc, 'file', p, name);
      if (!v || typeof v !== 'object') { err(`descriptions/${name}: files["${p}"] must be { name, description }`); continue; }
      if (!includedSet.has(p)) { staleFiles++; if (staleEx.length < 3) staleEx.push(p); continue; }
      scrubFields(v, ['name', 'description', 'review'], `descriptions/${name}`, `files[${JSON.stringify(p)}]`);
      fileDesc.set(p, { name: isStr(v.name) ? v.name.trim() : null, d: isStr(v.description) ? v.description.trim() : null, review: isStr(v.review) ? v.review : null });
    }
    for (const [k, v] of Object.entries(d.routes || {})) {
      if (args.check) checkDescriptionOwner(seenRouteDesc, 'route', k, name);
      if (!v || typeof v !== 'object') { err(`descriptions/${name}: routes["${k}"] must be { name, description }`); continue; }
      if (!routeKeys.has(k)) { staleRoutes++; continue; }
      scrubFields(v, ['name', 'description', 'review'], `descriptions/${name}`, `routes[${JSON.stringify(k)}]`);
      routeDesc.set(k, { name: isStr(v.name) ? v.name.trim() : null, d: isStr(v.description) ? v.description.trim() : null, review: isStr(v.review) ? v.review : null });
    }
  }
}
if (staleFiles) warn(`${staleFiles} described file(s) no longer exist or aren't included (e.g. ${staleEx.join(', ')}). Remove them from descriptions/.`);
if (staleRoutes) warn(`${staleRoutes} described route(s) no longer match a route in the scan; remove or re-key them.`);

// ---------- stats ----------
const unassigned = included.filter((f) => owner.get(f.path) === 'unassigned');
const stats = new Map([...ids, 'unassigned'].map((id) => [id, { files: 0, loc: 0, langs: {}, repos: new Set() }]));
for (const f of included) {
  let id = owner.get(f.path);
  while (id) {
    const s = stats.get(id);
    s.files++; s.loc += f.loc; s.langs[f.lang || f.category] = (s.langs[f.lang || f.category] || 0) + f.loc;
    if (f.repo !== null) s.repos.add(f.repo);
    id = id === 'unassigned' ? null : byId.get(id)?.parent;
  }
}

// ---------- plain language (maps for everyone) ----------
// Developer words in a part's label or summary, from the one list in lib/names.mjs. Only ever a warning:
// whoever writes architecture.json can reword them, and a driver following workflow.json hands them back once.
const plainItems = [];
if (audience === 'everyone' && lang === 'en') { // the word list is English
  for (const n of nodes) {
    if (!n?.id) continue;
    const found = ['label', 'summary'].flatMap((field) => jargonIn(n[field], { frameworks: n.kind !== 'external', screens: ['ui', 'feature'].includes(n.kind) }).map((j) => ({ node: n.id, field, ...j })));
    if (!found.length) continue;
    plainItems.push(...found);
    warn(`plain language: node "${n.id}" uses developer words: ${found.map((f) => `"${f.term}" in its ${f.field} (${f.say})`).join('; ')}. This map is for everyone, so reword them ("Jargon → plain" in references/writing-descriptions.md).`);
  }
}
const plainLanguage = { checked: audience === 'everyone' && lang === 'en', count: new Set(plainItems.map((i) => i.node)).size, items: plainItems };

// ---------- parts that hold many files in folders of their own ----------
// A part with no smaller parts and far more files than the 3-12 a card should show, when those files sit in
// several folders that could each be a part (components/items/, components/admin/…). A gentle warning only.
const PART_FILES = 24, FOLDER_FILES = 3;
const hasChildren = new Set(nodes.filter((n) => n?.parent).map((n) => n.parent));
const partsToSplit = [];
for (const n of nodes) {
  if (!n?.id || hasChildren.has(n.id) || ['external', 'test', 'data'].includes(n.kind)) continue;
  const mine = included.filter((f) => owner.get(f.path) === n.id).map((f) => f.path.split('/').slice(0, -1));
  if (mine.length <= PART_FILES) continue;
  let common = mine[0];
  for (const d of mine) { let i = 0; while (i < common.length && i < d.length && common[i] === d[i]) i++; common = common.slice(0, i); }
  const folders = new Map();
  for (const d of mine) if (d.length > common.length) { const k = d.slice(0, common.length + 1).join('/'); folders.set(k, (folders.get(k) || 0) + 1); }
  const big = [...folders.entries()].filter(([, c]) => c >= FOLDER_FILES).sort((a, b) => b[1] - a[1]);
  if (big.length < 2 || big.reduce((s, [, c]) => s + c, 0) < mine.length / 2) continue;
  partsToSplit.push({ id: n.id, files: mine.length, folders: big.map(([dir, files]) => ({ dir, files })) });
  warn(`node "${n.id}" holds ${mine.length} files and no smaller parts, and they sit in folders that could each be one: ${big.slice(0, 6).map(([d, c]) => `${d}/ (${c})`).join(', ')}${big.length > 6 ? '…' : ''}. Consider children by feature area ("Second level" in references/choosing-boundaries.md).`);
}

// secrets hidden from the map: first among the warnings, by file, naming each field but never the value
let warnedSecrets = 0;
function secretWarnings() {
  const byFile = new Map();
  for (const { file, field } of hiddenSecrets.slice(warnedSecrets)) byFile.set(file, [...(byFile.get(file) || []), field]);
  warnedSecrets = hiddenSecrets.length;
  return [...byFile].map(([file, fields]) => `secret-looking text in ${file} (${fields.slice(0, 5).join(', ')}${fields.length > 5 ? ` and ${fields.length - 5} more` : ''}) is shown on the map as «hidden». The value isn't repeated here; take it out of that file and name the secret instead (e.g. "the Stripe key in .env").`);
}
warnings.unshift(...secretWarnings());

// ---------- report ----------
const pct = included.length ? (unassigned.length / included.length) * 100 : 0;
const report = [];
if (errors.length) {
  report.push(`✗ ${errors.length} error(s) in ${path.relative(root, archFile)}${scan.blueprint ? ' or plan.json' : ''}:`);
  for (const e of errors) report.push(`  - ${e}`);
}
if (warnings.length) {
  report.push(`! ${warnings.length} warning(s):`);
  for (const w of warnings.slice(0, 40)) report.push(`  - ${w}`);
}
report.push('');
report.push(`ASSIGNMENT  ${included.length} files (${include.join('+')}), ${unassigned.length} unassigned (${pct.toFixed(1)}%)`);
for (const n of nodes.filter((n) => n?.id && !n.parent)) {
  const s = stats.get(n.id);
  report.push(`  ${n.id.padEnd(28)} ${String(s.files).padStart(5)} files ${scan.blueprint ? '' : `${fmtNum(s.loc).padStart(6)} loc  `}[${n.kind}]`);
}
const unassignedDirs = new Map();
for (const f of unassigned) { const d = f.path.split('/').slice(0, -1).join('/') || '.'; unassignedDirs.set(d, (unassignedDirs.get(d) || 0) + 1); }
const unassignedByDir = [...unassignedDirs.entries()].sort((a, b) => b[1] - a[1]);
if (unassigned.length) {
  report.push(`  unassigned, by directory:`);
  for (const [d, c] of unassignedByDir.slice(0, 15)) report.push(`    ${String(c).padStart(4)}  ${d}/`);
}
const byKind = {};
for (const l of links.values()) byKind[l.k] = (byKind[l.k] || 0) + 1;
if (leftOut.line) report.push(leftOut.line);
report.push(`LINKS  ${[...links.values()].length} (${Object.entries(byKind).map(([k, v]) => `${k} ${v}`).join(', ')})`);
const describedFiles = included.filter((f) => fileDesc.get(f.path)?.d || f.desc).length;
const describedRoutes = routesIn.filter((r) => routeDesc.get(routeKey(r))?.d || r.desc).length;
const noSummary = nodes.filter((n) => n?.id && !isStr(n.summary)).map((n) => n.id);
const reviewCount = [...fileDesc.values(), ...routeDesc.values()].filter((d) => d.review).length;
report.push(`DESCRIPTIONS  files ${describedFiles}/${included.length} · routes ${describedRoutes}/${routesIn.length} · modules ${nodes.length - noSummary.length}/${nodes.length}${reviewCount ? ` · ${reviewCount} need review (code changed)` : ''}`);
if (noSummary.length) report.push(`  modules without a summary: ${noSummary.slice(0, 12).join(', ')}${noSummary.length > 12 ? '…' : ''}`);
if (describedFiles < included.length || describedRoutes < routesIn.length || reviewCount) report.push(`  Run describe.mjs to get worksheets for the ${included.length - describedFiles} file(s) and ${routesIn.length - describedRoutes} route(s) still missing descriptions.`);

// --json: the same facts as the report, as data a program can rely on (documented in docs/unattended.md)
const relPath = (f) => toPosix(path.relative(root, f));
const result = (extra) => ({
  schema: 'floorplan/build-result@1',
  ok: !errors.length,
  check: !!args.check,
  errors, warnings,
  agent, audience, blueprint: !!scan.blueprint, unattended,
  files: { total: included.length, unassigned: unassigned.length, unassignedPercent: Number(pct.toFixed(1)), include },
  // files of the kinds "include" leaves out, by kind, and how many of the included kinds "ignore" leaves out
  notMapped: { byCategory: leftOut.byCategory, ignored: leftOut.ignored },
  unassignedByDirectory: unassignedByDir.map(([dir, files]) => ({ dir, files })),
  nodes: nodes.filter((n) => n?.id && !n.parent && stats.has(n.id)).map((n) => ({ id: n.id, kind: n.kind, files: stats.get(n.id).files, loc: stats.get(n.id).loc })),
  links: { total: links.size, byKind },
  descriptions: {
    files: { described: describedFiles, total: included.length },
    routes: { described: describedRoutes, total: routesIn.length },
    modules: { withSummary: nodes.length - noSummary.length, total: nodes.length, missing: noSummary },
    review: reviewCount,
    complete: describedFiles === included.length && describedRoutes === routesIn.length && !reviewCount,
  },
  // developer words in node labels and summaries on a map for everyone (also in warnings[]); never an error
  plainLanguage,
  // fields where secret-looking text was masked before it reached the map (also in warnings[]); never the values
  secretsHidden: hiddenSecrets,
  // parts with many files in folders that could each be a part (also in warnings[])
  partsToSplit,
  ...extra,
});
if (errors.length) {
  if (args.json) await printJson(result({ wrote: [], report: `${report.join('\n')}\n\nFix the errors above and run build again.` }), 1);
  console.log(report.join('\n')); console.log('\nFix the errors above and run build again.'); process.exit(1);
}
if (args.check) {
  if (args.json) await printJson(result({ wrote: [], report: report.join('\n') }), 0);
  console.log(report.join('\n')); process.exit(0);
}

// ---------- write graph.json + index.html ----------
// patterns for Learn's callouts, as [id, line]: from the file's own lines, plus schedules the scan already knows
function conceptsOf(f) {
  if (scan.blueprint || scan.knowledge) return {};
  const found = new Map();
  for (const x of Array.isArray(f.concepts) ? f.concepts : []) if (CONCEPT_IDS.includes(x?.c) && Number.isInteger(x.l)) found.set(x.c, x.l);
  const timed = (f.triggers || []).find((t) => /schedul|cron/i.test(String(t.on)));
  if (timed && !found.has('scheduled') && Number.isInteger(timed.line)) found.set('scheduled', timed.line);
  return found.size ? { cc: [...found] } : {};
}
const graph = {
  schema: 'floorplan/graph@1',
  meta: {
    generatedAt: new Date().toISOString(), scanAt: scan.generatedAt, rootName: scan.rootName, root: scan.root,
    audience, agent,
    ...(editor.template ? { editor: editor.template } : {}),
    ...(scan.knowledge ? { knowledge: { pages: scan.knowledge.pages, links: scan.knowledge.links, omitted: scan.knowledge.omitted || 0 } } : {}),
    ...(scan.blueprint ? { blueprint: { source: scan.blueprint.source, stack: scan.blueprint.stack, assumptions: scan.blueprint.assumptions } } : {}),
    repos: scan.repos.map(({ path: p, name, branch, head, remote }) => ({ path: p, name, branch, head, remote })),
    counts: { files: included.length, loc: included.reduce((s, f) => s + f.loc, 0), unassigned: unassigned.length },
  },
  project: arch.project,
  nodes: [
    ...nodes.map((n) => ({
      id: n.id, parent: n.parent || null, label: n.label, kind: n.kind, summary: n.summary || '', details: n.details || '',
      tags: n.tags || [], paths: n.paths || [], packages: n.packages || [], hosts: n.hosts || [],
      stats: { ...stats.get(n.id), repos: [...stats.get(n.id).repos] },
    })),
    ...(unassigned.length ? [{ id: 'unassigned', parent: null, label: 'Unassigned', kind: 'misc', summary: 'Files no node claims. Add globs in architecture.json to place them.', details: '', tags: [], paths: [], packages: [], hosts: [], stats: { ...stats.get('unassigned'), repos: [...stats.get('unassigned').repos] } }] : []),
  ],
  files: included.map((f) => {
    const d = fileDesc.get(f.path);
    return {
      p: f.path, n: owner.get(f.path), r: f.repo, l: f.lang || f.category, loc: f.loc,
      name: d?.name || f.name || fallbackFileName(f.path), d: d?.d || f.desc || f.doc || '', ...(d?.d || f.desc ? {} : { auto: true }),
      ...(f.doc ? { doc: f.doc } : {}),
      ...(f.tooLarge ? { tooLarge: true } : {}),
      ...conceptsOf(f),
      ...(d?.review ? { review: d.review } : {}),
      ...(f.h ? { h: f.h, sig: f.sig, ...(f.sk ? { sk: f.sk } : {}) } : {}),
      ...(f.symbols ? { s: f.symbols.map((s) => [s.name, s.kind, s.line, s.default ? 1 : 0, s.doc || '']) } : {}),
      ...(notes.has(f.path) ? notes.get(f.path) : {}),
    };
  }),
  routes: routesIn.map((r) => {
    const d = routeDesc.get(routeKey(r));
    return { f: r.file, m: r.method, p: r.path, l: r.line, h: r.handler || null, name: d?.name || r.name || fallbackRouteName(r), d: d?.d || r.desc || r.doc || '', ...(d?.d || r.desc ? {} : { auto: true }), ...(d?.review ? { review: d.review } : {}), ...(r.doc ? { doc: r.doc } : {}), ...(r.access ? { access: r.access } : {}), ...(r.who ? { who: r.who } : {}), ...(r.publicBecause ? { publicBecause: r.publicBecause } : {}) };
  }),
  links: [...links.values()],
  flows: outFlows,
  tour: outTour,
  ...(outRecent?.items.length ? { recent: outRecent } : {}),
};
if (outDomains.length) graph.domains = outDomains;
// the fingerprints of the mapped files (lib/fingerprint.mjs): each with the node that owns its file
if (scan.fingerprints) graph.fingerprints = fingerprintEntries(scan.fingerprints, included, owner);
// the tables the mapped files declare, for the ERD (lib/diagram-erd.mjs)
if (scan.dataModel) try { graph.dataModel = buildDataModel(included); } catch (e) { warn(`reading the database tables failed: ${e.message}`); }
// an English map carries none of this; any other carries its labels, so a shared copy speaks it too
if (lang !== 'en') Object.assign(graph.meta, { language: lang, labels: LABELS[lang] });
// no tour written for this map: one is worked out from how its parts depend on each other (never saved to architecture.json)
if (outTour.length < 2) {
  const autoTour = buildAutoTour(graph, translator(lang));
  if (autoTour.length >= 2) graph.autoTour = autoTour;
}
// extension hooks, computed from the finished graph plus the raw scan
// a blueprint has no code to check, so its Health is a design review of the plan (computed after screens)
if (!scan.blueprint && !scan.knowledge) try { graph.health = buildHealth({ graph, scan, arch, root }); } catch (e) { warn(`health check failed: ${e.message}`); graph.health = { issues: [] }; }
try { graph.screens = buildScreens({ graph, scan, arch, root }); } catch (e) { warn(`screen detection failed: ${e.message}`); graph.screens = []; }
if (scan.knowledge) try { graph.health = buildKnowledgeHealth({ graph, kb }); } catch (e) { warn(`wiki check failed: ${e.message}`); graph.health = { issues: [] }; }
if (scan.blueprint) try { graph.health = buildPlanHealth({ graph, scan }); } catch (e) { warn(`design review failed: ${e.message}`); graph.health = { issues: [] }; }
if (!scan.blueprint && !scan.knowledge) {
  graph.health ||= { summary: { high: 0, medium: 0, low: 0 }, issues: [] };
  graph.health.architecture = analyzeArchitecture(graph, scan, { ...arch, layerRules });
}
let diffOverlay = null;
if (args.diff) {
  try {
    const base = args.base === undefined ? null : args.base;
    diffOverlay = buildDiffOverlay(graph, collectChangedFiles(root, graph.meta.repos, base), base);
    graph.diffOverlay = diffOverlay;
  } catch (e) { await fail(`diff analysis failed: ${e.message}`); }
}
// issues people marked "not a problem" on the map (saved by serve.mjs) stay listed, set apart, and leave the counts
const dismissedFile = path.join(outDir, 'health-dismissed.json');
if (graph.health?.issues && fs.existsSync(dismissedFile)) {
  try { const list = readJsonFile(dismissedFile).dismissed;
    if (Array.isArray(list)) list.forEach((d, i) => scrubFields(d, ['reason'], 'health-dismissed.json', `dismissed[${i}]`));
    graph.health = withDismissed(graph.health, list);
    for (const w of secretWarnings()) { warn(w); report.push(`! ${w}`); } } catch (e) { warn(`health-dismissed.json is not valid JSON: ${e.message}`); }
}
// the plan and the code as two sides of one map, after Health so an endpoint it found open can be held against the plan
if (otherSide) try { graph.gap = twoSides(); } catch (e) { warn(`comparing the plan with the code failed: ${e.message}`); }
function twoSides() {
  const side = scan.blueprint ? 'plan' : 'code', plan = scan.blueprint ? scan : otherSide, code = scan.blueprint ? otherSide : scan;
  const onMap = (f) => include.includes(f.category) && !ignoreGlobs.some((g) => g.test(f.path));
  const partOf = (p) => owner.get(p) || claim(p).best?.id || 'unassigned';
  // the other side as a graph of its own, read the way the map's own side is
  const otherFiles = otherSide.files.filter(onMap), has = new Set(otherFiles.map((f) => f.path));
  const otherRoutes = otherSide.routes.filter((r) => has.has(r.file));
  if (scan.blueprint) for (const f of otherFiles) { scrubFields(f, ['doc'], f.path, 'comment'); for (const s of f.symbols || []) scrubFields(s, ['doc'], f.path, s.name); }
  const other = {
    meta: graph.meta, project: graph.project, nodes: graph.nodes, flows: [],
    files: otherFiles.map((f) => ({ p: f.path, n: partOf(f.path), r: f.repo, l: f.lang || f.category, loc: f.loc, name: f.name || fallbackFileName(f.path), d: f.desc || f.doc || '', ...(f.symbols ? { s: f.symbols.map((s) => [s.name, s.kind, s.line, s.default ? 1 : 0, s.doc || '']) } : {}) })),
    routes: otherRoutes.map((r) => ({ f: r.file, m: r.method, p: r.path, l: r.line, h: r.handler || null, name: r.name || fallbackRouteName(r), d: r.desc || r.doc || '', ...(r.access ? { access: r.access } : {}), ...(r.who ? { who: r.who } : {}), ...(r.publicBecause ? { publicBecause: r.publicBecause } : {}) })),
    links: [...collectLinks(otherSide, has, otherRoutes, { quiet: true }).values()],
  };
  try { other.screens = buildScreens({ graph: other, scan: otherSide, arch, root }); } catch (e) { warn(`screen detection failed for the ${scan.blueprint ? 'code' : 'plan'}: ${e.message}`); other.screens = []; }
  // endpoints Health found open in the code, whichever side the map is drawn from
  const open = new Set(), codeGraph = scan.blueprint ? other : graph;
  let health = graph.health;
  if (scan.blueprint) try { health = buildHealth({ graph: other, scan: otherSide, arch, root }); } catch (e) { warn(`checking the code's endpoints failed: ${e.message}`); health = null; }
  for (const i of health?.issues || []) {
    // a check of the project's own that Health only doesn't recognise (custom-guard) isn't an open endpoint
    if (i.kind !== 'unprotected-endpoint' || /^custom-guard:/.test(i.id) || dismissalFor(i, scan.blueprint ? [] : health.dismissed)) continue;
    for (const ref of i.items || []) if (ref.startsWith('r:')) { const r = codeGraph.routes[+ref.slice(2)]; if (r) open.add(`${r.m} ${r.p}`); }
  }
  const { gap, placeOf, pairOf } = comparePlan({ plan, code, side, ownerOf: partOf, isCode: onMap, open });
  // a card reads the same in both lenses: the code's side borrows the plan's words where it has none of its own
  if (scan.blueprint) {
    const planned = new Map(graph.files.map((f) => [f.p, f]));
    for (const [p, at] of placeOf) { const f = other.files.find((x) => x.p === at), o = planned.get(p); if (f && o) Object.assign(f, { name: o.name, d: o.d }); }
    for (const [e, c] of pairOf) { const r = other.routes.find((x) => x.f === c.file && x.m === c.method && x.p === c.path); if (r) Object.assign(r, { name: e.name || r.name, d: e.desc || r.d }); }
  }
  if (!scan.blueprint) gap.plan = { source: plan.blueprint.source, stack: plan.blueprint.stack, assumptions: plan.blueprint.assumptions };
  gap.other = joinSides({ gap, placeOf, pairOf, host: graph, other, side });
  // files on the other side that no part claims need somewhere to stand; the map's own parts stay as they are
  if (other.files.some((f) => f.n === 'unassigned') && !graph.nodes.some((n) => n.id === 'unassigned')) gap.nodes = [{ id: 'unassigned', parent: null, label: 'Unassigned', kind: 'misc', summary: `Files in the ${scan.blueprint ? 'code' : 'plan'} that no part claims. Add globs in architecture.json to place them.`, details: '', tags: [], paths: [], packages: [], hosts: [], stats: { files: 0, loc: 0, langs: {}, repos: [] } }];
  // flows and the tour written for the plan, whole: on the map, a step not built yet has a card to stand on
  if (!scan.blueprint) {
    const cards = new Set([...graph.files.map((f) => f.p), ...gap.other.files.map((f) => f.p)]);
    const at = (ref) => quietRef(isStr(ref) && placeOf.has(ref) && cards.has(placeOf.get(ref)) ? placeOf.get(ref) : ref, cards);
    const whole = (steps) => steps.map((s) => ({ ...s, ref: at(s?.node) })).filter((s) => s.ref);
    gap.flows = flows.map((fl) => ({ id: fl.id, title: fl.title, description: fl.description || '', steps: whole(fl.steps).map((s) => ({ ref: s.ref, note: s.note || '' })) })).filter((fl) => fl.steps.length >= 2);
    if (Array.isArray(arch.tour)) gap.tour = whole(arch.tour).map((s) => ({ ref: s.ref, title: isStr(s.title) ? s.title : '', note: isStr(s.note) ? s.note : '' }));
  }
  return gap;
}
fs.mkdirSync(outDir, { recursive: true });
const trackedWarning = keepOutOfGit(outDir);
const configWritten = language.save();
// Everything below is collected first, then written together (lib/atomic-write.mjs), so a failure leaves the last good map.
// The graph must satisfy its own contract (lib/graph-check.mjs) before any file is touched.
let graphProblems = checkGraph(graph);
// the comparison is an extra: if it doesn't add up, the map is written without it
if (graph.gap && graphProblems.length) {
  const { gap, ...own } = graph, without = checkGraph(own);
  if (without.length < graphProblems.length) { delete graph.gap; const text = `the plan and the code couldn't be set side by side, so the map leaves the comparison out: ${graphProblems.find((p) => !without.includes(p))}`; warn(text); report.push(`! ${text}`); }
  graphProblems = without;
}
if (graphProblems.length) {
  const lines = [`✗ graph.json failed its contract check; the last good map is left as it was:`, ...graphProblems.slice(0, 20).map((p) => `  - ${p}`)];
  if (graphProblems.length > 20) lines.push(`  … and ${graphProblems.length - 20} more`);
  if (args.json) await printJson(stopped(lines.join('\n')), 1);
  console.error(lines.join('\n')); process.exit(1);
}
const outputs = new Map();
const put = (name, data) => outputs.set(path.join(outDir, name), data);
put('graph.json', JSON.stringify(graph, null, 0));
if (diffOverlay) put('diff-overlay.json', JSON.stringify(diffOverlay, null, 0));

const template = fs.readFileSync(path.join(SKILL_DIR, 'assets', 'viewer.html'), 'utf8');
// The layout engine (elkjs 0.9.3) and fonts (Inter, JetBrains Mono) are bundled in assets/vendor/ and
// inlined, so the map makes no outside requests and works offline.
const vendor = path.join(SKILL_DIR, 'assets', 'vendor');
const elkTag = `<script>${scriptCode(fs.readFileSync(path.join(vendor, 'elk.bundled.js'), 'utf8'))}</script>`;
const FONT_RANGES = {
  latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  'latin-ext': 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
};
const fontCss = [['Inter', 'inter'], ['JetBrains Mono', 'jetbrains-mono']].flatMap(([family, file]) => Object.entries(FONT_RANGES).map(([subset, range]) =>
  `@font-face{font-family:"${family}";font-style:normal;font-display:swap;font-weight:100 900;unicode-range:${range};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(vendor, 'fonts', `${file}-${subset}-wght-normal.woff2`)).toString('base64')}) format("woff2")}`)).join('\n');
const graphQuery = fs.readFileSync(path.join(SKILL_DIR, 'assets', 'graph-query.js'), 'utf8');
// Code goes in through scriptCode and the map's data through scriptJson (assets/page-safety.mjs), and the data
// goes in last, so nothing in it can be taken for one of the page's own placeholders.
const page = (g) => template
  .replace('<html lang="en">', () => `<html lang="${lang}">`)
  .replace('/*__GRAPH_QUERY__*/', () => scriptCode(graphQuery))
  .replace('/*__BRAND_ICONS__*/', () => scriptCode(fs.readFileSync(path.join(SKILL_DIR, 'assets', 'brand-icons.js'), 'utf8')))
  .replace('<!--__ELK_SCRIPT__-->', () => elkTag)
  .replace('/*__FONTS__*/', () => fontCss)
  .replace(/__FLOORPLAN_TITLE__/g, () => escapeHtml(`${arch.project.name} map`))
  .replace(/__FLOORPLAN_LOGO__/g, () => dataUri('logo.png'))
  .replace(/__FLOORPLAN_FAVICON__/g, () => dataUri('favicon.png'))
  .replace('__FLOORPLAN_VERSION__', () => VERSION)
  .replace('/*__FLOORPLAN_NEWS__*/[]', () => scriptJson(readJsonFile(path.join(SKILL_DIR, 'assets', 'whats-new.json'))))
  .replace('<!--__UI_EXTENSIONS__-->', () => uiScripts)
  .replace('/*__FLOORPLAN_DATA__*/null', () => scriptJson(g));
const uiDir = path.join(SKILL_DIR, 'assets', 'ui');
const uiScripts = fs.existsSync(uiDir) ? fs.readdirSync(uiDir).filter((n) => n.endsWith('.js')).sort().map((n) => `<script>/* ui/${n} */\n${scriptCode(fs.readFileSync(path.join(uiDir, n), 'utf8'))}</script>`).join('\n') : '';
// the map on disk (and as serve.mjs serves it): only its own scripts run, and it talks to nothing but its own
// local server. The copy for the Claude app (--artifact) gets none: the app runs its own code in that page.
const html = withPolicy(page(graph), 'local');
put('index.html', html);
// --artifact: a copy to publish to the Claude app, without this machine's absolute path (editor links)
// (and without the reasons on dismissed health issues, which are notes to self, or the tables, which the map doesn't show)
const sharedHealth = graph.health?.dismissed ? { ...graph.health, dismissed: graph.health.dismissed.map(({ reason, ...d }) => d) } : graph.health;
if (args.artifact) {
  const { diffOverlay: _diffOverlay, dataModel: _dataModel, gap: _gap, ...sharedGraph } = graph;
  put('artifact.html', page({ ...sharedGraph, ...(sharedHealth ? { health: sharedHealth } : {}), meta: { ...graph.meta, root: null, agent: 'claude' } }));
}
// Self-contained helpers next to the map: ask questions through the Claude Code CLI or Codex (serve.mjs)
// and the graph lookups it hands to them (query.mjs). They need only Node, not this skill.
put('query.mjs', `${graphQuery}
// ---- cli ----
${fs.readFileSync(path.join(SKILL_DIR, 'assets', 'query-cli.mjs'), 'utf8')}`);
// Written fresh, not copied: a copy keeps the original's permissions, so a skill installed read-only left
// read-only files here and the next build couldn't replace them. Removing first replaces one left that way.
for (const name of ['serve.mjs', 'page-safety.mjs']) {
  const bytes = fs.readFileSync(path.join(SKILL_DIR, 'assets', name));
  put(name, bytes);
}
// a blueprint can be changed from the map: serve.mjs redraws it with this skill's plan.mjs and build.mjs
if (scan.blueprint) put(path.join('.cache', 'skill.json'), JSON.stringify({ dir: SKILL_DIR }));
writeFilesAtomic(outputs);
// the logo and tab icon are inlined so the map stays one self-contained file
function dataUri(name) { return 'data:image/png;base64,' + fs.readFileSync(path.join(SKILL_DIR, 'assets', name)).toString('base64'); }
function escapeHtml(s) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

const hs = graph.health?.summary;
if (hs && (hs.high || hs.medium || hs.low)) {
  report.push(`${scan.blueprint ? 'DESIGN REVIEW' : 'HEALTH'}  ${hs.high} important · ${hs.medium} worth fixing · ${hs.low} minor`);
  for (const i of graph.health.issues.filter((x) => x.severity !== 'low' && !dismissalFor(x, graph.health.dismissed)).slice(0, 8)) report.push(`  [${i.severity}] ${i.title}`);
} else if (hs && !scan.blueprint) report.push(scan.knowledge ? 'WIKI  every link resolves and every note is linked' : 'HEALTH  nothing found');
// what each check had to look at: a clean result where a check found nothing to read isn't a clean bill of health
const healthChecked = Array.isArray(graph.health?.checked) ? graph.health.checked : [];
if (healthChecked.length) {
  report.push('  what was checked:');
  for (const c of healthChecked) report.push(`  ${c.loud ? '!' : c.checked ? '✓' : '·'} ${c.label}: ${c.text}`);
}
// what "no open endpoints" rests on, when an app-wide check is all that protects some of them
for (const g of graph.health?.appWide || []) report.push(`APP-WIDE CHECK  ${g.name} (${g.file}:${g.line}) is the only login check Health saw on ${g.endpoints} endpoint${g.endpoints === 1 ? '' : 's'}`);
if (graph.screens?.length) report.push(`SCREENS  ${graph.screens.length} detected`);
if (graph.gap) report.push(...summarizeGap(graph.gap));
if (diffOverlay) report.push(...summarizeDiffOverlay(diffOverlay));
report.push(graph.recent
  ? `RECENT WORK  ${graph.recent.items.length} card(s) highlighted across ${graph.recent.tasks.length} task(s)`
  : `RECENT WORK  none highlighted${fs.existsSync(recentFile) ? '' : ' (no recent-work.json)'}`);
// point future Claude Code sessions in this project at the map. Codex has no personal, uncommitted
// equivalent (AGENTS.md is shared with the team), so a map built by Codex leaves the project's notes alone,
// and so does a map made without an agent session. Unattended mode never writes outside the map folder.
if (agent === 'codex') report.push('AGENT  Codex: questions on the map run through Codex');
if (agent === 'none') report.push("AGENT  none: made without an agent session, so the map's prompts don't name one");
let claudeNote = null;
if (scan.blueprint) report.push('BLUEPRINT  planned, not built yet: drawn from floorplan/plan.json');
else if (unattended) report.push(`CLAUDE.LOCAL.MD  ${claudeNote = 'left alone (unattended mode writes only inside the map folder)'}`);
else if (agent === 'claude' && !args['no-claude-md']) report.push(`CLAUDE.LOCAL.MD  ${claudeNote = writeClaudeMd(root, outDir, { add: !!args['claude-md'] })}`);
report.push(trackedWarning ? `GIT  ! ${trackedWarning}` : 'GIT  floorplan/ is kept out of git (it ignores itself)');
report.push('');
report.push(`✓ wrote ${path.relative(root, path.join(outDir, 'index.html'))} (${fmtNum(Math.round(html.length / 1024))} KB) and graph.json`);
if (diffOverlay) report.push(`  wrote ${path.relative(root, path.join(outDir, 'diff-overlay.json'))}`);
if (lang !== 'en') report.push(`  Language: ${lang}. ${writingInstruction(lang)}`);
if (pct > 10) report.push(`  Unassigned is ${pct.toFixed(0)}%: add nodes or globs for the directories above (or "ignore" them) and rebuild.`);
if (!args.json) console.log(report.join('\n'));
else {
  await printJson(result({
    health: hs ? {
      kind: scan.blueprint ? 'design-review' : scan.knowledge ? 'wiki' : 'health',
      high: hs.high, medium: hs.medium, low: hs.low,
      important: graph.health.issues.filter((x) => x.severity !== 'low' && !dismissalFor(x, graph.health.dismissed)).map((i) => ({ severity: i.severity, kind: i.kind, title: i.title })),
      checked: healthChecked,
    } : null,
    screens: graph.screens?.length || 0,
    ...(graph.gap ? { planGap: { source: graph.gap.source, files: graph.gap.files, endpoints: graph.gap.endpoints, notInPlan: { files: graph.gap.extra.fileCount, endpoints: graph.gap.extra.endpointCount } } } : {}),
    ...(diffOverlay ? { diffImpact: {
      changedFiles: diffOverlay.changedFiles.length,
      impactedFiles: diffOverlay.impactedNodes.filter((item) => item.id.startsWith('f:')).length,
      affectedScreens: diffOverlay.affectedScreens.length,
      affectedEndpoints: diffOverlay.affectedEndpoints.length,
      topRiskEntrypoints: diffOverlay.topRiskEntrypoints,
    } } : {}),
    recentWork: { cards: graph.recent?.items.length || 0, tasks: graph.recent?.tasks.length || 0, file: fs.existsSync(recentFile) },
    notes: { claudeLocalMd: claudeNote, git: trackedWarning || null },
    // files written in the map folder; anything outside it is described in notes.claudeLocalMd (never in unattended mode)
    wrote: [
      path.join(outDir, '.gitignore'), ...(configWritten ? [configWritten] : []), path.join(outDir, 'graph.json'), path.join(outDir, 'index.html'),
      ...(diffOverlay ? [path.join(outDir, 'diff-overlay.json')] : []),
      ...(args.artifact ? [path.join(outDir, 'artifact.html')] : []),
      path.join(outDir, 'query.mjs'), path.join(outDir, 'serve.mjs'), path.join(outDir, 'page-safety.mjs'),
      ...(scan.blueprint ? [path.join(outDir, '.cache', 'skill.json')] : []),
    ].map(relPath),
    report: report.join('\n'),
  }));
}
