// Step 8: Cursor, GitHub Copilot, Gemini CLI and OpenCode find the same skill the Claude Code and Codex plugins
// ship. Each adapter is a few lines that point at skills/floorplan; none carries logic, hooks or a server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './helpers.mjs';

/** Relative paths of every file under dir. */
const allFiles = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => path.relative(dir, path.join(e.parentPath ?? e.path, e.name)).replace(/\\/g, '/'));

const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
const json = (p) => JSON.parse(read(p));
const plugin = json('.claude-plugin/plugin.json');
const FIELDS = ['author', 'description', 'homepage', 'keywords', 'license', 'name', 'repository', 'skills', 'version'];
const ADAPTERS = {
  '.cursor-plugin/plugin.json': [...FIELDS, 'displayName'].sort(),
  '.copilot-plugin/plugin.json': FIELDS,
  'gemini-extension.json': ['description', 'name', 'version'],
};

for (const [file, keys] of Object.entries(ADAPTERS)) {
  test(`${file} names this plugin and this version, and nothing that runs`, () => {
    const m = json(file);
    assert.deepEqual(Object.keys(m).sort(), keys, 'only these keys: no hooks, commands, agents or servers');
    assert.equal(m.name, plugin.name);
    assert.equal(m.version, plugin.version, 'bump every manifest together');
    assert.equal(m.description, plugin.description);
    if ('skills' in m) {
      assert.equal(m.skills, './skills/');
      assert.ok(fs.existsSync(path.join(REPO, 'skills', 'floorplan', 'SKILL.md')), 'the folder it points at holds the skill');
    }
    for (const k of ['hooks', 'mcpServers', 'mcp', 'commands', 'agents', 'lspServers', 'contextFileName', 'settings']) assert.equal(m[k], undefined, k);
    // links only to this project's own pages, never to something downloaded
    const urls = JSON.stringify(m).match(/https?:\/\/[^"\s]+/g) || [];
    for (const u of urls) assert.match(u, /^https:\/\/github\.com\/haydenschmitty(\/floorplan(\/|$)|$)/, u);
  });
}

test('the OpenCode note is only instructions: a copy, no download, no script', () => {
  const text = read('.opencode/INSTALL.md');
  assert.ok(text.split('\n').length < 30, 'short');
  assert.doesNotMatch(text, /curl|wget|iwr|Invoke-WebRequest|\| *(ba)?sh|npm |npx |pnpm|git clone/i);
  assert.doesNotMatch(text, /https?:\/\//);
  assert.deepEqual(allFiles(path.join(REPO, '.opencode')), ['INSTALL.md']);
});

test('there is one skill: no copy of it under any platform folder', () => {
  const all = allFiles(REPO).filter((f) => !/^(floorplan-artifacts|\.git|node_modules|\.claude)\//.test(f));
  assert.deepEqual(all.filter((f) => /(^|\/)SKILL\.md$/.test(f)), ['skills/floorplan/SKILL.md']);
  const platform = all.filter((f) => /^\.(cursor-plugin|copilot-plugin|opencode|codex-plugin|claude-plugin|agents)\//.test(f));
  assert.ok(!platform.some((f) => /\.(mjs|js|cjs|ts|sh|ps1|py|html)$/.test(f)), 'no code in an adapter folder');
  assert.deepEqual(platform.filter((f) => /^\.(cursor-plugin|copilot-plugin)\//.test(f)).sort(), ['.copilot-plugin/plugin.json', '.cursor-plugin/plugin.json']);
});

test('no adapter folder holds hooks or MCP/LSP configuration', () => {
  const all = allFiles(REPO).filter((f) => !/^(floorplan-artifacts|\.git|node_modules|\.claude)\//.test(f));
  assert.deepEqual(all.filter((f) => /(^|\/)(hooks(\.json)?|\.mcp\.json|mcp\.json|\.lsp\.json|\.cursor\/mcp\.json|opencode\.json|settings\.json)$/.test(f) || /(^|\/)hooks\//.test(f)), []);
});

test('the checksum list covers every adapter, so an installed copy can be checked', () => {
  const list = read('tools/checksums.mjs');
  for (const part of ['.cursor-plugin', '.copilot-plugin', '.opencode', 'gemini-extension.json']) assert.ok(list.includes(`'${part}'`), part);
});
