#!/usr/bin/env node
// The map's own "What's new" (Settings > About): the last releases of CHANGELOG.md, written to
// skills/floorplan/assets/whats-new.json so the page can show them without leaving for GitHub, and always for the version
// it was made with. Run it when releasing, after the changelog has its version; a test fails when it is out of date.
//
// usage: node tools/whats-new.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NEWS_FILE = path.join(ROOT, 'skills', 'floorplan', 'assets', 'whats-new.json');

/** The newest `count` releases: [{ version, date, items }]. An item is a top-level bullet, in Markdown, without its sub-bullets. */
export function readNews(count = 5) {
  const text = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n');
  return [...text.matchAll(/^## (\d+\.\d+\.\d+) \((\d{4}-\d{2}-\d{2})\)\n([\s\S]*?)(?=^## |(?![\s\S]))/gm)].slice(0, count)
    .map(([, version, date, body]) => ({ version, date, items: [...body.matchAll(/^- (.+)$/gm)].map((m) => m[1]) }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const news = readNews();
  fs.writeFileSync(NEWS_FILE, JSON.stringify(news, null, 1) + '\n');
  console.log(`✓ wrote what's new for ${news.map((r) => r.version).join(', ')}`);
}
