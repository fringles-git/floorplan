// The data model: the tables a project declares and how they point at each other, for the ERD (lib/diagram-erd.mjs).
// `findTables` reads one file on its own (so a refresh can re-use it): SQL gives the steps its statements take, and
// Prisma, Drizzle, TypeORM, SQLAlchemy and Django give the tables their models declare. `buildDataModel` replays the SQL steps in
// file order, as migrations run, then adds the models. Names, types, keys and lines only: a DEFAULT value or a comment
// can hold a secret, so neither is ever kept.
import { TEST_FILE, EXAMPLE_FILE } from './health.mjs';
import { stripCStyle } from './extract.mjs';

const ID = String.raw`(?:"[^"\n]+"|\x60[^\x60\n]+\x60|\[[^\]\n]+\]|[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*)`;
const NAME = String.raw`${ID}(?:\s*\.\s*${ID}){0,2}`;
const re = (s, flags = 'i') => new RegExp(s, flags);
const MAX_NAME = 120, MAX_TYPE = 40;

const lineIndex = (src) => {
  const starts = [0];
  for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
  return (offset) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= offset) lo = mid; else hi = mid - 1; }
    return lo + 1;
  };
};
const blank = (s) => s.replace(/[^\n]/g, ' ');
const unquote = (s) => s.trim().replace(/^["\x60[]|["\x60\]]$/g, '').slice(0, MAX_NAME);
/** A table's name as the map shows it: the schemas every database starts with are left out. */
const shortName = (all) => {
  const parts = all.slice(-2);
  return parts.length > 1 && !/^(public|dbo)$/i.test(parts[0]) ? parts.join('.') : parts[parts.length - 1] || '';
};
const tableName = (raw) => shortName((raw.match(re(ID, 'gi')) || []).map(unquote));
/** The same for a name written as text in code, which can hold any character: 'order-items'. */
const literalName = (text) => shortName(text.split('.').map((s) => s.trim().slice(0, MAX_NAME)).filter(Boolean));
const typeName = (s) => s.replace(/\([\s,]*\)/g, '').replace(/\s+/g, ' ').replace(/ ?([(),]) ?/g, '$1').trim().toLowerCase().slice(0, MAX_TYPE);
const snake = (s) => s.replace(/([a-z\d])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();

const PAIRS = { '(': ')', '[': ']', '{': '}' };
const skipString = (s, i) => {
  const q = s[i];
  let j = i + 1;
  while (j < s.length && s[j] !== q && (q === '`' || s[j] !== '\n')) j += s[j] === '\\' ? 2 : 1;
  return j;
};
/** The index just past the bracket that closes the one at `open`, or -1. */
function closing(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'" || c === '`') i = skipString(s, i);
    else if (PAIRS[c]) depth++;
    else if (c === ')' || c === ']' || c === '}') { if (--depth <= 0) return i + 1; }
  }
  return -1;
}
/** The parts of a list between top-level commas, each with where it starts. */
function splitTop(s, base = 0) {
  const out = [];
  let depth = 0, from = 0;
  const push = (to) => { const raw = s.slice(from, to), lead = raw.length - raw.trimStart().length; if (raw.trim()) out.push({ s: raw.trim(), i: base + from + lead }); from = to + 1; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'" || c === '`') i = skipString(s, i);
    else if (PAIRS[c]) depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth <= 0) push(i);
  }
  push(s.length);
  return out;
}
/** The text with everything inside brackets blanked: what is said about a column itself, not inside a CHECK or a default. */
function flatten(s) {
  let out = '', depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'" || c === '`') { const j = skipString(s, i); out += depth ? ' '.repeat(Math.min(j, s.length - 1) - i + 1) : s.slice(i, j + 1); i = j; continue; }
    if (c === ')' || c === ']' || c === '}') depth--;
    out += depth > 0 ? ' ' : c;
    if (PAIRS[c]) depth++;
  }
  return out;
}

// ---------- SQL ----------

/** SQL with comments, strings, loaded rows, function bodies and "down" migrations blanked; every offset stays the same. */
function cleanSql(src) {
  let s = src;
  // the undo half of a migration (goose, dbmate, sql-migrate) would drop what the first half makes
  const marks = [...s.matchAll(/^[ \t]*--[ \t]*(?:\+goose|\+migrate|migrate:)[ \t]*(up|down)\b/gim)];
  if (marks.length) {
    let out = '', at = 0;
    marks.forEach((m, k) => {
      if (m[1].toLowerCase() !== 'down') return;
      const end = marks[k + 1]?.index ?? s.length;
      if (m.index < at) return;
      out += s.slice(at, m.index) + blank(s.slice(m.index, end));
      at = end;
    });
    s = out + s.slice(at);
  }
  const mysql = s.includes('`');
  let out = '', doTag = null;
  for (let i = 0; i < s.length;) {
    const c = s[i];
    let end = -1;
    if (c === '-' && s[i + 1] === '-') { end = s.indexOf('\n', i); if (end < 0) end = s.length; }
    else if (c === '/' && s[i + 1] === '*') { end = s.indexOf('*/', i + 2); end = end < 0 ? s.length : end + 2; }
    else if (c === "'") {
      const escapes = mysql || /e/i.test(s[i - 1] || '');
      end = i + 1;
      while (end < s.length && s[end] !== "'") end += escapes && s[end] === '\\' ? 2 : 1;
      end = Math.min(end + 1, s.length);
    } else if (c === '$') {
      const tag = /^\$(?:[A-Za-z_]\w{0,60})?\$/.exec(s.slice(i, i + 64))?.[0];
      if (tag) {
        // a function's body isn't run by the migration; a DO block is, so its statements count
        if (/\bdo(?:\s+language\s+\w+)?\s*$/i.test(s.slice(Math.max(0, i - 60), i)) || tag === doTag) { doTag = tag === doTag ? null : tag; out += ' '.repeat(tag.length); i += tag.length; continue; }
        end = s.indexOf(tag, i + tag.length);
        end = end < 0 ? s.length : end + tag.length;
      }
    } else if (c === ';' && /\bfrom\s+stdin\b[^;\n]*$/i.test(s.slice(Math.max(0, i - 200), i))) {
      end = s.indexOf('\n\\.', i); // the rows a database dump loads
      end = end < 0 ? s.length : end + 3;
      out += ';' + blank(s.slice(i + 1, end)); i = end; continue;
    } else if (c === '"' || c === '`') { const j = s.indexOf(c, i + 1); if (j > 0 && j - i < 200) { out += s.slice(i, j + 1); i = j + 1; continue; } }
    if (end >= 0) { out += blank(s.slice(i, end)); i = end; continue; }
    out += c;
    i++;
  }
  return out;
}

