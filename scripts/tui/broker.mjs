#!/usr/bin/env node
import { Entry } from '@napi-rs/keyring';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const APP_NAME = 'use-usql';
const SERVICE_NAME = 'codex-usql';
const SCHEMA_VERSION = 1;
const PROFILE_NAME_PATTERN = /^\w+$/u;

function fail(message, code = 2, quiet = false) {
  if (!quiet) console.error(`error: ${message}`);
  process.exit(code);
}

function profilesPath() {
  if (process.env.USE_USQL_PROFILES) return path.resolve(process.env.USE_USQL_PROFILES);
  if (process.platform === 'win32') {
    const root = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(root, APP_NAME, 'profiles.json');
  }
  return path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'), APP_NAME, 'profiles.json');
}

function parseArgs(argv) {
  const positionals = [];
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith('--')) {
      positionals.push(value);
      continue;
    }
    const key = value.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith('--')) options[key] = true;
    else {
      options[key] = next;
      index += 1;
    }
  }
  return { positionals, options };
}

function loadProfiles(file = profilesPath(), quiet = false) {
  if (!existsSync(file)) fail(`profile file not found: ${file}`, 1, quiet);
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`cannot read profile file: ${error.message}`, 1, quiet);
  }
  if (data?.version !== SCHEMA_VERSION || !data.profiles || typeof data.profiles !== 'object' || Array.isArray(data.profiles)) {
    fail(`profile file must contain version ${SCHEMA_VERSION} and a profiles object`, 1, quiet);
  }
  return data;
}

function validateProfileName(name) {
  if (!PROFILE_NAME_PATTERN.test(name ?? '')) fail('profile name must contain only letters, numbers, and underscores');
}

function validateCredentialName(name) {
  if (!name || name.trim() !== name || /[\\\r\n]/u.test(name)) fail('credential name contains invalid characters');
}

function entry(name) {
  validateCredentialName(name);
  return new Entry(SERVICE_NAME, name);
}

function getCredential(name) {
  return entry(name).getPassword() ?? null;
}

function setCredential(name, secret) {
  if (!secret) fail('password cannot be empty');
  entry(name).setPassword(secret);
}

function deleteCredential(name) {
  try {
    entry(name).deletePassword();
  } catch (error) {
    if (!/not found|no matching/i.test(error.message ?? '')) throw error;
  }
}

