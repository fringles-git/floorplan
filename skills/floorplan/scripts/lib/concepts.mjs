// Common patterns a newcomer meets in code, found by reading lines: which pattern, and the first line it shows
// up on. Nothing from the source is kept. The words that explain each one live in assets/ui/45-concepts.js.
// Every expression is bounded and long lines are skipped, so a hostile file can't make this slow.
const RULES = [
  ['middleware', /\b(?:app|router|server)\.use\(|\bNextResponse\.next\(|@app\.middleware\b|\badd_middleware\(|^\s{0,20}MIDDLEWARE\s{0,10}=/],
  ['webhook', /\bconstructEvent(?:Async)?\(|["'`]\/[\w/-]{0,60}webhooks?\b|\bwebhook[_-]?(?:secret|signature)\b/i],
  ['scheduled', /\bcron\.schedule\(|\bschedule\.every\(|\bonSchedule\(|@Cron\(|@Scheduled\(|\bpubsub\.schedule\(|"crons"\s{0,10}:/],
  ['auth-guard', /\brequire(?:Auth|User|Session|Login)\b|\bgetServerSession\(|@login_required\b|\[Authorize\b|\bDepends\(\s{0,10}get_current_user|\bauth\.getUser\(/],
  ['rls', /\benable\s{1,10}row\s{1,10}level\s{1,10}security\b|\bcreate\s{1,10}policy\b/i],
  ['optimistic', /\buseOptimistic\b|\bonMutate\s{0,10}[:(]|\boptimistic(?:Data|Update|Response)\b/],
  ['cache', /@(?:lru_)?cache\b|\bunstable_cache\(|\brevalidate(?:Path|Tag)\(|\bredis\.(?:get|set|setex)\(|\bstale-while-revalidate\b/],
  ['retry', /\b(?:pRetry|withRetry|retryWithBackoff)\s{0,10}\(|@retry\b|\bmaxRetries\b|\bfor\s{0,10}\(\s{0,10}let\s{1,10}(?:attempt|retry|tries)\b|\bfor\s{1,10}attempt\s{1,10}in\s{1,10}range\(/],
];

export const CONCEPT_IDS = RULES.map(([id]) => id);

const TEST_FILE = /(?:^|\/)(?:__tests__|__mocks__|tests?|spec|e2e|fixtures?)\/|\.(?:test|spec)\.[^/]+$|(?:^|\/)test_[^/]+$|_test\.[^/]+$/i;
const COMMENT = /^\s{0,200}(?:\/\/|\/\*|\*|#(?!\[)|--)/;

/** [{ c: concept id, l: 1-based line }], one per concept, in catalog order. */
export function findConcepts(src, filePath) {
  if (TEST_FILE.test(filePath)) return [];
  const found = new Map();
  const lines = src.split('\n');
  for (let i = 0; i < lines.length && found.size < RULES.length; i++) {
    const line = lines[i];
    if (line.length > 500 || COMMENT.test(line)) continue;
    for (const [id, re] of RULES) if (!found.has(id) && re.test(line)) found.set(id, i + 1);
  }
  return CONCEPT_IDS.filter((id) => found.has(id)).map((c) => ({ c, l: found.get(c) }));
}
