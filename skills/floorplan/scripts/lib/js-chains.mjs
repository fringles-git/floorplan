// Express's chained routes: router.route('/orders').get(list).post(requireAuth, create). The address is written once,
// so everything that reads a route by the address in its own call (its endpoints, its sign-in checks) comes here.
import { callArgs } from './common.mjs';

const ROUTE = /(?<![\w$])([A-Za-z_$][\w$]{0,80})\s{0,100}\.\s{0,100}route\(\s{0,100}(["'`])(\/[^"'`\n]{0,500})\2\s{0,100}\)/g;
const LINK = /\s{0,200}\.\s{0,50}(get|post|put|patch|delete|all|options|head)\s{0,20}(?:<[^>(]{1,80}>)?\s{0,20}\(/y;

/**
 * Each endpoint of each chain, in comment-stripped code: { start (its verb's dot), receiver, path, method, args,
 * before }. `before` is what earlier .all(…) calls of the chain put in front of it; such a call isn't an endpoint.
 */
export function* routeChains(code) {
  // how much may be read again, so a file of unclosed chains isn't read once per chain
  let left = 4 * code.length + 200000;
  for (const m of code.matchAll(ROUTE)) {
    if (left < 0) return;
    const before = [];
    let held = null;
    LINK.lastIndex = m.index + m[0].length;
    for (let link; (link = LINK.exec(code));) {
      const args = callArgs(code, LINK.lastIndex, 20000);
      left -= (args ? args.end : Math.min(code.length, LINK.lastIndex + 20000)) - LINK.lastIndex;
      if (held) before.push(...held.args);
      held = null;
      if (!args) break;
      const one = { start: link.index + link[0].indexOf('.'), receiver: m[1], path: m[3], method: link[1].toUpperCase(), args: [...args], before: [...before] };
      if (one.method === 'ALL') held = one; else if (args.length) yield one;
      LINK.lastIndex = args.end + 1;
    }
    if (held?.args.length) yield held; // nothing after it: it answers
  }
}