const names = (list) => splitTop(list).map((x) => x.s).map((x) => re(`^(${ID})(?:\\s*\\(\\s*\\d+\\s*\\))?(?:\\s+(?:asc|desc))?$`).exec(x)?.[1]).map((x) => (x ? unquote(x) : null));
const REFERENCES = re(String.raw`\breferences\s+(${NAME})\s*(?:\(([^()]*)\))?`);
const TYPE_ENDS = /\b(?:not\s+null|null|default|primary|unique|references|check|constraint|collate|character\s+set|generated|auto_increment|autoincrement|identity|comment|on\s+update|encode|after|first|as|key|not\s+valid)\b/i;

/** `PRIMARY KEY (a, b)`, `UNIQUE (a)`, `FOREIGN KEY (a) REFERENCES t (b)`: null when the item is a column, {} when it is neither. */
function constraintOf(item) {
  const named = re(`^constraint\\s+(${ID})\\s+(?=primary|unique|foreign|check|exclude|not)`).exec(item);
  const s = named ? item.slice(named[0].length) : item;
  const name = named ? unquote(named[1]) : undefined;
  let m;
  if ((m = /^primary\s+key\b[^(]{0,200}\(/i.exec(s))) return { pk: names(s.slice(m[0].length, closing(s, m[0].length - 1) - 1)) };
  if ((m = re(`^unique\\b(?:\\s+(?:key|index)\\b)?(?:\\s+nulls\\s+(?:not\\s+)?distinct)?(?:\\s+(?:nonclustered|clustered))?(?:\\s*${ID})?\\s*\\(`).exec(s))) return { u: names(s.slice(m[0].length, closing(s, m[0].length - 1) - 1)) };
  if ((m = re(`^foreign\\s+key\\s*(?:${ID}\\s*)?\\(`).exec(s))) {
    const c = names(s.slice(m[0].length, closing(s, m[0].length - 1) - 1)), r = REFERENCES.exec(s);
    return r && c.every(Boolean) ? { fk: { c, t: tableName(r[1]), rc: r[2] ? names(r[2]).filter(Boolean) : [], ...(name ? { name } : {}) } } : {};
  }
  if (named || /^(?:primary\s+key|check\s*\(|exclude\s+(?:using\b|\()|like\s|period\s+for\b)/i.test(s)) return {};
  // MySQL's KEY name (col): a column called "key" has a type, whose brackets hold a number
  if (re(`^(?:(?:fulltext|spatial)\\s+)?(?:key|index)\\s*(?:${ID}\\s*)?(?:using\\s+\\w+\\s*)?\\(\\s*["\\x60\\[A-Za-z_]`).test(s)) return {};
  return null;
}

/** One column of a CREATE TABLE or an ADD COLUMN: the column, and the table it points at if it says so. */
function columnOf(item, line) {
  const m = re(`^(${ID})(?=\\s|$|\\()`).exec(item);
  if (!m) return null;
  const rest = item.slice(m[0].length), flat = flatten(rest);
  const stop = TYPE_ENDS.exec(flat);
  const n = unquote(m[1]), t = typeName(rest.slice(0, stop ? stop.index : rest.length));
  const pk = /\bprimary\s+key\b/i.test(flat);
  const col = { n, t, ...(pk ? { pk: 1 } : {}), ...(/\bunique\b/i.test(flat) ? { u: 1 } : {}), ...(pk || /\bnot\s+null\b/i.test(flat) || /^(?:big|small)?serial/.test(t) ? { nn: 1 } : {}), l: line };
  const at = flat.search(/\breferences\b/i);
  const r = at >= 0 ? REFERENCES.exec(rest.slice(at)) : null;
  return { col, fk: r ? { c: [n], t: tableName(r[1]), rc: r[2] ? names(r[2]).filter(Boolean) : [], l: line } : null };
}

const SQL_STEP = re(String.raw`\b(?:(create)\s+(?:(?:global|local)\s+)?(?:(temp|temporary)\s+|unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?|(alter)\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?|(drop)\s+table\s+(?:if\s+exists\s+)?|(create)\s+unique\s+(?:(?:non)?clustered\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?(?:${ID}\s+)?on\s+(?:only\s+)?)(${NAME})`, 'gi');

function sqlSteps(src) {
  const s = cleanSql(src), at = lineIndex(s);
  const starts = [...s.matchAll(SQL_STEP)];
  const out = [];
  starts.forEach((m, k) => {
    const from = m.index + m[0].length;
    const limit = starts[k + 1]?.index ?? s.length;
    const text = s.slice(from, limit);
    const semi = text.indexOf(';');
    const body = semi < 0 ? text : text.slice(0, semi);
    const t = tableName(m[6]), l = at(m.index);
    if (!t) return;
    if (m[4]) { for (const x of [m[6], ...(new RegExp(`^(?:\\s*,\\s*${NAME})+`, 'i').exec(body)?.[0].split(',').slice(1) || [])]) out.push({ o: 'drop', t: tableName(x) }); return; }
    if (m[5]) {
      const open = /^\s*(?:using\s+\w+\s*)?\(/i.exec(body);
      const end = open ? closing(body, open[0].length - 1) : -1;
      if (end < 0 || /\bwhere\b/i.test(body.slice(end))) return; // a partial index doesn't make the column unique
      const c = names(body.slice(open[0].length, end - 1));
      if (c.length && c.every(Boolean)) out.push({ o: 'unique', t, c });
      return;
    }
    if (m[1]) {
      if (m[2] || /^\s*partition\s+of\b/i.test(body)) return; // gone when the session ends, or a slice of another table
      const step = { o: 'create', t, l, cols: [], fks: [], uniques: [] };
      const open = /^\s*\(/.exec(body);
      let end = open ? closing(body, open[0].length - 1) : -1;
      if (open && end < 0) end = body.length + 1;
      if (open && !/^\s*(?:select|with)\b/i.test(body.slice(open[0].length))) for (const item of splitTop(body.slice(open[0].length, end - 1), from + open[0].length)) addItem(step, item.s, at(item.i));
      out.push(step);
      return;
    }
    let adding = false;
    for (const { s: raw, i } of splitTop(body, from)) {
      const line = at(i);
      let x, a = raw;
      if ((x = /^add\b\s*/i.exec(a))) { adding = true; a = a.slice(x[0].length); }
      else if (/^(?:drop|alter|rename|modify|change|enable|disable|owner|set|reset|validate|attach|detach|force|no|cluster|inherit|replica|engine|convert|comment|with|order|auto_increment)\b/i.test(a)) adding = false;
      if (adding) {
        a = a.replace(/^column\s+/i, '').replace(/^if\s+not\s+exists\s+/i, '');
        const step = { o: 'add', t, cols: [], fks: [], uniques: [] };
        // MySQL and SQL Server: ADD (a int, b int)
        const list = a.startsWith('(') ? splitTop(a.slice(1, closing(a, 0) - 1)).map((v) => v.s) : [a];
        for (const v of list) addItem(step, v, line);
        out.push(step);
      } else if ((x = re(`^rename\\s+(?:to|as)\\s+(${NAME})`).exec(a))) out.push({ o: 'rename', t, to: tableName(x[1]) });
      else if ((x = re(`^rename\\s+(?!constraint\\b|index\\b|key\\b)(?:column\\s+)?(${ID})\\s+to\\s+(${ID})`).exec(a))) out.push({ o: 'renamecol', t, c: unquote(x[1]), to: unquote(x[2]) });
      else if ((x = re(`^drop\\s+(?:constraint|foreign\\s+key)\\s+(?:if\\s+exists\\s+)?(${ID})`).exec(a))) out.push({ o: 'dropfk', t, name: unquote(x[1]) });
      else if ((x = re(`^drop\\s+(?!primary\\b|index\\b|key\\b|check\\b|partition\\b)(?:column\\s+)?(?:if\\s+exists\\s+)?(${ID})`).exec(a))) out.push({ o: 'dropcol', t, c: unquote(x[1]) });
      else if ((x = re(`^alter\\s+(?:column\\s+)?(${ID})\\s+(?:set\\s+data\\s+)?type\\s+`).exec(a))) {
        const type = a.slice(x[0].length).split(/\b(?:using|collate)\b/i)[0];
        out.push({ o: 'altercol', t, c: unquote(x[1]), type: typeName(type) });
      } else if ((x = re(`^alter\\s+(?:column\\s+)?(${ID})\\s+(set|drop)\\s+not\\s+null`).exec(a))) out.push({ o: 'altercol', t, c: unquote(x[1]), nn: x[2].toLowerCase() === 'set' ? 1 : 0 });
      else if ((x = re(`^(?:modify\\s+(?:column\\s+)?|change\\s+(?:column\\s+)?(${ID})\\s+)(?=${ID}\\s)`).exec(a))) {
        const c = columnOf(a.slice(x[0].length), line);
        if (c) out.push({ o: 'altercol', t, c: x[1] ? unquote(x[1]) : c.col.n, to: c.col.n, type: c.col.t, nn: c.col.nn ? 1 : 0 });
      }
    }
  });
  return out;
}
function addItem(step, item, line) {
  const k = constraintOf(item);
  if (!k) {
    const c = columnOf(item, line);
    if (c) { step.cols.push(c.col); if (c.fk) step.fks.push(c.fk); }
  } else if (k.pk) step.pk = k.pk.filter(Boolean);
  else if (k.u) { if (k.u.every(Boolean)) step.uniques.push(k.u); }
  else if (k.fk) step.fks.push({ ...k.fk, l: line });
}

// ---------- models in code ----------

const str = (s) => /^\s*(['"\x60])([^'"\x60\n]{1,200})\1/.exec(s)?.[2] ?? null;

/** Drizzle: const users = pgTable('users', { id: serial('id').primaryKey(), … }, (t) => […]) */
function drizzleModels(src) {
  const s = stripCStyle(src), at = lineIndex(s), out = [];
  const schemas = new Map([...s.matchAll(/\b(\w+)\s*=\s*(?:pgSchema|mysqlSchema)\s*\(\s*(['"\x60])([^'"\x60\n]+)\2/g)].map((m) => [m[1], m[3]]));
  const find = /\b(?:const|let|var)\s+(\w+)\s*=\s*(?:(\w+)\s*\.\s*table|\w*[tT]able)\s*\(\s*(['"\x60])([^'"\x60\n]+)\3\s*,\s*(?:\(?\s*\w*\s*\)?\s*=>\s*\(\s*)?\{/g;
  for (let m; (m = find.exec(s));) {
    const open = m.index + m[0].length - 1, end = closing(s, open);
    if (end < 0) break; // a file cut short: nothing after this can be read either
    find.lastIndex = end;
    const schema = schemas.get(m[2]);
    const model = { o: 'model', orm: 'Drizzle', m: m[1], t: literalName(schema ? `${schema}.${m[4]}` : m[4]) || m[4], l: at(m.index), cols: [], fks: [], uniques: [] };
    for (const item of splitTop(s.slice(open + 1, end - 1), open + 1)) {
      const c = /^(['"]?)([\w$-]+)\1\s*:\s*(?:\w+\.)?(\w+)\s*(?=\()/.exec(item.s);
      if (!c) continue;
      const rest = item.s.slice(c[0].length), flat = flatten(rest);
      const n = str(rest.slice(1)) || c[2], pk = /\.\s*primaryKey\s*\(/.test(flat);
      model.cols.push({ n, t: typeName(c[3]), ...(pk ? { pk: 1 } : {}), ...(/\.\s*unique\s*\(/.test(flat) ? { u: 1 } : {}), ...(pk || /\.\s*notNull\s*\(/.test(flat) ? { nn: 1 } : {}), l: at(item.i), ...(n !== c[2] ? { p: c[2] } : {}) });
      const r = flat.search(/\.\s*references\s*\(/);
      const to = r >= 0 ? /=>\s*(\w+)\s*\.\s*(\w+)/.exec(rest.slice(r, r + 300)) : null;
      if (to) model.fks.push({ c: [n], m: to[1], rc: [to[2]], l: at(item.i) });
    }
    // the third argument: keys over several columns
    const call = s.lastIndexOf('(', open), close = closing(s, s.indexOf('(', m.index));
    const extra = call >= 0 && close > end ? s.slice(end, close) : '';
    const props = (list) => [...list.matchAll(/\.\s*(\w+)/g)].map((x) => x[1]);
    const pk = /\bprimaryKey\s*\(\s*(?:\{[^{}]{0,500}?columns\s*:\s*\[([^\]]{0,500})\]|([^{})]{0,500})\))/.exec(extra);
    if (pk) model.pk = props(pk[1] ?? pk[2]);
    for (const u of extra.matchAll(/\b(?:unique|uniqueIndex)\s*\([^()]{0,200}\)\s*\.\s*on\s*\(([^()]{0,500})\)/g)) model.uniques.push(props(u[1]));
    for (const f of extra.matchAll(/\bforeignKey\s*\(\s*\{([^{}]{0,1000})\}/g)) {
      const c = /\bcolumns\s*:\s*\[([^\]]*)\]/.exec(f[1]), r = /\bforeignColumns\s*:\s*\[([^\]]*)\]/.exec(f[1]);
      const target = r && /(\w+)\s*\./.exec(r[1]);
      if (c && target) model.fks.push({ c: props(c[1]), m: target[1], rc: props(r[1]), l: at(end + f.index) });
    }
    out.push(model);
  }
  return out;
}

/** TypeORM: @Entity('users') class User { @PrimaryGeneratedColumn() id: number; @ManyToOne(() => Team) team: Team } */
function typeormModels(src) {
  const s = stripCStyle(src), at = lineIndex(s), out = [];
  const find = /@Entity\s*\(/g;
  for (let m; (m = find.exec(s));) {
    const args = closing(s, m.index + m[0].length - 1);
    if (args < 0) break;
    find.lastIndex = args;
    const cls = /^[\s\S]{0,1500}?\bclass\s+(\w+)[^{]{0,300}\{/.exec(s.slice(args, args + 2000));
    if (!cls) continue;
    const open = args + cls[0].length - 1, end = closing(s, open);
    if (end < 0) break;
    find.lastIndex = end;
    const opts = s.slice(m.index + m[0].length, args - 1);
    const option = (text, key) => new RegExp(`\\b${key}\\s*:\\s*(['"\\x60])([^'"\\x60\\n]{1,120})\\1`).exec(text)?.[2];
    const flag = (text, key, value = 'true') => new RegExp(`\\b${key}\\s*:\\s*${value}\\b`).test(text);
    const schema = option(opts, 'schema'), own = str(opts) || option(opts, 'name') || snake(cls[1]);
    const model = { o: 'model', orm: 'TypeORM', m: cls[1], t: literalName(schema ? `${schema}.${own}` : own) || own, l: at(m.index), cols: [], fks: [], uniques: [] };
    const body = s.slice(open + 1, end - 1);
    const member = /@(\w+)\s*(\()?/g;
    let decorators = [];
    for (let d; (d = member.exec(body));) {
      let after = d.index + d[0].length, text = '';
      if (d[2]) { const e = closing(body, after - 1); if (e < 0) break; text = body.slice(after, e - 1); after = e; }
      decorators.push({ name: d[1], text, i: d.index });
      member.lastIndex = after;
      const next = /^\s*/.exec(body.slice(after, after + 500))[0].length + after;
      if (body[next] === '@') continue;
      const prop = /^(?:(?:public|private|protected|readonly|declare)\s+)*(\w+)\s*[?!]?\s*(?::\s*([^;=\n]{1,200}))?/.exec(body.slice(next, next + 400));
      const has = (...list) => decorators.find((x) => list.includes(x.name));
      const line = at(open + 1 + decorators[0].i), one = has('OneToOne'), many = has('ManyToOne'), join = has('JoinColumn');
      const primary = has('PrimaryGeneratedColumn', 'PrimaryColumn'), column = primary || has('Column', 'CreateDateColumn', 'UpdateDateColumn', 'DeleteDateColumn', 'VersionColumn');
      if (prop && column) {
        const pk = primary || flag(column.text, 'primary');
        const guess = { PrimaryGeneratedColumn: str(column.text) === 'uuid' ? 'uuid' : 'integer', CreateDateColumn: 'timestamp', UpdateDateColumn: 'timestamp', DeleteDateColumn: 'timestamp' }[column.name];
        model.cols.push({ n: option(column.text, 'name') || prop[1], t: typeName(guess || str(column.text) || option(column.text, 'type') || (prop[2] || '').replace(/\s*\|\s*(?:null|undefined)/g, '')), ...(pk ? { pk: 1 } : {}), ...(flag(column.text, 'unique') || has('Index')?.text.match(/\bunique\s*:\s*true/) ? { u: 1 } : {}), ...(pk || !(flag(column.text, 'nullable') || column.name === 'DeleteDateColumn') ? { nn: 1 } : {}), l: line });
      } else if (prop && (many || (one && join))) {
        const rel = many || one, target = /=>\s*(\w+)/.exec(rel.text)?.[1] || str(rel.text);
        const n = (join && option(join.text, 'name')) || `${prop[1]}Id`;
        if (target) model.fks.push({ c: [n], m: target, rc: [(join && option(join.text, 'referencedColumnName'))].filter(Boolean), l: line, add: { n, t: '', ...(one ? { u: 1 } : {}), ...(flag(rel.text, 'nullable', 'false') || has('PrimaryColumn') ? { nn: 1 } : {}), l: line } });
      }
      decorators = [];
    }
    out.push(model);
  }
  return out;
}

/** Python with its # comments blanked; strings are stepped over. */
function stripPython(src) {
  let out = '', from = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'") i = skipString(src, i);
    else if (c === '#') { let e = src.indexOf('\n', i); if (e < 0) e = src.length; out += src.slice(from, i) + ' '.repeat(e - i); from = e; i = e; }
  }
  return out + src.slice(from);
}
/** Each class at the left margin or inside a block: its name, bases and indented body. */
function pythonClasses(s) {
  const heads = [...s.matchAll(/^([ \t]*)class[ \t]+(\w+)[ \t]*(?:\(([^()\n]{0,500}(?:\([^()\n]{0,200}\)[^()\n]{0,200})?)\))?[ \t]*:/gm)];
  const out = [];
  let past = -1;
  heads.forEach((m, k) => {
    if (m.index < past) return; // a class inside a class (Meta) belongs to its parent's body
    const from = m.index + m[0].length;
    let after = k + 1;
    while (after < heads.length && heads[after][1].length > m[1].length) after++;
    const next = heads[after]?.index ?? s.length;
    past = next;
    // the body ends at the first line that is back at the class's own indent
    const body = s.slice(from, next), back = new RegExp(`\\n[ \\t]{0,${m[1].length}}[^\\s)\\]}]`).exec(body);
    out.push({ name: m[2], bases: m[3] || '', i: m.index, from, body: back ? body.slice(0, back.index) : body });
  });
  return out;
}
const kw = (args, key) => args.map((a) => new RegExp(`^${key}\\s*=\\s*([\\s\\S]+)$`).exec(a.s)?.[1].trim()).find(Boolean);

function sqlalchemyColumn(args, n, hint, line, model) {
  const own = str(args[0]?.s || '') || str(kw(args, 'name') || '');
  if (!own && !n) return; // named by a variable: running the code is the only way to know
  const positional = args.filter((a) => !/^\w+\s*=/.test(a.s) && !/^['"]/.test(a.s));
  const fk = positional.map((a) => /^(?:\w+\.)?ForeignKey\s*\(\s*(?:(['"])([^'"\n]+)\1|(\w+)\.(\w+))/.exec(a.s)).find(Boolean);
  const type = positional.find((a) => !/^(?:\w+\.)?(?:ForeignKey|Sequence|Identity|Computed|CheckConstraint)\b/.test(a.s))?.s;
  const pk = kw(args, 'primary_key') === 'True', nullable = kw(args, 'nullable');
  const optional = hint ? /\bOptional\b|\bNone\b/.test(hint) : true;
  const col = { n: own || n, t: typeName((type || (hint || '').replace(/\bOptional\[|\s*\|\s*None|\]/g, '')).replace(/^\w+\.(?=\w)/, '').replace(/\([\s\S]*$/, '')), ...(pk ? { pk: 1 } : {}), ...(kw(args, 'unique') === 'True' ? { u: 1 } : {}), ...(pk || nullable === 'False' || (!nullable && !optional) ? { nn: 1 } : {}), l: line };
  model.cols.push(col);
  if (fk?.[2]) { const parts = fk[2].split('.'); model.fks.push({ c: [col.n], t: literalName(parts.slice(0, -1).join('.')) || parts[0], rc: parts.length > 1 ? [parts[parts.length - 1]] : [], l: line }); }
  else if (fk) model.fks.push({ c: [col.n], m: fk[3], rc: [fk[4]], l: line });
}
/** SQLAlchemy: a class with __tablename__ (or a Flask-SQLAlchemy db.Model), or Table('name', metadata, Column(…)) */
function sqlalchemyModels(s, at) {
  const out = [];
  for (const c of pythonClasses(s)) {
    const named = /^[ \t]+__tablename__[^=\n]{0,80}=[ \t]*(['"])([^'"\n]+)\1/m.exec(c.body)?.[2];
    if (!named && !(/\bdb\.Model\b/.test(c.bases) && !/__abstract__\s*=\s*True/.test(c.body))) continue;
    const schema = /['"]schema['"]\s*:\s*['"]([^'"\n]+)['"]/.exec(c.body)?.[1], t = named || snake(c.name);
    const model = { o: 'model', orm: 'SQLAlchemy', m: c.name, t: literalName(schema ? `${schema}.${t}` : t) || t, l: at(c.i), cols: [], fks: [], uniques: [] };
    const find = /^[ \t]+(\w+)[ \t]*(?::[ \t]*(?:\w+\.)?Mapped\[([^\n=]{1,200})\][ \t]*)?(?:=[ \t]*(?:\w+\.)?(?:Column|mapped_column)[ \t]*(\()|(?=\n|$))/gm;
    for (let m; (m = find.exec(c.body));) {
      const line = at(c.from + m.index + m[0].length - 1);
      if (!m[3]) { if (m[2] && !/^\s*(?:list|List|set|Set|["'])/.test(m[2]) && /^(?:Optional\[)?(?:int|str|bool|float|bytes|datetime|date|time|timedelta|Decimal|UUID|uuid|dict|decimal|intpk)\b/.test(m[2])) sqlalchemyColumn([], m[1], m[2], line, model); if (find.lastIndex === m.index) find.lastIndex++; continue; }
      const open = m.index + m[0].length - 1, end = closing(c.body, open);
      if (end < 0) break;
      find.lastIndex = end;
      sqlalchemyColumn(splitTop(c.body.slice(open + 1, end - 1)), m[1], m[2], line, model);
    }
    out.push(model);
  }
  const tables = /(?:\b(\w+)[ \t]*=[ \t]*)?(?<![\w.])(?:(?:db|sa|sqlalchemy)\.)?Table[ \t]*\(\s*(['"])([^'"\n]+)\2\s*,/g;
  for (let m; (m = tables.exec(s));) {
    const open = s.indexOf('(', m.index), end = closing(s, open);
    if (end < 0) break;
    tables.lastIndex = end;
    const model = { o: 'model', orm: 'SQLAlchemy', m: m[1] || m[3], t: literalName(m[3]) || m[3], l: at(m.index), cols: [], fks: [], uniques: [] };
    for (const a of splitTop(s.slice(open + 1, end - 1), open + 1)) {
      const c = /^(?:\w+\.)?Column\s*\(/.exec(a.s);
      if (c) sqlalchemyColumn(splitTop(a.s.slice(c[0].length, -1)), '', null, at(a.i), model);
    }
    if (model.cols.length) out.push(model);
  }
  return out;
}

/** Django: class Order(models.Model) with its fields; the table is app_order unless Meta names it. */
function djangoModels(s, at, file) {
  const dirs = file.split('/').slice(0, -1);
  if (dirs[dirs.length - 1] === 'models') dirs.pop();
  const app = dirs[dirs.length - 1] || 'app', out = [];
  for (const c of pythonClasses(s)) {
    if (!c.bases || /^[ \t]+abstract[ \t]*=[ \t]*True/m.test(c.body) || /^[ \t]+proxy[ \t]*=[ \t]*True/m.test(c.body)) continue;
    const model = { o: 'model', orm: 'Django', m: c.name, app, t: (/^[ \t]+db_table[ \t]*=[ \t]*(['"])([^'"\n]+)\1/m.exec(c.body)?.[2].replace(/"/g, '') || `${app}_${c.name.toLowerCase()}`).slice(0, MAX_NAME), l: at(c.i), cols: [], fks: [], uniques: [] };
    const find = /^[ \t]+(\w+)[ \t]*(?::[^\n=]{1,120})?=[ \t]*models\.(\w*Field|ForeignKey)[ \t]*\(/gm;
    let fields = 0;
    for (let m; (m = find.exec(c.body));) {
      const open = m.index + m[0].length - 1, end = closing(c.body, open);
      if (end < 0) break;
      find.lastIndex = end;
      fields++;
      if (m[2] === 'ManyToManyField') continue;
      const args = splitTop(c.body.slice(open + 1, end - 1)), line = at(c.from + open);
      const link = m[2] === 'ForeignKey' || m[2] === 'OneToOneField';
      const pk = kw(args, 'primary_key') === 'True', n = str(kw(args, 'db_column') || '') || (link ? `${m[1]}_id` : m[1]);
      model.cols.push({ n, t: link ? '' : typeName(m[2].replace(/Field$/, '')), ...(pk ? { pk: 1 } : {}), ...(m[2] === 'OneToOneField' || kw(args, 'unique') === 'True' ? { u: 1 } : {}), ...(kw(args, 'null') === 'True' ? {} : { nn: 1 }), l: line });
      if (!link) continue;
      const to = kw(args, 'to') || args[0]?.s || '';
      const target = str(to) || (/AUTH_USER_MODEL|get_user_model/.test(to) ? 'auth.User' : /^[\w.]+$/.test(to) ? to.split('.').pop() : '');
      if (target) model.fks.push({ c: [n], m: target === 'self' ? c.name : target, rc: [], l: line });
    }
    if (!fields || (!/\bmodels\.Model\b/.test(c.bases) && !model.cols.length)) continue;
    if (!model.cols.some((x) => x.pk)) model.cols.unshift({ n: 'id', t: 'auto', pk: 1, nn: 1, l: model.l });
    out.push(model);
  }
  return out;
}

/** What one file says about the project's tables, in the order it says it. `f` has path, lang and category. */
/**
 * Prisma: `model Order { … }` in schema.prisma. A field typed with another model is a relation, not a column; two lists
 * facing each other are the join table Prisma makes (_OrderToTag, with columns A and B).
 */
const PRISMA_TYPE = /^(?:String|Boolean|Int|BigInt|Float|Decimal|DateTime|Json|Bytes|Unsupported)$/;
function prismaModels(src) {
  // comments and the inside of strings can hold brackets, and a default can hold a secret: only names are read from them
  const s = src.replace(/"(?:[^"\\\n]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (x) => (x[0] === '"' ? x : blank(x)));
  const at = lineIndex(s), out = [], blocks = [];
  for (const m of s.matchAll(/^[ \t]*(model|view|enum)[ \t]+(\w+)[ \t]*\{([^}]*(?:\}(?!\s*(?:\n|$))[^}]*){0,20})\}/gm)) blocks.push({ kind: m[1], name: m[2], body: m[3], i: m.index, from: m.index + m[0].indexOf('{') + 1 });
  const enums = new Set(blocks.filter((b) => b.kind === 'enum').map((b) => b.name));
  const mapped = (text) => /\bmap\(\s*(?:name\s*:\s*)?"([^"\n]{1,120})"/.exec(text)?.[1];
  const list = (text, key) => (new RegExp(`\\b${key}\\s*:\\s*\\[([^\\]]{0,500})\\]`).exec(text)?.[1].match(/\w+(?=\s*(?:\([^)]*\))?\s*(?:,|$))/g)) || [];
  const relationName = (f) => /@relation\s*\(\s*(?:name\s*:\s*)?"([^"\n]{1,120})"/.exec(f.text)?.[1];
  const read = [];
  for (const b of blocks) {
    if (b.kind !== 'model') continue;
    const fields = [], whole = [];
    let i = b.from;
    for (const line of b.body.split('\n')) {
      const m = /^\s*(?:(@@\w+)(.*)|(\w+)\s+(\w+)(\[\])?(\?)?(.*))$/.exec(line.slice(0, 2000).trimEnd());
      if (m) (m[1] ? whole : fields).push(m[1] ? { n: m[1], text: m[2] } : { n: m[3], type: m[4], many: !!m[5], maybe: !!m[6], text: m[7], l: at(i + line.search(/\S/)) });
      i += line.length + 1;
    }
    const named = whole.find((w) => w.n === '@@map'), schema = /"([^"\n]{1,120})"/.exec(whole.find((w) => w.n === '@@schema')?.text || '')?.[1];
    const own = (named && /"([^"\n]{1,120})"/.exec(named.text)?.[1]) || b.name;
    read.push({ ...b, fields, whole, table: literalName(schema ? `${schema}.${own}` : own) || own, l: at(b.i + (/\S/.exec(s.slice(b.i, b.i + 200))?.index || 0)) });
  }
  const byModel = new Map(read.map((r) => [r.name, r]));
  const colOf = (r, n) => { const f = r?.fields.find((x) => x.n === n); return (f && mapped(f.text)) || n; };
  for (const r of read) {
    const keys = r.whole.filter((w) => w.n === '@@id').flatMap((w) => (/\[([^\]]{0,500})\]/.exec(w.text)?.[1].match(/\w+/g)) || []);
    const model = { o: 'model', orm: 'Prisma', m: r.name, t: r.table, l: r.l, cols: [], fks: [], uniques: r.whole.filter((w) => w.n === '@@unique').map((w) => ((/\[([^\]]{0,500})\]/.exec(w.text)?.[1].replace(/\([^)]*\)/g, '').match(/\w+/g)) || []).map((n) => colOf(r, n))).filter((u) => u.length) };
    for (const f of r.fields) {
      const relation = /@relation\s*\(/.test(f.text) && list(f.text, 'fields');
      if (relation?.length) {
        const to = byModel.get(f.type);
        model.fks.push({ c: relation.map((n) => colOf(r, n)), m: f.type, rc: list(f.text, 'references').map((n) => colOf(to, n)), l: f.l });
      } else if (!byModel.has(f.type)) {
        const db = /@db\.(\w+)(\(\s*[\d\s,]*\))?/.exec(f.text);
        const pk = /@id\b/.test(f.text) || keys.includes(f.n);
        const col = { n: mapped(f.text) || f.n, t: typeName(db ? db[1] + (db[2] || '') : f.type) + (f.many ? '[]' : ''), ...(pk ? { pk: 1 } : {}), ...(/@unique\b/.test(f.text) ? { u: 1 } : {}), ...(!f.maybe || pk ? { nn: 1 } : {}), l: f.l };
        if (col.n !== f.n) col.field = f.n;
        if (PRISMA_TYPE.test(f.type) || enums.has(f.type)) model.cols.push(col);
        // declared in another file of the schema, or nowhere: joinPrisma settles it
        else (model.open ??= []).push({ at: model.cols.length, type: f.type, col, l: f.l, ...(f.many ? { many: 1, name: relationName(f) } : {}) });
      }
    }
    out.push(model);
  }
  // the join tables: each pair of lists once, named after the two models in order, or after the relation
  const idType = (r) => out.find((x) => x.m === r.name)?.cols.filter((c) => c.pk) || [];
  const joins = new Set();
  for (const r of read) for (const f of r.fields) {
    const to = f.many && byModel.get(f.type);
    if (!to) continue;
    const name = relationName(f);
    const back = to.fields.find((x) => x !== f && x.many && x.type === r.name && relationName(x) === name);
    const [a, b] = [r, to].sort((x, y) => (x.name < y.name ? -1 : 1)), t = `_${name || `${a.name}To${b.name}`}`;
    if (!back || joins.has(t) || joins.size > 500) continue;
    joins.add(t);
    const [ka, kb] = [idType(a), idType(b)];
    if (ka.length !== 1 || kb.length !== 1) continue;
    out.push({ o: 'model', orm: 'Prisma', m: t, t, l: f.l, cols: [{ n: 'A', t: ka[0].t, nn: 1, l: f.l }, { n: 'B', t: kb[0].t, nn: 1, l: f.l }], fks: [{ c: ['A'], m: a.name, rc: [ka[0].n], l: f.l }, { c: ['B'], m: b.name, rc: [kb[0].n], l: f.l }], uniques: [['A', 'B']] });
  }
  for (const name of enums) out.push({ o: 'enum', n: name });
  return out;
}

/**
 * One Prisma schema can be split over several files in a folder: settle what each file couldn't on its own, which is
 * columns typed with an enum from another file, and links and join tables between models in two files.
 */
function joinPrisma(files) {
  const dir = (f) => f.path.slice(0, f.path.lastIndexOf('/') + 1);
  const near = (a, b) => dir(a).startsWith(dir(b)) || dir(b).startsWith(dir(a));
  const models = new Map(), enums = new Map();
  const add = (map, name, x) => { if (!map.has(name)) map.set(name, []); if (map.get(name).length < 50) map.get(name).push(x); };
  for (const f of files) for (const x of f.tables) { if (x.o === 'enum') add(enums, x.n, f); else if (x.orm === 'Prisma') add(models, x.m, { f, x }); }
  const pk = (x) => { const k = x.cols.filter((c) => c.pk); return k.length === 1 ? k[0] : null; };
  const joins = new Set();
  return files.map((f) => {
    if (!f.tables.some((x) => x.o === 'enum' || x.orm === 'Prisma')) return f;
    const tables = [];
    for (const x of f.tables) {
      if (x.o === 'enum') continue;
      if (x.orm !== 'Prisma') { tables.push(x); continue; }
      const find = (name) => models.get(name)?.find((y) => near(f, y.f));
      const cols = [...x.cols];
      let shift = 0;
      for (const o of x.open || []) {
        const to = find(o.type);
        if (!to) { if (enums.get(o.type)?.some((y) => near(f, y))) cols.splice(o.at + shift++, 0, o.col); continue; }
        if (!o.many || !to.x.open?.some((y) => y.many && y.type === x.m && y.name === o.name)) continue;
        const [a, b] = [{ f, x }, to].sort((p, q) => (p.x.m < q.x.m ? -1 : 1)), t = `_${o.name || `${a.x.m}To${b.x.m}`}`, seen = `${a.f.path} ${t}`;
        const [ka, kb] = [pk(a.x), pk(b.x)];
        if (joins.has(seen) || joins.size > 500 || !ka || !kb) continue;
        joins.add(seen);
        tables.push({ o: 'model', orm: 'Prisma', m: t, t, l: o.l, cols: [{ n: 'A', t: ka.t, nn: 1, l: o.l }, { n: 'B', t: kb.t, nn: 1, l: o.l }], fks: [{ c: ['A'], m: a.x.m, rc: [ka.n], l: o.l }, { c: ['B'], m: b.x.m, rc: [kb.n], l: o.l }], uniques: [['A', 'B']] });
      }
      // a link to a model in another file names its fields, which can have other names in the database
      const fks = x.fks.map((fk) => { const to = find(fk.m); return !to || to.f === f ? fk : { ...fk, rc: fk.rc.map((n) => to.x.cols.find((c) => c.field === n)?.n || n) }; });
      tables.push({ ...x, cols, fks });
    }
    return { ...f, tables };
  });
}

export function findTables(src, f) {
  if (TEST_FILE.test(f.path) || EXAMPLE_FILE.test(f.path)) return [];
  if (f.lang === 'sql') return /(?:^|[._/-])(?:down|undo|rollback)\.sql$/i.test(f.path) ? [] : sqlSteps(src);
  if (f.lang === 'typescript' || f.lang === 'javascript') {
    if (/['"]drizzle-orm\//.test(src)) return drizzleModels(src);
    return /['"]typeorm['"]/.test(src) && src.includes('@Entity') ? typeormModels(src) : [];
  }
  if (/\.prisma$/.test(f.path)) return prismaModels(src);
  if (f.lang === 'python') {
    const alchemy = /\bsqlalchemy\b|\bdb\.Model\b|__tablename__/i.test(src), django = /\bdjango\.(?:contrib\.gis\.)?db\b/.test(src) && !/(^|\/)migrations\//.test(f.path);
    if (!alchemy && !django) return [];
    const s = stripPython(src), at = lineIndex(s);
    return [...(alchemy ? sqlalchemyModels(s, at) : []), ...(django ? djangoModels(s, at, f.path) : [])];
  }
  return [];
}

// ---------- the model ----------

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const key = (name) => name.toLowerCase();
const same = (a, b) => key(a) === key(b);

/** Puts a file's columns, keys and links on a table; a column or link already there stays as it is. */
function extend(table, step, file) {
  for (const c of step.cols) if (c.n && !table.cols.some((x) => same(x.n, c.n))) table.cols.push({ ...c });
  const col = (n) => table.cols.find((x) => same(x.n, n) || (x.p && x.p === n));
  if (step.pk) { table.pk = step.pk; for (const n of step.pk) { const c = col(n); if (c) { c.pk = 1; c.nn = 1; } } }
  for (const u of step.uniques) table.uniques.push(u.map((n) => col(n)?.n || n));
  for (const fk of step.fks) {
    if (!fk.t && !fk.m) continue;
    if (fk.add && !col(fk.add.n)) table.cols.push({ ...fk.add });
    else if (fk.add?.u) col(fk.add.n).u = 1;
    const c = fk.c.map((n) => col(n)?.n || n);
    const { add, ...rest } = fk;
    if (!table.fks.some((x) => x.t === fk.t && x.m === fk.m && x.c.join('\0') === c.join('\0'))) table.fks.push({ ...rest, c, f: file });
  }
}

function replaySql(files) {
  const tables = new Map(), dropped = new Set();
  for (const f of files) for (const x of f.tables) {
    if (x.o === 'model') continue;
    const k = key(x.t), t = tables.get(k);
    if (x.o === 'create') {
      if (t) continue;
      const made = { name: x.t, f: f.path, l: x.l, from: 'SQL', cols: [], fks: [], uniques: [] };
      extend(made, x, f.path);
      tables.set(k, made);
      dropped.delete(k);
    } else if (!t) continue; // changes to a table made somewhere else (Supabase's own, or outside the migrations)
    else if (x.o === 'add') extend(t, x, f.path);
    else if (x.o === 'drop') { tables.delete(k); dropped.add(k); }
    else if (x.o === 'unique') t.uniques.push(x.c);
    else if (x.o === 'rename') {
      // RENAME TO takes a bare name: the table stays in its schema
      const schema = t.name.includes('.') && !x.to.includes('.') ? `${t.name.split('.')[0]}.` : '', to = schema + x.to;
      if (tables.has(key(to))) continue;
      tables.delete(k);
      t.name = to;
      tables.set(key(to), t);
      dropped.delete(key(to));
      for (const other of tables.values()) for (const fk of other.fks) if (same(fk.t, x.t)) fk.t = to;
    } else if (x.o === 'dropfk') {
      t.fks = t.fks.filter((fk) => !same(fk.name || `${t.name.split('.').pop()}_${fk.c.join('_')}_fkey`, x.name));
    } else if (x.o === 'dropcol') {
      t.cols = t.cols.filter((c) => !same(c.n, x.c));
      t.fks = t.fks.filter((fk) => !fk.c.some((c) => same(c, x.c)));
      t.uniques = t.uniques.filter((u) => !u.some((c) => same(c, x.c)));
    } else {
      const c = t.cols.find((v) => same(v.n, x.c));
      if (!c) continue;
      if (x.type) c.t = x.type;
      if (x.nn === 1) c.nn = 1; else if (x.nn === 0 && !c.pk) delete c.nn;
      if (!x.to || x.to === c.n) continue;
      const swap = (list) => list.map((n) => (same(n, x.c) ? x.to : n));
      for (const fk of t.fks) fk.c = swap(fk.c);
      for (const other of tables.values()) for (const fk of other.fks) if (same(fk.t, t.name)) fk.rc = swap(fk.rc);
      t.uniques = t.uniques.map(swap);
      if (t.pk) t.pk = swap(t.pk);
      c.n = x.to;
    }
  }
  return { tables, dropped };
}

/**
 * The tables and relations of the mapped files (`files`: scan entries with `path`, `repo` and `tables`). Repos are kept
 * apart. A table named by a link but declared nowhere (Supabase's auth.users) is kept as an outside one.
 */
export function buildDataModel(files) {
  const byRepo = new Map();
  for (const f of files) if (f.tables?.length) { const r = f.repo ?? ''; if (!byRepo.has(r)) byRepo.set(r, []); byRepo.get(r).push(f); }
  const tables = [], relations = [];
  for (const repo of [...byRepo.keys()].sort(byText)) {
    const list = joinPrisma(byRepo.get(repo).sort((a, b) => byText(a.path, b.path)));
    const { tables: made, dropped } = replaySql(list);
    // models: a table SQL already made is the same table, so its box is the SQL one
    const models = [];
    for (const f of list) for (const x of f.tables) {
      if (x.o !== 'model') continue;
      let t = made.get(key(x.t));
      if (!t) { t = { name: x.t, f: f.path, l: x.l, from: x.orm, cols: [], fks: [], uniques: [] }; extend(t, x, f.path); made.set(key(x.t), t); }
      models.push({ ...x, file: f.path, table: t });
    }
    const modelOf = (fk, table) => {
      const [name, app] = fk.m.split('.').reverse();
      const all = models.filter((x) => x.m === name && (!app || x.app === app));
      return (all.find((x) => x.file === fk.f) || all.find((x) => x.orm === table.from) || all[0]) ?? null;
    };
    // ids are the table names; with tables in several repos, each one's repo goes in front
    const idOf = (name) => (byRepo.size > 1 ? `${repo}:${key(name)}` : key(name));
    const outside = new Map();
    for (const t of [...made.values()]) {
      const keyed = new Set(t.fks.flatMap((fk) => fk.c.map(key)));
      const alone = new Set(t.uniques.filter((u) => u.length === 1).map((u) => key(u[0])));
      const pks = t.cols.filter((c) => c.pk);
      tables.push({
        id: idOf(t.name), name: t.name, f: t.f, l: t.l, from: t.from,
        cols: t.cols.map((c) => ({ n: c.n, t: c.t, ...(c.pk ? { pk: 1 } : {}), ...(keyed.has(key(c.n)) ? { fk: 1 } : {}), ...(c.u || alone.has(key(c.n)) ? { u: 1 } : {}), ...(c.nn ? { nn: 1 } : {}), l: c.l })),
      });
      for (const fk of t.fks) {
        const cols = fk.c.map((n) => t.cols.find((c) => same(c.n, n))).filter(Boolean);
        if (!cols.length || cols.length !== fk.c.length) continue;
        const model = fk.m ? modelOf(fk, t) : null;
        const name = fk.m ? model?.table.name || fk.m.replace('.', '_').toLowerCase() : fk.t;
        const target = made.get(key(name));
        if (!target && dropped.has(key(name))) continue; // the table is gone, and its links with it
        if (!target && !outside.has(key(name))) outside.set(key(name), { id: idOf(name), name, external: true, cols: [] });
        const props = model?.cols || [];
        const rc = fk.rc.map((n) => props.find((c) => c.p === n)?.n || n);
        // one row on this side when the link's columns can't repeat: they are the whole key, or unique together
        const set = new Set(cols.map((c) => key(c.n)));
        const covers = (list) => list.length > 0 && list.every((n) => set.has(key(n)));
        const one = covers(pks.map((c) => c.n)) || cols.some((c) => c.u) || t.uniques.some(covers);
        relations.push({ from: idOf(t.name), to: idOf(name), cols: cols.map((c) => c.n), refs: rc.length ? rc : (target?.cols.filter((c) => c.pk).map((c) => c.n) || []), ...(one ? { one: 1 } : {}), ...(cols.some((c) => !c.nn) ? { optional: 1 } : {}), f: fk.f, l: fk.l });
      }
    }
    tables.push(...outside.values());
  }
  tables.sort((a, b) => byText(a.id, b.id));
  relations.sort((a, b) => byText(a.from, b.from) || byText(a.cols.join(), b.cols.join()) || byText(a.to, b.to));
  return { tables, relations };
}
