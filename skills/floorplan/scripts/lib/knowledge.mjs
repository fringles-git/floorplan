// Knowledge bases: a folder of Markdown notes (an Obsidian vault, an LLM wiki, a docs folder) drawn as a map.
//
// readKnowledge(dir)        — reads the notes and parses each one, with no model and no network: frontmatter tags and
//                             categories, headings, [[wikilinks]] and relative .md links. Same folder, same result.
// knowledgeToScan(kb, dir)  — the same scan.json shape scan.mjs writes for code, so build.mjs and the viewer work
//                             unchanged, plus the communities the notes fall into and the architecture that names them.
// buildKnowledgeHealth(ctx) — what a wiki needs fixed: links that go nowhere and notes nothing links to.
import fs from 'node:fs';
import path from 'node:path';
import { toPosix } from './common.mjs';
import { maskSecrets } from './health.mjs';

const NOTE = /\.(md|markdown|mdx)$/i;
const MAX_NOTES = 5000, MAX_OMITTED = 200000, MAX_BYTES = 1024 * 1024, MAX_DEPTH = 12, MAX_COMMUNITIES = 24, MAX_LINKS_PER_NOTE = 400;
const SKIP_DIRS = new Set(['node_modules', 'floorplan', 'show-code']);
const asList = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]).map((x) => String(x).trim().replace(/^#/, '')).filter(Boolean);
const mask = (s) => maskSecrets(String(s ?? ''));
const CODE_SPAN = /(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/g;
const MAX_LINE = 2000; // a longer line is cut for parsing: no real note has one, and it keeps hostile ones linear
const clip = (s, n) => { const c = Array.from(String(s || '')); return c.length <= n ? c.join('') : c.slice(0, n - 1).join('') + '…'; };

/** The small YAML subset notes use: `key: value`, `key: [a, b]` and a `- item` list under a key. */
export function parseFrontmatter(text) {
  const m = /^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text);
  if (!m) return { data: {}, body: text, lines: 0 };
  const data = {};
  let key = null;
  const scalar = (s) => s.trim().replace(/^(["'])(.*)\1$/, '$2');
  const split = (s) => {
    const parts = [];
    let cur = '', q = null;
    for (const c of s) {
      if (q) { cur += c; if (c === q) q = null; }
      else if (c === '"' || c === "'") { q = c; cur += c; }
      else if (c === ',') { parts.push(cur); cur = ''; }
      else cur += c;
    }
    parts.push(cur);
    return parts.map(scalar).filter(Boolean);
  };
  for (const raw of m[1].split('\n')) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const item = /^\s+-\s+(.*)$/.exec(raw) || /^-\s+(.*)$/.exec(raw);
    if (item && key) { (data[key] = Array.isArray(data[key]) ? data[key] : []).push(scalar(item[1])); continue; }
    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(raw);
    if (!kv) continue;
    key = kv[1].toLowerCase();
    const v = kv[2].trim();
    if (!v) data[key] = [];
    else if (v.startsWith('[') && v.endsWith(']')) data[key] = split(v.slice(1, -1));
    else data[key] = v.includes(',') && /^(tags?|categories|category|aliases)$/.test(key) && !/^(["']).*\1$/.test(v) ? split(v) : scalar(v);
  }
  return { data, body: text.slice(m[0].length), lines: m[0].split('\n').length - 1 };
}

/** One note's text, parsed. `skip` lines are the frontmatter's, so line numbers are the file's own. */
export function parseNote(text) {
  const src = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const { data, body, lines: skip } = parseFrontmatter(src);
  const out = { frontmatter: data, headings: [], wikilinks: [], links: [], summary: '' };
  let fence = null, inComment = false, inCode = false, inList = false, afterBlank = true;
  // <!-- hidden text --> is not part of the note, however many lines it runs; its length is kept so columns and lines hold
  const uncomment = (s) => {
    const spans = [...s.matchAll(CODE_SPAN)].map((m) => [m.index, m.index + m[0].length]);
    let pos = 0, kept = '';
    while (pos < s.length) {
      if (inComment) { const e = s.indexOf('-->', pos); if (e < 0) { kept += ' '.repeat(s.length - pos); pos = s.length; } else { inComment = false; kept += ' '.repeat(e + 3 - pos); pos = e + 3; } }
      else {
        let b = s.indexOf('<!--', pos);
        while (b >= 0 && spans.some(([x, y]) => b >= x && b < y)) b = s.indexOf('<!--', b + 1);
        if (b < 0) { kept += s.slice(pos); pos = s.length; } else { kept += s.slice(pos, b) + '    '; inComment = true; pos = b + 4; }
      }
    }
    return kept;
  };
  const para = [], defs = new Map(), uses = [];
  body.split('\n').forEach((whole, i) => {
    const line = skip + i + 1;
    const raw = whole.length > MAX_LINE ? whole.slice(0, MAX_LINE) : whole;
    // inside a fence nothing is a comment, only the closing fence matters
    const shown = fence ? raw : uncomment(raw);
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(shown);
    if (f) { fence = fence ? (f[1][0] === fence[0] && f[1].length >= fence.length ? null : fence) : f[1]; return; }
    if (fence) return;
    // a line indented four spaces or a tab, after a blank line and outside a list, is code
    const blank = !shown.trim(), indented = /^( {4}|\t)/.test(shown);
    if (!blank && !indented) { inList = /^\s{0,3}([-*+]|\d+[.)])\s/.test(shown); inCode = false; }
    const code = indented && !inList && (afterBlank || inCode);
    if (code) inCode = true;
    if (blank) afterBlank = true; else afterBlank = false;
    if (code) return;
    // code spans are not links
    const text = shown.replace(CODE_SPAN, (c) => ' '.repeat(c.length));
    // a heading or a summary keeps the words in its code spans: `useAuth` is its name
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(shown);
    if (h) out.headings.push({ level: h[1].length, text: h[2].trim(), line });
    else if (shown.trim() && !out.summary && !/^\s*([>|]|[-*+]\s|\d+\.\s|<)/.test(shown)) para.push(shown.trim());
    else if (!shown.trim() && para.length && !out.summary) out.summary = para.join(' ');
    for (const w of text.matchAll(/!?\[\[([^\[\]\n|#]*)(?:#([^\[\]\n|]*))?(?:\|([^\[\]\n]*))?\]\]/g)) {
      if (out.wikilinks.length < MAX_LINKS_PER_NOTE) out.wikilinks.push({ target: w[1].trim(), heading: (w[2] || '').trim(), alias: (w[3] || '').trim(), line });
    }
    const def = /^\s{0,3}\[([^\]\n]+)\]:\s*(?:<([^>\n]*)>|(\S+))/.exec(text);
    if (def) defs.set(norm(def[1]), def[2] ?? def[3]);
    else for (const r of text.matchAll(/(?<![!\\])\[([^\[\]\n]+)\](?:\[([^\[\]\n]*)\])?(?![(:])/g)) uses.push({ text: r[1].trim(), label: r[2] || r[1], line });
    for (const l of text.matchAll(/(?<![!\\])\[([^\[\]\n]*)\]\(\s*(?:<([^>\n]*)>|((?:[^()\s]|\([^()\s]*\))+))(?:\s+["'][^)]*["'])?\s*\)/g)) {
      if (out.links.length < MAX_LINKS_PER_NOTE) out.links.push({ text: l[1].trim(), href: l[2] ?? l[3], line });
    }
  });
  for (const u of uses) {
    const href = defs.get(norm(u.label));
    if (href && out.links.length < MAX_LINKS_PER_NOTE) out.links.push({ text: u.text, href, line: u.line });
  }
  if (!out.summary && para.length) out.summary = para.join(' ');
  out.summary = clip(mask(out.summary).replace(/\[\[([^\]|#]*)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, t, a) => a || t).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').trim(), 200);
  return out;
}

/** Every note under dir, sorted, as { path, text }: never through a link out of the folder, never past the limits. */
export function readNotes(dir) {
  const root = path.resolve(dir);
  const found = [], omitted = [];
  let capped = false;
  const walk = (abs, depth) => {
    let entries;
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (depth < MAX_DEPTH && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) walk(path.join(abs, e.name), depth + 1); continue; }
      if (!e.isFile() || !NOTE.test(e.name) || e.name.startsWith('.')) continue;
      const file = path.join(abs, e.name);
      // past the limit a note is not read, but its name is kept so links to it are not called broken
      if (found.length >= MAX_NOTES) { capped = true; if (omitted.length < MAX_OMITTED) omitted.push(toPosix(path.relative(root, file))); continue; }
      try { if (fs.statSync(file).size > MAX_BYTES) continue; found.push({ path: toPosix(path.relative(root, file)), text: fs.readFileSync(file, 'utf8') }); } catch { /* unreadable: left out */ }
    }
  };
  walk(root, 0);
  found.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  omitted.sort();
  return { notes: found, capped, omitted };
}

// ![[diagram.png]] and [[paper.pdf]] name files that are not notes
const ATTACHMENT = /\.(png|jpe?g|gif|svg|webp|avif|bmp|pdf|mp3|m4a|wav|ogg|mp4|mov|webm|mkv|csv|tsv|zip|docx?|xlsx?|pptx?|canvas|base|excalidraw)$/i;
const stem = (p) => p.replace(/^.*\//, '').replace(NOTE, '');
const norm = (s) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Parse the notes and resolve their links: the pages, who links to whom, and what points nowhere. */
export function readKnowledge(dir) {
  const { notes, capped, omitted } = readNotes(dir);
  const pages = notes.map((n) => {
    const p = parseNote(n.text);
    const fm = p.frontmatter;
    const title = String(fm.title || '').trim() || p.headings.find((h) => h.level === 1)?.text || stem(n.path);
    return { path: n.path, title: clip(title, 120), loc: n.text.split('\n').length, bytes: Buffer.byteLength(n.text), ...p,
      tags: [...new Set(asList(fm.tags ?? fm.tag))].sort(), categories: [...new Set(asList(fm.categories ?? fm.category ?? fm.type))],
      aliases: asList(fm.aliases ?? fm.alias) };
  });
  // a wikilink names a page by its file name, its alias or a path ending in it, the way Obsidian reads it
  const byName = new Map(), byTitle = new Map();
  const addTo = (map) => (k, p) => { k = norm(k); if (!k) return; if (!map.has(k)) map.set(k, []); if (!map.get(k).includes(p)) map.get(k).push(p); };
  const add = addTo(byName);
  for (const p of pages) { add(stem(p.path), p.path); add(p.path.replace(NOTE, ''), p.path); for (const a of p.aliases) add(a, p.path); }
  // a page is also found by its title, after every file name and alias, which win
  for (const p of pages) addTo(byTitle)(p.title, p.path);
  for (const o of omitted) { add(stem(o), o); add(o.replace(NOTE, ''), o); }
  for (const list of [...byName.values(), ...byTitle.values()]) list.sort((a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : 1));
  const pagePaths = new Set(pages.map((p) => p.path));
  const have = new Set([...pagePaths, ...omitted]);
  const lookups = new Map();
  const resolveWiki = (from, target) => {
    if (!target) return from; // [[#Heading]] is this page
    // ./Sibling and ../Other are read from the note's own folder
    if (/^\.\.?\//.test(target)) {
      const rel = path.posix.normalize(path.posix.join(path.posix.dirname(from), target.replace(NOTE, '')));
      for (const c of [rel + '.md', rel + '.markdown', rel + '.mdx']) if (have.has(c)) return c;
      if (rel.startsWith('..')) return null;
      target = target.replace(/^(\.\.?\/)+/, '');
    }
    const t = norm(target.replace(NOTE, ''));
    if (lookups.has(t)) return lookups.get(t);
    const found = (() => {
    const exact = byName.get(t) || byTitle.get(t);
    if (exact) return exact[0];
    // a path ending in the name: [[notes/idea]] from anywhere
    const tail = [...byName.entries()].filter(([k]) => k.endsWith('/' + t)).flatMap(([, v]) => v).sort();
    return tail[0] || null;
    })();
    lookups.set(t, found);
    return found;
  };
  const resolveHref = (from, href) => {
    if (/^([a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(href)) return undefined; // another site, an anchor, an absolute path
    let clean = href.split('#')[0].split('?')[0];
    if (!clean) return from;
    try { clean = decodeURIComponent(clean); } catch { /* left as written */ }
    if (!NOTE.test(clean)) return undefined;
    const to = path.posix.normalize(path.posix.join(path.posix.dirname(from), clean));
    return to.startsWith('..') ? null : have.has(to) ? to : null;
  };
  const edges = new Map(), broken = [];
  for (const p of pages) {
    const add = (to, label) => { if (to === p.path || !pagePaths.has(to)) return; const k = `${p.path}\0${to}`; const e = edges.get(k) || { from: p.path, to, count: 0, names: [] }; e.count++; if (label && e.names.length < 6 && !e.names.includes(label)) e.names.push(mask(label)); edges.set(k, e); };
    for (const w of p.wikilinks) {
      const to = resolveWiki(p.path, w.target);
      if (to) add(to, w.alias || w.heading || w.target);
      else if (!ATTACHMENT.test(w.target)) broken.push({ page: p.path, line: w.line, link: mask(`[[${w.target}${w.heading ? '#' + w.heading : ''}]]`) });
    }
    for (const l of p.links) {
      const to = resolveHref(p.path, l.href);
      if (to) add(to, l.text);
      else if (to === null) broken.push({ page: p.path, line: l.line, link: mask(`[${clip(l.text, 40)}](${clip(l.href, 80)})`) });
    }
  }
  const out = new Map(), inn = new Map();
  for (const e of edges.values()) { out.set(e.from, (out.get(e.from) || 0) + 1); inn.set(e.to, (inn.get(e.to) || 0) + 1); }
  const orphans = pages.filter((p) => !out.get(p.path) && !inn.get(p.path)).map((p) => p.path);
  return { pages, edges: [...edges.values()].sort((a, b) => (a.from + a.to < b.from + b.to ? -1 : 1)), broken, orphans, inbound: inn, capped, omitted: omitted.length };
}

// ASCII, as the build requires of a node id; the name as written stays the label
const slug = (s) => {
  const id = norm(s).normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'group';
  return id === 'unassigned' ? 'unassigned-notes' : id;
};

/**
 * The communities: the category a note names for itself; failing that its top-level folder, if the notes sit in
 * more than one; failing that the cluster its links put it in (label propagation, in sorted order so it repeats).
 */
export function communitiesOf(kb) {
  const group = new Map();
  const folders = new Set(kb.pages.map((p) => p.path.split('/').slice(0, -1)[0]).filter(Boolean));
  const byFolder = folders.size >= 2;
  const adj = new Map(kb.pages.map((p) => [p.path, new Set()]));
  for (const e of kb.edges) { adj.get(e.from)?.add(e.to); adj.get(e.to)?.add(e.from); }
  const label = new Map(kb.pages.map((p) => [p.path, p.path]));
  for (let round = 0; round < 12; round++) {
    let moved = false;
    for (const p of kb.pages) {
      const count = new Map();
      for (const q of adj.get(p.path)) count.set(label.get(q), (count.get(label.get(q)) || 0) + 1);
      if (!count.size) continue;
      const best = [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
      if (best !== label.get(p.path) && (count.get(best) > (count.get(label.get(p.path)) || 0))) { label.set(p.path, best); moved = true; }
    }
    if (!moved) break;
  }
  const clusterName = new Map(), canon = new Map();
  for (const p of kb.pages) {
    let name = p.categories[0];
    if (!name && byFolder) name = p.path.split('/').slice(0, -1)[0];
    if (!name) {
      const l = label.get(p.path);
      if (!clusterName.has(l)) {
        const members = kb.pages.filter((q) => label.get(q.path) === l);
        const hub = members.sort((a, b) => (kb.inbound.get(b.path) || 0) - (kb.inbound.get(a.path) || 0) || (a.path < b.path ? -1 : 1))[0];
        clusterName.set(l, members.length < 2 ? 'Loose notes' : hub.title);
      }
      name = clusterName.get(l);
    }
    // People, people and PEOPLE are one group, named as it was first written
    name = mask(name || 'Notes');
    if (!canon.has(norm(name))) canon.set(norm(name), name);
    group.set(p.path, canon.get(norm(name)));
  }
  // too many small groups make an unreadable map: the smallest fold into one
  const sizes = new Map();
  for (const g of group.values()) sizes.set(g, (sizes.get(g) || 0) + 1);
  const ranked = [...sizes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([g]) => g);
  const keep = new Set(ranked.slice(0, MAX_COMMUNITIES - 1));
  for (const [p, g] of group) if (!keep.has(g) && ranked.length > MAX_COMMUNITIES) group.set(p, 'Other');
  const ids = new Map();
  const used = new Set();
  for (const g of new Set(group.values())) {
    let id = slug(g), n = 2;
    while (used.has(id)) id = `${slug(g)}-${n++}`;
    used.add(id); ids.set(g, id);
  }
  return { group, ids };
}

export function knowledgeToScan(kb, dir) {
  const { group, ids } = communitiesOf(kb);
  const scan = {
    version: 1,
    knowledge: { pages: kb.pages.length, links: kb.edges.length, capped: kb.capped, omitted: kb.omitted, community: Object.fromEntries([...group].map(([p, g]) => [p, ids.get(g)])) },
    generatedAt: new Date().toISOString(),
    root: toPosix(path.resolve(dir)),
    rootName: path.basename(path.resolve(dir)),
    repos: [],
    files: kb.pages.map((p) => {
      const tags = p.tags.length ? ` · ${p.tags.map((t) => '#' + t).join(' ')}` : '';
      return {
        path: p.path, repo: null, category: 'code', lang: 'markdown', loc: p.loc, bytes: p.bytes, name: p.title,
        ...(p.summary || tags ? { desc: clip(`${p.summary}${tags}`, 260) } : {}),
        symbols: p.headings.slice(0, 40).map((h) => ({ name: mask(h.text), kind: 'section', line: h.line, exported: h.level <= 2 })),
      };
    }),
    edges: kb.edges,
    externals: [], extEdges: [], routes: [], http: [], hosts: [], nodeLinks: [],
  };
  const sizes = new Map();
  for (const [p, g] of group) { if (!sizes.has(g)) sizes.set(g, []); sizes.get(g).push(p); }
  const nodes = [...ids].map(([g, id]) => {
    const members = sizes.get(g);
    const top = members.map((p) => kb.pages.find((q) => q.path === p)).sort((a, b) => (kb.inbound.get(b.path) || 0) - (kb.inbound.get(a.path) || 0) || (a.path < b.path ? -1 : 1));
    return { id, label: clip(g, 40), kind: 'feature', summary: `${members.length} ${members.length === 1 ? 'note' : 'notes'}. Most linked: ${top.slice(0, 3).map((p) => p.title).join(', ')}.`, top: top.slice(0, 6) };
  });
  const arch = {
    project: { name: scan.rootName, summary: `${kb.pages.length} notes in ${nodes.length} ${nodes.length === 1 ? 'group' : 'groups'}, joined by ${kb.edges.length} links.` },
    include: ['code'],
    nodes: nodes.map(({ top, ...n }) => n),
    domains: nodes.map((n) => ({
      id: n.id, title: n.label, description: n.summary,
      flows: [{ title: `Start with ${n.label}`, description: 'The most linked notes of this group, in the order to read them.', steps: n.top.map((p) => ({ node: p.path, title: p.title, ...(p.summary ? { note: clip(p.summary, 160) } : {}) })) }],
    })),
  };
  return { scan, arch };
}

/** The wiki's Health: links that go nowhere and notes that nothing joins. Same { summary, issues } shape as code's. */
export function buildKnowledgeHealth({ graph, kb }) {
  const issues = [];
  const fileIds = new Set(graph.files.map((f) => f.p));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (kb.broken.length) {
    const pages = [...new Set(kb.broken.map((b) => b.page))].filter((p) => fileIds.has(p));
    const notes = {};
    const byPage = new Map();
    for (const b of kb.broken) { if (!byPage.has(b.page)) byPage.set(b.page, []); byPage.get(b.page).push(b); }
    for (const p of pages) { const mine = byPage.get(p); notes['f:' + p] = `${mine.slice(0, 3).map((b) => `${b.link} (line ${b.line})`).join(', ')}${mine.length > 3 ? ` and ${mine.length - 3} more` : ''}`; }
    issues.push({
      id: 'knowledge-broken-links', kind: 'broken-link', severity: 'medium',
      title: kb.broken.length === 1 ? 'One link goes to a note that does not exist' : `${kb.broken.length} links go to notes that do not exist`,
      detail: `${plural(pages.length, 'note')} link${pages.length === 1 ? 's' : ''} to a page name that matches no file. Either the page was renamed or deleted, or it was never written.`,
      items: pages.slice(0, 24).map((p) => 'f:' + p), notes,
      locations: kb.broken.slice(0, 24).map((b) => ({ file: b.page, line: b.line })),
      fix: ['These links in the notes point at pages that do not exist:', ...kb.broken.slice(0, 60).map((b) => `- ${b.page}:${b.line} ${b.link}`), '', 'For each, tell me whether the page was renamed (then fix the link) or is missing (then say what it should contain). Change nothing until I answer.'].join('\n'),
    });
  }
  if (kb.orphans.length) {
    const orphans = kb.orphans.filter((p) => fileIds.has(p));
    issues.push({
      id: 'knowledge-orphans', kind: 'orphan-page', severity: 'low',
      title: orphans.length === 1 ? 'One note has no links in or out' : `${orphans.length} notes have no links in or out`,
      detail: 'Nothing links to these notes and they link to nothing, so a reader browsing the wiki never reaches them.',
      items: orphans.slice(0, 24).map((p) => 'f:' + p),
      notes: Object.fromEntries(orphans.slice(0, 24).map((p) => ['f:' + p, 'No links in or out'])),
      locations: [],
      fix: ['These notes are not linked from anywhere and link to nothing:', ...orphans.slice(0, 60).map((p) => `- ${p}`), '', 'For each, suggest which note should link to it, or whether it should be removed. Change nothing until I answer.'].join('\n'),
    });
  }
  const summary = { high: 0, medium: 0, low: 0 };
  for (const i of issues) summary[i.severity === 'high' ? 'high' : i.severity === 'medium' ? 'medium' : 'low']++;
  return { summary, issues };
}
