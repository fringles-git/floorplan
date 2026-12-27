// Spring's endpoints (Java and Kotlin): @GetMapping("/{id}") under its controller's @RequestMapping("/orders"). A
// mapping may name no address (it answers at the controller's), several ({"/a", "/b"}), or name it after other settings.
import { callArgs } from './common.mjs';

const STRING = /"((?:[^"\\\n]|\\.){0,500})"/g;

/** What a mapping's brackets say: its addresses ([''] when it names none, null when they're not written here), and its methods. */
function mapping(code, open) {
  const args = code[open] === '(' ? callArgs(code, open + 1, 4000) : [];
  if (!args) return { paths: null, methods: [], end: open };
  let paths = [''], methods = [];
  for (const arg of args) {
    const named = /^\s*(\w+)\s*=(?!=)/.exec(arg);
    if (named?.[1] === 'method') methods = [...arg.matchAll(/\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)].map((m) => m[1]);
    if (named && named[1] !== 'value' && named[1] !== 'path') continue;
    const value = arg.slice(named ? named[0].length : 0);
    const strings = [...value.matchAll(STRING)].map((m) => m[1]);
    // "/orders" or a list of them; anything else (a constant, "/a" + ID) isn't an address this can read
    paths = strings.length && /^[\s,{}[\]]*(?:arrayOf\s*\(\s*)?[\s,)\]}]*$/.test(value.replace(STRING, '')) ? strings : null;
  }
  return { paths, methods, end: code[open] === '(' ? args.end + 1 : open };
}

const join = (a, b) => (b ? `${a.replace(/\/+$/, '')}/${b.replace(/^\/+/, '')}` : a);

export function springRoutes(code, at) {
  const routes = [], controllers = []; // { at, paths }: from here on, a mapping is under these
  // a class at the start of a line begins afresh (one inside a controller doesn't: a request's own type, say)
  for (const m of code.matchAll(/^(?:(?:public|final|abstract|open|internal|sealed|data|private)[ \t]+){0,5}(?:class|interface)[ \t]+\w/gm)) controllers.push({ at: m.index, paths: [''] });
  const found = [];
  for (const m of code.matchAll(/(?<![\w"'])@(Get|Post|Put|Patch|Delete|Request)Mapping\b[ \t]*/g)) {
    const open = m.index + m[0].length, map = mapping(code, open);
    // on a class: only other annotations and modifiers stand between them
    const after = m[1] === 'Request' && /^\s*(?:@[\w.]{1,100}(?:\((?:[^()"]|"(?:[^"\\\n]|\\.){0,300}"|\([^()]{0,300}\)){0,500}\))?\s*){0,20}(?:(?:public|final|abstract|open|internal|sealed|private)\s+){0,5}(?:class|interface)\s+\w/.exec(code.slice(map.end, map.end + 3000));
    if (after) controllers.push({ at: map.end + after[0].length, paths: map.paths });
    else found.push({ verb: m[1], index: m.index, ...map });
  }
  controllers.sort((a, b) => a.at - b.at);
  let k = -1;
  for (const f of found) {
    while (k + 1 < controllers.length && controllers[k + 1].at < f.index) k++;
    const under = k < 0 ? [''] : controllers[k].paths || [''];
    if (!f.paths) continue;
    for (const method of f.verb !== 'Request' ? [f.verb.toUpperCase()] : f.methods.length ? f.methods : ['ANY']) {
      for (const base of under.slice(0, 10)) for (const p of f.paths.slice(0, 20)) routes.push({ method, path: '/' + join(base, p).replace(/^\/+/, ''), var: null, line: at(f.index) });
    }
  }
  return routes;
}
