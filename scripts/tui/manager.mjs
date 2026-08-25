import { confirm, input, password, select } from '@inquirer/prompts';
import chalk from 'chalk';
import ora from 'ora';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ESC = Symbol('escape');
const tuiDir = path.dirname(fileURLToPath(import.meta.url));
const brokerPath = path.join(tuiDir, 'broker.mjs');
const node = process.execPath;
const profilesPath = process.env.USE_USQL_PROFILES
  ? path.resolve(process.env.USE_USQL_PROFILES)
  : process.platform === 'win32'
    ? path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'use-usql', 'profiles.json')
    : path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'), 'use-usql', 'profiles.json');

function loadData() {
  if (!existsSync(profilesPath)) return { version: 1, profiles: {} };
  const data = JSON.parse(readFileSync(profilesPath, 'utf8'));
  if (data.version !== 1 || !data.profiles || typeof data.profiles !== 'object') {
    throw new Error(`Invalid profile file: ${profilesPath}`);
  }
  return data;
}

function saveData(data) {
  mkdirSync(path.dirname(profilesPath), { recursive: true });
  const temporary = `${profilesPath}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  renameSync(temporary, profilesPath);
}

function credentialExists(name) {
  if (!name) return false;
  const result = spawnSync(node, [brokerPath, 'credential', 'exists', '--name', name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  throw new Error(result.stderr?.trim() || 'The OS keyring is unavailable.');
}

function storeCredential(name, secret) {
  const result = spawnSync(node, [brokerPath, 'credential', 'set', '--name', name, '--stdin'], {
    input: secret,
    encoding: 'utf8',
    stdio: ['pipe', 'ignore', 'pipe'],
  });
  if (result.status !== 0) throw new Error(result.stderr?.trim() || 'Could not store the password.');
}

function deleteCredential(name) {
  const result = spawnSync(node, [brokerPath, 'credential', 'delete', '--name', name], {
    encoding: 'utf8',
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  if (result.status !== 0) throw new Error(result.stderr?.trim() || 'Could not delete the password.');
}

async function escapable(prompt, config) {
  const controller = new AbortController();
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.resume();
  // Recreate the keypress bridge for every prompt. On native Windows
  // consoles, reusing the bridge after a nested menu returns can leave the
  // parent prompt listening to a stale readline state.
  process.stdin.removeAllListeners('keypress');
  readline.emitKeypressEvents(process.stdin);
  const onKeypress = (_text, key) => {
    if (key?.name === 'escape') controller.abort();
  };
  process.stdin.on('keypress', onKeypress);
  try {
    return await prompt(config, { signal: controller.signal, clearPromptOnDone: true });
  } catch (error) {
    if (controller.signal.aborted || error?.name === 'AbortPromptError') return ESC;
    if (error?.name === 'ExitPromptError') process.exit(0);
    throw error;
  } finally {
    process.stdin.off('keypress', onKeypress);
  }
}

function clearAndTitle(title) {
  console.clear();
  console.log(chalk.bold.cyan(title));
  console.log(chalk.dim('Use arrow keys and Enter. Press Esc to go back.\n'));
}

function profileSummary(name, profile) {
  const endpoint = profile.hostname ? `${profile.hostname}:${profile.port || '?'}` : 'not configured';
  return `${name}  ${profile.username || '?'}@${endpoint}`;
}

function showProfile(name, profile) {
  clearAndTitle(`Database profile: ${name}`);
  const rows = [
    ['Protocol', profile.protocol || ''],
    ['Username', profile.username || ''],
    ['Hostname', profile.hostname || ''],
    ['Port', profile.port || ''],
    ['Options', JSON.stringify(profile.options ?? {})],
    ['Password', credentialExists(profile.credential || name) ? chalk.green('stored') : chalk.yellow('not stored')],
  ];
  const width = Math.max(...rows.map(([label]) => label.length));
  for (const [label, value] of rows) console.log(`${chalk.dim(label.padEnd(width))}  ${value}`);
  console.log();
}

async function askText(message, current, validate) {
  return escapable(input, {
    message,
    default: current ? String(current) : undefined,
    validate,
  });
}

async function askPasswordTwice() {
  while (true) {
    const first = await escapable(password, { message: 'Password', mask: '*' });
    if (first === ESC) return ESC;
    if (!first) {
      console.log(chalk.red('Password cannot be empty.'));
      continue;
    }
    const second = await escapable(password, { message: 'Repeat password', mask: '*' });
    if (second === ESC) return ESC;
    if (first !== second) {
      console.log(chalk.red('Passwords do not match. Try again.'));
      continue;
    }
    return first;
  }
}

async function editProfile(data, originalName = null) {
  const existing = originalName ? data.profiles[originalName] : {};
  clearAndTitle(originalName ? `Edit ${originalName}` : 'Add PostgreSQL profile');
  const name = await askText('Profile name', originalName ?? '', (value) => {
    if (!/^\w+$/u.test(value)) return 'Use only letters, numbers, and underscores.';
    if (value !== originalName && data.profiles[value]) return 'That profile already exists.';
    return true;
  });
  if (name === ESC) return;
  const username = await askText('Username', existing.username ?? '', (value) => value ? true : 'Required');
  if (username === ESC) return;
  const hostname = await askText('Hostname', existing.hostname ?? '', (value) => value ? true : 'Required');
  if (hostname === ESC) return;
  const port = await askText('Port', existing.port || '5432', (value) => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 1 && number <= 65535 ? true : 'Enter a port from 1 to 65535.';
  });
  if (port === ESC) return;
  const optionsRaw = await askText('URL options (JSON)', JSON.stringify(existing.options ?? {}), (value) => {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? true : 'Enter a JSON object.';
    }
    catch { return 'Enter a JSON object.'; }
  });
  if (optionsRaw === ESC) return;
  const credential = existing.credential || name;
  let initialSecret = null;
  if (!credentialExists(credential)) {
    console.log(chalk.dim('\nThis profile needs a password before it can be used.'));
    initialSecret = await askPasswordTwice();
    if (initialSecret === ESC) return;
  }

  const updated = {
    protocol: 'postgres', username, hostname, port,
    options: JSON.parse(optionsRaw), credential,
  };
  if (initialSecret !== null) storeCredential(credential, initialSecret);
  data.profiles[name] = updated;
  if (originalName && originalName !== name) delete data.profiles[originalName];
  saveData(data);
  console.log(chalk.green(`Profile '${name}' saved immediately.`));
}

async function resetPassword(name, profile) {
  clearAndTitle(`Reset password: ${name}`);
  const secret = await askPasswordTwice();
  if (secret === ESC) return;
  storeCredential(profile.credential || name, secret);
  if (!profile.credential) {
    profile.credential = name;
    const data = loadData();
    data.profiles[name] = profile;
    saveData(data);
  }
  console.log(chalk.green('Password reset successfully.'));
}

async function deleteProfile(data, name, profile) {
  clearAndTitle(`Delete profile: ${name}`);
  const first = await escapable(confirm, { message: `Delete profile '${name}'?`, default: false });
  if (first === ESC || !first) return false;
  const sharedBy = Object.entries(data.profiles)
    .filter(([otherName, other]) => otherName !== name && other.credential === profile.credential)
    .map(([otherName]) => otherName);
  const second = await escapable(confirm, {
    message: sharedBy.length
      ? `Confirm again: permanently delete the profile? Its password is shared by ${sharedBy.join(', ')} and will be kept.`
      : 'Confirm again: permanently delete the profile and its stored password?',
    default: false,
  });
  if (second === ESC || !second) return false;
  if (profile.credential && !sharedBy.length) deleteCredential(profile.credential);
  delete data.profiles[name];
  saveData(data);
  console.log(chalk.green(`Profile '${name}' and its stored password were deleted.`));
  return true;
}

function killTree(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try { process.kill(-child.pid, 'SIGTERM'); }
    catch { child.kill('SIGTERM'); }
  }
}

async function testConnection(name) {
  clearAndTitle(`Test connection: ${name}`);
  const spinner = ora(`Connecting to '${name}'... Press Esc to cancel`).start();
  const child = spawn(node, [brokerPath, 'test', '--profile', name], {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  let stdout = '';
  let stderr = '';
  let canceled = false;
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  readline.emitKeypressEvents(process.stdin);
  const wasRaw = process.stdin.isRaw;
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.resume();
  const onKeypress = (_text, key) => {
    if (key?.name === 'escape') {
      canceled = true;
      killTree(child);
    }
  };
  process.stdin.on('keypress', onKeypress);
  let code;
  try {
    code = await new Promise((resolve) => child.on('close', resolve));
  } finally {
    process.stdin.off('keypress', onKeypress);
    if (process.stdin.isTTY) process.stdin.setRawMode(Boolean(wasRaw));
    // Keep stdin flowing when handing control back to Inquirer. Pausing a
    // Windows console stream here can leave the next prompt waiting forever.
    process.stdin.resume();
  }
  if (canceled) spinner.warn(chalk.yellow('Connection test canceled.'));
  else if (code === 0) spinner.succeed(chalk.green('Connection succeeded.'));
  else spinner.fail(chalk.red(`Connection failed: ${(stderr || stdout).trim() || `exit code ${code}`}`));
  // Do not open a second readline prompt here. It can leave Windows console
  // input handlers attached and break the Back path in the parent menu.
  console.log(chalk.dim('Returning to the profile menu...'));
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  // Keep stdin flowing. The next prompt will explicitly restore raw mode;
  // pausing here is not reliably reversible on a native Windows console.
  process.stdin.resume();
  await new Promise((resolve) => setTimeout(resolve, 1200));
}

async function profileMenu(name) {
  while (true) {
    const data = loadData();
    const profile = data.profiles[name];
    if (!profile) return;
    showProfile(name, profile);
    const action = await escapable(select, {
      message: 'Choose an action',
      choices: [
        { name: 'Edit', value: 'edit', description: 'Edit connection fields in sequence.' },
        { name: 'Reset password', value: 'password', description: 'Enter the new password twice.' },
        { name: 'Test connection', value: 'test', description: 'Connect with a cancellable loading indicator.' },
        { name: 'Delete', value: 'delete', description: 'Requires two confirmations.' },
        { name: 'Back', value: 'back', description: 'Return to the profile list.' },
      ],
      pageSize: 8,
    });
    if (action === ESC || action === 'back') return;
    if (action === 'edit') {
      await editProfile(data, name);
      if (!loadData().profiles[name]) return;
    } else if (action === 'password') await resetPassword(name, profile);
    else if (action === 'test') await testConnection(name);
    else if (action === 'delete' && await deleteProfile(data, name, profile)) return;
  }
}

async function main() {
  while (true) {
    const data = loadData();
    clearAndTitle('use-usql profile manager');
    const choices = Object.entries(data.profiles).map(([name, profile]) => ({
      name: profileSummary(name, profile), value: name,
      description: `Open '${name}' to view details and actions.`,
    }));
    choices.push({ name: chalk.green('+ Add PostgreSQL profile'), value: '__add__', description: 'Create a new profile.' });
    choices.push({ name: 'Exit', value: '__exit__' });
    const selected = await escapable(select, { message: 'Select a profile', choices, pageSize: 12 });
    if (selected === ESC || selected === '__exit__') return;
    if (selected === '__add__') await editProfile(data);
    else await profileMenu(selected);
  }
}

main().catch((error) => {
  console.error(chalk.red(error?.message || String(error)));
  process.exitCode = 1;
});
