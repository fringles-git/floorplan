// Who may call a Spring endpoint (Java and Kotlin): the rules of its security filter chain, read in order with the
// first match winning, and the annotations on its method and class. An address the rules open with permitAll() is
// public on purpose; anyRequest().permitAll() checks no one. What can't be told is said so, never called protected.
import { callArgs } from './common.mjs';
import { stripCStyle, phpBudget as budget } from './extract.mjs';

const bareOf = (code) => code.replace(/"(?:[^"\\\n]|\\.)*"/g, (s) => '"' + ' '.repeat(s.length - 2) + '"');
const MATCHER = /\b(antMatchers?|mvcMatchers?|requestMatchers|pathMatchers|regexMatchers?|securityMatchers?|anyRequest|anyExchange|authorize)\s*\(/g;
const OPENS = /^(?:permitAll|anonymous)$/;
const LOCKS = /^(?:authenticated|fullyAuthenticated|rememberMe|denyAll|has(?:Any)?(?:Role|Authority|Roles|Authorities)|hasIpAddress|hasScope|hasAnyScope)$/;
const REFUSES = /(?<![=!]=\s{0,3}(?:HttpStatus\.|HttpServletResponse\.)?)\b(?:SC_)?UNAUTHORIZED\b|\b(?:sendError|setStatus|status)\s*\(\s*401\b|\bAuthenticationCredentialsNotFoundException\s*\(/;

/** Findings of one Java or Kotlin file: its endpoints' annotations, its filter chains, its filters. */
export function springFindings(src, at, routes) {
  const out = [];
  if (!/SecurityAutoConfiguration|Mapping\b|HttpSecurity|MethodSecurity|WebSecurity|\bFilter\b|HandlerInterceptor|OncePerRequestFilter|WebFilter|@Aspect|@interface|annotation\s+class/.test(src)) return out;
  const code = stripCStyle(src), bare = bareOf(code);
  for (const m of bare.matchAll(/@Enable(?:Global|Reactive)?MethodSecurity\b\s*/g)) {
    const args = bare[m.index + m[0].length] === '(' ? (callArgs(code, m.index + m[0].length + 1, 1000) || []).join(',') : '';
    const on = (k, byDefault) => { const x = new RegExp(`\\b${k}\\s*=\\s*(true|false)`).exec(args); return x ? x[1] === 'true' : byDefault; };
    out.push({ k: 'spring-method-security', pre: on('prePostEnabled', !/Global/.test(m[0])), secured: on('securedEnabled', false), jsr: on('jsr250Enabled', false) });
  }
  // an annotation of the project's that carries one of Spring's: @AdminOnly
  for (const m of [...bare.matchAll(/(?:@interface|\bannotation\s+class)\s+(\w+)/g)].slice(0, 50)) { const anns = annotationsAt(code, bare, m.index, m.index).filter((a) => CHECKS.test(a.n)); if (anns.length) out.push({ k: 'spring-meta', name: m[1], anns }); }
  if (REFUSES.test(code)) for (const m of [...bare.matchAll(/\bclass\s+(\w+)[^{]{0,500}/g)].slice(0, 20)) if (/\b(?:\w*Filter(?:Bean)?|HandlerInterceptor(?:Adapter)?)\b/.test(m[0].slice(m[0].indexOf(m[1]) + m[1].length)) || (annotationsAt(code, bare, m.index, m.index).some((a) => a.n === 'Aspect') && !/@annotation\s*\(|execution\s*\(\s*@|@within\s*\(/.test(code))) out.push({ k: 'spring-filter', name: m[1] });
  chains(code, bare, out);
  if (!routes.length) return out;
  const classes = [];
  for (const m of bare.matchAll(/^(?:(?:public|final|abstract|open|internal|sealed|data|private)[ \t]+){0,5}(?:class|interface)[ \t]+(\w+)/gm)) classes.push({ i: m.index, anns: annotationsAt(code, bare, m.index, m.index) });
  let k = -1;
  const spend = budget(bare.length); // a mapping in the brackets of another, thousands deep, isn't real code
  for (const m of bare.matchAll(/(?<![\w"'])@(?:Get|Post|Put|Patch|Delete|Request)Mapping\b/g)) {
    while (k + 1 < classes.length && classes[k + 1].i < m.index) k++;
    const { end, body } = signature(bare, m.index);
    if (!spend(end - m.index + 500)) break;
    out.push({ k: 'spring-route', line: at(m.index), anns: annotationsAt(code, bare, m.index, end), cls: classes[k]?.anns || [], ...(body && REFUSES.test(code.slice(body[0], body[1])) ? { inline: true } : {}) });
  }
  return out;
}

const CHECKS = /^(?:PreAuthorize|Secured|RolesAllowed|PermitAll|DenyAll)$/;

/** From a mapping to the end of the method it's on: { end, body: [from, to] }. */
function signature(bare, from) {
  let i = from, depth = 0;
  const stop = Math.min(bare.length, from + 4000);
  for (; i < stop; i++) {
    const c = bare[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (!depth && (c === '{' || c === ';' || c === '}' || (c === '=' && bare[i + 1] !== '='))) break;
  }
  if (bare[i] !== '{') return { end: i };
  return { end: i, body: [i, callArgs(bare, i + 1, 20000, '}')?.end ?? i] };
}

/** The annotations of the declaration around [from, to]: back to where the one before it ends. */
function annotationsAt(code, bare, from, to) {
  let i = from, depth = 0;
  for (const stop = Math.max(0, from - 3000); i > stop; i--) {
    const c = bare[i - 1];
    if (c === ')') depth++;
    else if (c === '(') { if (!depth) break; depth--; }
    else if (!depth && (c === ';' || c === '{' || c === '}')) break;
  }
  const out = [];
  for (const m of bare.slice(i, to).matchAll(/@(?:\w+\.)*([A-Z]\w*)\s*(\(?)/g)) {
    if (out.length >= 30) break;
    out.push({ n: m[1], a: m[2] ? (callArgs(code, i + m.index + m[0].length, 1000) || []).join(',') : '' });
  }
  return out;
}

/** The addresses a matcher names: { method, paths } or { unknown } when they aren't written here. */
function addresses(code, args) {
  let method = null; const paths = []; let unknown = false;
  for (const a of args) {
    const t = a.trim(), verb = /HttpMethod\.([A-Z]+)/.exec(t);
    const strings = [...t.matchAll(/"((?:[^"\\\n]|\\.){0,300})"/g)].map((m) => m[1]);
    if (verb) method = verb[1];
    if (strings.length) { paths.push(...strings); continue; }
    if (verb || /\b(?:PathRequest|EndpointRequest|StaticResourceRequest|DispatcherType)\b/.test(t)) { if (!verb) paths.push(null); continue; }
    // a list kept in a name: private static final String[] OPEN = { "/a", "/b" }
    const name = /^\*?(?:\w+\.)?([A-Za-z_]\w*)(?:\.toTypedArray\(\))?$/.exec(t)?.[1];
    const list = name && new RegExp(`\\b${name}\\s*(?::\\s*[\\w<>]+\\s*)?=\\s*([^;]{0,3000}?)(?:;|\\n\\s*\\n|\\)\\s*\\n)`).exec(code)?.[1];
    const found = list && /^\s*(?:new\s+String\s*\[\s*\]\s*)?(?:\{|"|arrayOf|listOf|List\.of)/.test(list) ? [...list.matchAll(/"((?:[^"\\\n]|\\.){0,300})"/g)].map((m) => m[1]) : [];
    if (found.length) paths.push(...found); else unknown = true;
  }
  return { method, paths: paths.filter((p) => p !== null), ...(unknown ? { unknown } : {}), ...(paths.includes(null) && paths.length === 1 ? { none: true } : {}) };
}

function chains(code, bare, out) {
  let after = 0;
  const before = out.length;
  for (const m of [...bare.matchAll(/\b(?:Server)?HttpSecurity\s+\w+|\b\w+\s*:\s*(?:Server)?HttpSecurity\b|\bWebSecurity\s+\w+/g)].slice(0, 30)) {
    if (m.index < after) continue;
    const { end, body } = signature(bare, bare.indexOf(')', m.index) + 1);
    let [from, to] = body || [];
    if (!body && bare[end] === '=') { from = end; const o = bare.indexOf('{', end); to = o > 0 ? callArgs(bare, o + 1, 40000, '}')?.end ?? 0 : 0; }
    if (!to || to <= from) continue;
    after = to;
    const text = bare.slice(from, to), real = code.slice(from, to);
    const anns = annotationsAt(code, bare, m.index, m.index).concat(annotationsAt(code, bare, bare.lastIndexOf('(', m.index), m.index));
    const order = /@Order\s*\(\s*(?:value\s*=\s*)?(-?\d+)/.exec(bare.slice(Math.max(0, m.index - 600), m.index).split(/[;}]/).pop());
    const chain = { k: 'spring-chain', line: 1, order: order ? +order[1] : 1e9, scope: null, rules: [], denies: /\bauthorizeHttpRequests\b/.test(text), sometimes: anns.some((a) => /^(?:Profile|Conditional\w*)$/.test(a.n)) };
    if (/^WebSecurity\s/.test(m[0]) || /^\s*\w*\s*->?\s*\w*\.ignoring/.test(text)) { chain.order = -1e9; chain.ignoring = true; }
    let waiting = [];
    for (const r of [...text.matchAll(MATCHER)].slice(0, 300)) {
      const args = callArgs(real, r.index + r[0].length, 4000);
      if (!args) { waiting.push({ unknown: true }); continue; }
      if (r[1] === 'authorize') { // Kotlin: authorize("/a/**", permitAll), authorize(anyRequest, authenticated)
        const access = args.at(-1)?.trim().match(/^\w+/)?.[0], where = args.slice(0, -1);
        chain.rules.push({ ...(where.length === 1 && /^\s*any(?:Request|Exchange)\s*$/.test(where[0]) || !where.length ? { any: true } : addresses(code, where)), access: OPENS.test(access) ? 'open' : LOCKS.test(access) ? 'locked' : 'unknown' });
        continue;
      }
      const next = /^\s*\)?\s*(?:\.\s*|;?\s*(?=\}|$))(\w*)\s*(\(?)/.exec(text.slice(args.end + 1, args.end + 300));
      const then = next?.[1] || '';
      const where = /^any/.test(r[1]) ? { any: true } : /^regex/.test(r[1]) ? { unknown: true } : addresses(code, args);
      if (/^securityMatcher/.test(r[1]) || (!/\bauthorize(?:HttpRequests|Requests|Exchange)\b/.test(text.slice(0, r.index)) && !chain.ignoring)) {
        if (args.length) chain.scope = [...(chain.scope || []), where];
        continue;
      }
      if (chain.ignoring) { chain.rules.push({ ...where, access: 'open' }); continue; }
      let access = OPENS.test(then) ? 'open' : LOCKS.test(then) ? 'locked' : null;
      if (then === 'access') { const how = callArgs(real, args.end + 1 + next[0].length, 1000)?.join(',') || ''; access = /permitAll|isAnonymous/.test(how) ? (/^\s*"\s*permitAll(?:\(\))?\s*"\s*$/.test(how) ? 'open' : 'unknown') : /has(?:Any)?(?:Role|Authority)|isAuthenticated|isFullyAuthenticated/.test(how) ? 'locked' : 'unknown'; }
      if (!access) { if (/^(?:antMatchers?|mvcMatchers?|requestMatchers|pathMatchers)$/.test(then)) waiting.push(where); else chain.rules.push({ ...where, access: 'unknown' }); continue; }
      for (const w of [...waiting, where]) chain.rules.push({ ...w, access });
      waiting = [];
    }
    // rules set somewhere else: authorizeHttpRequests(this::rules), or the whole thing handed to another class
    const http = /(\w+)\s*(?::\s*(?:Server)?HttpSecurity)?$/.exec(m[0])?.[1];
    if (!chain.rules.length && !chain.ignoring && (/\bauthorize(?:HttpRequests|Requests|Exchange)\b/.test(text) || new RegExp(`\\w\\(\\s*${/:/.test(m[0]) ? m[0].split(':')[0].trim() : http}\\s*[,)]`).test(text))) chain.unread = true;
    if (chain.rules.length || chain.scope || /\bauthorize(?:HttpRequests|Requests|Exchange)\b|SecurityFilterChain|SecurityWebFilterChain/.test(code)) out.push(chain);
  }
  // a chain made in a way this doesn't read is still a chain
  if (out.length === before && /\bSecurity(?:Web)?FilterChain\s+\w+\s*\(|\)\s*:\s*Security(?:Web)?FilterChain\b/.test(bare)) out.push({ k: 'spring-chain', order: 1e9, scope: null, rules: [], unread: true });
  if (/\bexclude\w*\s*=[^;]{0,1000}\bSecurityAutoConfiguration\b/.test(bare)) out.push({ k: 'spring-no-default' });
}

/** Does a rule's address cover a route's? yes, no, or maybe (/users/me against /users/{id}). */
function covers(pattern, route) {
  const p = pattern.split('/').filter(Boolean), r = route.split('/').filter(Boolean);
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '**' || /^\{\*/.test(p[i])) { if (i === p.length - 1) return true; return p.slice(i + 1).some((x) => r.includes(x)) ? null : false; }
    if (i >= r.length) return false;
    if (p[i] === '*' || /^\{[^}]*\}$/.test(p[i]) || p[i] === r[i] || /[{*]/.test(r[i])) continue;
    if (/[*?]/.test(p[i]) && new RegExp(`^${p[i].replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '[^/]*').replace(/\?/g, '.')}$`).test(r[i])) continue;
    return false;
  }
  return p.length === r.length;
}
// a rule for one address of the many a variable stands for (/users/me against /users/{id}) isn't about the endpoint
const exact = (pattern, route) => { const p = pattern.split('/').filter(Boolean), r = route.split('/').filter(Boolean); return p.every((x, i) => !/[{*]/.test(r[i] || '') || /[{*]/.test(x)); };

/** (route) -> { v: yes | public | maybe | no, name?, own? } for every Spring endpoint the scan found. */
export function springAccess(files, findings, read, suggests) {
  const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
  const builds = new Map(); // folder -> its build file's text
  const moduleOf = (p) => {
    for (let d = dirOf(p); ; d = dirOf(d)) {
      if (!builds.has(d)) builds.set(d, ['pom.xml', 'build.gradle', 'build.gradle.kts'].map((n) => read(d ? `${d}/${n}` : n)).find(Boolean) || '');
      if (builds.get(d)) return d;
      if (!d) return null;
    }
  };
  const byModule = new Map(), own = new Map(), meta = new Map();
  const of = (d) => { if (!byModule.has(d)) byModule.set(d, { chains: [], filters: [], method: null }); return byModule.get(d); };
  for (const f of files) {
    if (!/\.(?:java|kt)$/.test(f.path)) continue;
    let mod;
    for (const x of findings(f.path)) {
      if (!/^spring-/.test(x.k)) continue;
      mod ??= of(moduleOf(f.path));
      if (x.k === 'spring-chain') mod.chains.push(x);
      else if (x.k === 'spring-no-default') mod.noDefault = true;
      else if (x.k === 'spring-filter') mod.filters.push(x.name);
      else if (x.k === 'spring-method-security') mod.method = { pre: x.pre || mod.method?.pre, secured: x.secured || mod.method?.secured, jsr: x.jsr || mod.method?.jsr };
      else if (x.k === 'spring-meta') meta.set(x.name, x.anns);
      else if (x.k === 'spring-route') own.set(`${f.path}|${x.line}`, x);
    }
  }
  for (const m of byModule.values()) m.chains.sort((a, b) => a.order - b.order);

  // the annotations of a method, or else of its class
  const annotated = (anns, method) => {
    let unsure = null;
    for (const a of anns.flatMap((x) => meta.get(x.n) || [x])) {
      if (!CHECKS.test(a.n)) { if (!/^(?:AuthenticationPrincipal|RequestMapping|\w*Mapping|Transactional|\w*Role)$/.test(a.n) && suggests(a.n)) unsure ??= { v: 'maybe', name: `@${a.n}` }; continue; }
      const on = a.n === 'PreAuthorize' ? method?.pre : a.n === 'Secured' ? method?.secured : method?.jsr;
      if (!on) { unsure ??= { v: 'maybe', name: `@${a.n}` }; continue; }
      if (a.n === 'PermitAll' || /\b(?:permitAll|isAnonymous|IS_AUTHENTICATED_ANONYMOUSLY)\b/.test(a.a)) return { v: 'public' };
      return { v: 'yes', name: `@${a.n}` };
    }
    return unsure;
  };
  const byChain = (chains, method, path) => {
    for (const c of chains) {
      if (c.scope && !c.scope.some((s) => s.unknown || s.any || s.paths.some((p) => covers(p, path) !== false))) continue;
      if (c.unread || c.scope?.some((s) => s.unknown)) return { v: 'maybe' };
      let doubt = false;
      for (const r of c.rules) {
        if (r.none || (r.method && method !== 'ANY' && r.method !== method)) continue;
        if (r.any || (!r.paths?.length && !r.unknown) || r.paths?.some((p) => covers(p, path) && exact(p, path))) {
          if (r.access === 'unknown' || doubt || (r.method && method === 'ANY' && r.access === 'locked')) return { v: 'maybe' };
          if (r.access === 'locked') return { v: c.sometimes ? 'maybe' : 'yes' };
          return { v: r.any || r.paths?.every((p) => /^\/?\*\*$/.test(p)) ? 'no' : 'public' };
        }
        if (r.unknown || r.paths?.some((p) => covers(p, path) === null)) doubt = true;
      }
      if (c.ignoring) continue;
      return { v: doubt ? 'maybe' : c.denies ? 'yes' : 'no' };
    }
    return chains.some((c) => !c.ignoring) ? { v: 'no' } : null;
  };

  return (r) => {
    const x = own.get(`${r.file}|${r.line}`);
    if (!x) return null;
    const dir = moduleOf(r.file), mod = of(dir), build = builds.get(dir) || '';
    // the rules may be in a module this one builds on
    const near = mod.chains.length || dir === null ? [mod] : [mod, ...[...byModule].filter(([d]) => d && d !== dir && new RegExp(`[:>"'/]${d.split('/').pop().replace(/[^\w-]/g, '.')}\\b`).test(build)).map(([, m]) => m)];
    const chains = near.flatMap((m) => m.chains), method = near.map((m) => m.method).find(Boolean);
    const said = annotated(x.anns, method) || annotated(x.cls, method);
    if (said?.v === 'yes') return said;
    if (x.inline) return { v: 'yes', own: true };
    let c = byChain(chains, r.method, r.path);
    // Spring Boot locks every address when its security starter is there and nothing is set up
    if (!c && /spring-boot-starter-security|spring-boot-starter-oauth2-resource-server/.test(build)) {
      mod.noDefault ??= ['properties', 'yml', 'yaml'].some((x) => /\bSecurityAutoConfiguration\b/.test(read(`${dir ? dir + '/' : ''}src/main/resources/application.${x}`) || ''));
      // rules elsewhere in the project may be the ones that count
      if (!mod.noDefault) c = { v: [...byModule.values()].some((m) => m.chains.length) ? 'maybe' : 'yes' };
    }
    if (c?.v === 'yes') return c;
    if (said) return said;
    if (c?.v === 'public') return c;
    if (c?.v === 'maybe') return { v: 'maybe', name: 'the rules in its security configuration' };
    const filter = near.flatMap((m) => m.filters)[0];
    return filter ? { v: 'maybe', name: filter } : { v: 'no' };
  };
}
