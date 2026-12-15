#!/usr/bin/env node
/**
 * Sync the browser-side BUILD stamp with package.json.version.
 *
 * lib/client.js runs inside DSH's browser module loader, so it cannot read
 * package.json at runtime. The Settings page therefore shows a literal BUILD
 * constant. This script rewrites that literal from package.json.version so the
 * displayed version is always the real released version instead of a frozen one.
 *
 * Invoked automatically by `npm pack` (prepack) and run manually before pushing
 * the GitHub source that the plugin market installs from.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const client = join(root, 'lib', 'client.js');

const before = readFileSync(client, 'utf8');
const re = /(const BUILD = ")([^"]*)(";)/;

if (!re.test(before)) {
  console.error('sync-version: cannot find the BUILD constant in lib/client.js');
  process.exit(1);
}

const after = before.replace(re, (_m, a, _old, b) => a + version + b);

if (before === after) {
  console.log(`sync-version: BUILD already ${version} (nothing to do)`);
} else {
  writeFileSync(client, after);
  console.log(`sync-version: BUILD ${before.match(re)[2]} -> ${version}`);
}
