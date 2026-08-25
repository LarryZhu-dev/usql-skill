import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const tuiDir = path.join(scriptsDir, 'tui');
const packageJson = JSON.parse(readFileSync(path.join(tuiDir, 'package.json'), 'utf8'));
const [major, minor] = process.versions.node.split('.').map(Number);
const quiet = process.argv.includes('--quiet');

const supported = (major === 20 && minor >= 17) || (major === 22 && minor >= 13) || (major === 23 && minor >= 5) || major >= 24;
if (!supported) {
  console.error(`Node.js 20.17+, 22.13+, 23.5+, or 24+ is required; found ${process.version}.`);
  process.exit(1);
}

const modulesDir = path.join(tuiDir, 'node_modules');
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const requiredPackages = ['@inquirer/prompts', '@napi-rs/keyring', 'chalk', 'ora'];
let ready = existsSync(modulesDir) && requiredPackages.every((name) => existsSync(path.join(modulesDir, ...name.split('/'), 'package.json')));

if (ready) {
  const imports = requiredPackages.map((name) => `import(${JSON.stringify(name)})`).join(',');
  const check = spawnSync(process.execPath, ['--input-type=module', '--eval', `await Promise.all([${imports}])`], {
    cwd: tuiDir,
    stdio: 'ignore',
  });
  ready = check.status === 0;
}

if (!ready) {
  if (!quiet) console.log(`Installing the local ${packageJson.name} UI dependencies...`);
  const command = existsSync(path.join(tuiDir, 'package-lock.json')) ? 'ci' : 'install';
  const install = spawnSync(npmCommand, [command, '--omit=dev', '--no-audit', '--no-fund'], {
    cwd: tuiDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (install.status !== 0) process.exit(install.status ?? 1);
}

if (!quiet) console.log('use-usql UI dependencies are ready.');