function findExecutable(name) {
  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  const found = spawnSync(locator, [name], { encoding: 'utf8', windowsHide: true });
  if (found.status === 0) {
    const candidates = found.stdout.split(/\r?\n/u).filter(Boolean);
    const executable = process.platform === 'win32'
      ? candidates.find((candidate) => candidate.toLowerCase().endsWith('.exe'))
      : candidates[0];
    if (executable) return executable;
  }
  if (process.platform === 'win32') {
    const candidate = path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'usql', 'usql.exe');
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function profileReadiness(profile, profileName) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return [false, 'invalid profile'];
  const required = ['protocol', 'username', 'hostname', 'port'];
  const missing = required.filter((field) => !String(profile[field] ?? '').trim());
  if (missing.length) return [false, `missing ${missing.join(', ')}`];
  if (!['postgres', 'postgresql', 'pg'].includes(String(profile.protocol).toLowerCase())) return [false, 'unsupported protocol'];
  const port = Number(profile.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return [false, 'invalid port'];
  return getCredential(String(profile.credential ?? profileName)) === null ? [false, 'password not stored'] : [true, 'ready'];
}

function profileStatus(quiet) {
  const file = profilesPath();
  if (!existsSync(file)) {
    if (!quiet) console.log('No database profiles are configured.');
    return 1;
  }
  let data;
  try {
    data = loadProfiles(file, quiet);
  } catch {
    return 1;
  }
  let ready = 0;
  if (!quiet) console.log('Database profile status:');
  for (const [name, profile] of Object.entries(data.profiles)) {
    let isReady;
    let detail;
    try {
      [isReady, detail] = profileReadiness(profile, name);
    } catch (error) {
      if (!quiet) console.error(`OS keyring unavailable: ${error.message}`);
      return 2;
    }
    if (isReady) ready += 1;
    if (!quiet) console.log(`  ${name}: ${detail}`);
  }
  if (!quiet && !ready) console.log('No usable database profile is configured.');
  return ready ? 0 : 1;
}

function encode(value) {
  return encodeURIComponent(String(value));
}

function buildDsn(profile, secret, database) {
  if ('dsn' in profile) fail("profile field 'dsn' is not allowed; keep credentials separate");
  const protocol = String(profile.protocol ?? '').trim();
  if (!protocol) fail('profile is missing protocol');
  const username = String(profile.username ?? '');
  const hostname = String(profile.hostname ?? profile.host ?? '');
  const port = String(profile.port ?? '');
  const targetDatabase = String(database ?? '');
  if (!hostname) fail('profile is missing hostname');
  let auth = username ? encode(username) : '';
  if (secret !== null) auth += `:${encode(secret)}`;
  if (auth) auth += '@';
  const options = profile.options ?? {};
  if (!options || typeof options !== 'object' || Array.isArray(options)) fail('profile options must be an object');
  const query = new URLSearchParams(Object.entries(options).map(([key, value]) => [key, String(value)])).toString();
  return `${protocol}://${auth}${hostname}${port ? `:${port}` : ''}/${encode(targetDatabase)}${query ? `?${query}` : ''}`;
}

function yamlQuote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function writeTempConfig(alias, dsn) {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'use-usql-'));
  const config = path.join(directory, 'config.yaml');
  writeFileSync(config, `connections:\n  ${yamlQuote(alias)}: ${yamlQuote(dsn)}\n`, { encoding: 'utf8', mode: 0o600 });
  if (process.platform === 'win32') {
    const identity = process.env.USERDOMAIN
      ? `${process.env.USERDOMAIN}\\${process.env.USERNAME}`
      : process.env.USERNAME;
    const directoryAcl = spawnSync('icacls.exe', [directory, '/inheritance:r', '/grant:r', `${identity}:(OI)(CI)F`], { stdio: 'ignore', windowsHide: true });
    const configAcl = spawnSync('icacls.exe', [config, '/inheritance:r', '/grant:r', `${identity}:F`], { stdio: 'ignore', windowsHide: true });
    if (directoryAcl.status !== 0 || configAcl.status !== 0) {
      rmSync(directory, { recursive: true, force: true });
      fail('could not restrict temporary usql config to the current Windows user');
    }
  }
  return { directory, config };
}

function redact(value, dsn, secret) {
  let output = String(value ?? '').replaceAll(dsn, '[REDACTED_DSN]');
  if (secret) {
    output = output.replaceAll(secret, '[REDACTED_PASSWORD]');
    output = output.replaceAll(encode(secret), '[REDACTED_PASSWORD]');
  }
  return output;
}

function loadProfile(profileName) {
  validateProfileName(profileName);
  const data = loadProfiles();
  const profile = data.profiles[profileName];
  if (!profile) fail(`unknown profile '${profileName}'`);
  const credentialName = String(profile.credential ?? profileName);
  const secret = credentialName ? getCredential(credentialName) : null;
  if (credentialName && secret === null) fail(`credential '${credentialName}' is missing`);
  return { profile, secret };
}

