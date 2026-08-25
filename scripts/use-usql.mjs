#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const ensure = spawnSync(process.execPath, [path.join(scriptsDir, 'ensure-ui.mjs'), '--quiet'], { stdio: 'inherit' });
if (ensure.status !== 0) process.exit(ensure.status ?? 1);

const broker = spawnSync(process.execPath, [path.join(scriptsDir, 'tui', 'broker.mjs'), ...process.argv.slice(2)], {
  stdio: 'inherit',
});
process.exit(broker.status ?? 1);