function executeUsql(profileName, profile, secret, database, options) {
  const dsn = buildDsn(profile, secret, database);
  const usql = findExecutable('usql');
  if (!usql) fail('usql is not installed or not on PATH');
  const { directory, config } = writeTempConfig(profileName, dsn);
  try {
    const args = ['--no-password', '--no-init', '--config', config, ...(options.outputArgs ?? []), profileName];
    if (options.command) args.push('--command', String(options.command));
    else args.push('--file', String(options.file));
    const input = options.file === '-' ? readFileSync(0) : undefined;
    const env = { ...process.env };
    if (process.platform === 'win32') {
      // usql defaults to the Unix `cat` pager, which is absent on a normal
      // Windows installation and makes successful commands exit with an
      // "executable file not found" error. `more` is available on Windows.
      if (!env.PAGER || env.PAGER.toLowerCase() === 'cat') env.PAGER = 'more';
      if (!env.PSQL_PAGER || env.PSQL_PAGER.toLowerCase() === 'cat') env.PSQL_PAGER = 'more';
    }
    const result = spawnSync(usql, args, { input, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024, env });
    return {
      status: result.status ?? 1,
      stdout: redact(result.stdout, dsn, secret),
      stderr: redact(result.stderr || result.error?.message, dsn, secret),
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function maintenanceDatabases(profile) {
  return [...new Set([
    String(profile.database ?? '').trim(),
    'postgres',
    String(profile.username ?? '').trim(),
    'template1',
  ].filter(Boolean))];
}

function findWorkingDatabase(profileName, profile, secret) {
  for (const database of maintenanceDatabases(profile)) {
    const result = executeUsql(profileName, profile, secret, database, { command: 'select 1' });
    if (result.status === 0) return database;
  }
  return null;
}

function runUsql(options) {
  const profileName = String(options.profile ?? '');
  if ((!options.command && !options.file) || (options.command && options.file)) {
    fail('run requires exactly one of --command or --file');
  }
  const { profile, secret } = loadProfile(profileName);
  const database = String(options.database ?? '').trim();
  if (!database) fail('no database selected; list databases first or pass --database NAME');
  const result = executeUsql(profileName, profile, secret, database, options);
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  return result.status;
}

function listDatabases(options) {
  const profileName = String(options.profile ?? '');
  const { profile, secret } = loadProfile(profileName);
  const database = findWorkingDatabase(profileName, profile, secret);
  if (!database) fail('could not connect using the legacy default, postgres, the login-role database, or template1');
  const result = executeUsql(profileName, profile, secret, database, {
    command: 'SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate ORDER BY datname',
    outputArgs: ['--no-align', '--tuples-only', '--quiet'],
  });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  return result.status;
}

function testProfile(options) {
  const profileName = String(options.profile ?? '');
  const { profile, secret } = loadProfile(profileName);
  return findWorkingDatabase(profileName, profile, secret) ? 0 : 1;
}

function doctor() {
  const usql = findExecutable('usql');
  console.log(`platform: ${process.platform} (${process.arch})`);
  console.log(`node: ${process.version}`);
  console.log(`profiles: ${profilesPath()}`);
  console.log(`usql: ${usql ?? 'not found'}`);
  console.log('credentials: OS keyring via @napi-rs/keyring');
  return usql ? 0 : 1;
}

function usage() {
  console.log(`use-usql Node broker

Commands:
  doctor
  profile list
  profile status [--quiet]
  credential set --name NAME --stdin
  credential exists --name NAME
  credential delete --name NAME
  test --profile NAME
  database list --profile NAME
  run --profile NAME [--database NAME] (--command SQL | --file FILE)`);
}

const { positionals, options } = parseArgs(process.argv.slice(2));
const [command, subcommand] = positionals;
let exitCode = 0;

try {
  if (command === 'doctor') exitCode = doctor();
  else if (command === 'profile' && subcommand === 'status') exitCode = profileStatus(Boolean(options.quiet));
  else if (command === 'profile' && subcommand === 'list') {
    const data = loadProfiles();
    for (const [name, profile] of Object.entries(data.profiles)) console.log(`${name}: ${profile.protocol ?? '?'} ${profile.hostname ?? ''}`);
  } else if (command === 'credential' && subcommand === 'set') {
    if (!options.stdin) fail('credential set requires --stdin');
    setCredential(String(options.name ?? ''), readFileSync(0, 'utf8'));
  } else if (command === 'credential' && subcommand === 'exists') {
    exitCode = getCredential(String(options.name ?? '')) === null ? 1 : 0;
  } else if (command === 'credential' && subcommand === 'delete') deleteCredential(String(options.name ?? ''));
  else if (command === 'test') exitCode = testProfile(options);
  else if (command === 'database' && subcommand === 'list') exitCode = listDatabases(options);
  else if (command === 'run') exitCode = runUsql(options);
  else {
    usage();
    exitCode = command ? 2 : 0;
  }
} catch (error) {
  fail(error?.message || String(error));
}

process.exit(exitCode);
