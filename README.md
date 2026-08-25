# use-usql

A Codex skill for securely configuring and using named PostgreSQL server profiles with the [usql](https://github.com/xo/usql) CLI.

The skill provides a Node.js profile manager, automatic dependency preparation, database discovery, connection testing, and non-interactive SQL execution. Passwords are stored in the operating-system keyring rather than in profile files, prompts, command arguments, or logs.

## Requirements

- Node.js 20.17+, 22.13+, 23.5+, or 24+
- Windows, Linux, or another platform supported by `usql` and `@napi-rs/keyring`
- Network access on first setup when Node.js or `usql` must be installed

The launchers download a pinned `usql` release and verify its SHA-256 checksum before installing it. UI dependencies are installed from the lockfile in `scripts/tui/package-lock.json`.

## Install And Open The Wizard

Install this skill under the Codex skills directory, then launch the platform wrapper:

### Windows

```powershell
& "$env:USERPROFILE\.codex\skills\use-usql\scripts\launch-setup-default.ps1"
```

The wrapper prefers PowerShell 7 and falls back to Windows PowerShell. If `usql` is missing, the launcher runs `install-windows.ps1` before opening the profile manager.

### Linux

```bash
~/.codex/skills/use-usql/scripts/launch-setup-linux.sh
```

If `usql` is missing, the launcher runs `install-linux.sh` before opening the profile manager. The launcher keeps passwords out of the terminal conversation; enter them only in the TUI.

## Profile Workflow

Profiles represent a PostgreSQL server and login account. The TUI supports:

- creating and editing profiles with immediate atomic persistence;
- resetting passwords with two hidden entries;
- testing connections with a cancellable spinner;
- deleting profiles with two confirmations; and
- selecting profiles and actions with arrow keys, `Enter`, and `Esc`.

The profile does not require a database name. This keeps one profile usable for servers hosting multiple databases. Existing `database` fields are retained for compatibility and are used only as discovery candidates.

## Database Discovery And Queries

Discover databases before inspecting schemas or running SQL when the user has not already named a database:

```bash
node scripts/use-usql.mjs database list --profile dev
```

Run a query against an explicitly selected database:

```bash
node scripts/use-usql.mjs run \
  --profile dev \
  --database orders \
  --command "select 1"

node scripts/use-usql.mjs run \
  --profile dev \
  --database orders \
  --file query.sql
```

`--database` is a per-command choice and is never written back to the profile. Interactive `usql` sessions are intentionally unsupported because unfiltered terminal streams could expose connection details.

## Profile Storage

The default metadata file is:

- Windows: `%APPDATA%\\use-usql\\profiles.json`
- Linux: `$XDG_CONFIG_HOME/use-usql/profiles.json`, or `~/.config/use-usql/profiles.json`

Set `USE_USQL_PROFILES` to use another metadata path. The file contains connection metadata only. Passwords are stored in the OS keyring under the `codex-usql` service. A profile's credential reference is an internal mapping and is not displayed by the TUI.

## Security Notes

- Never paste a database password into Codex chat.
- Never put a password in a DSN, profile JSON, command argument, SQL file, or log.
- The broker creates a short-lived, user-restricted `usql` config and removes it after each operation.
- A same-user TUI and broker are not a hard privilege boundary. Use restricted database accounts and least-privilege roles for production systems.

## Repository Layout

```text
SKILL.md                         Codex skill instructions
agents/openai.yaml               Skill UI metadata
scripts/tui/manager.mjs          Interactive profile manager
scripts/tui/broker.mjs           Keyring, DSN, and usql broker
scripts/use-usql.mjs             Non-interactive entry point
scripts/launch-setup-*.sh|ps1    Platform launchers
scripts/install-*.sh|ps1         Node and usql preparation
references/                      Profile and credential details
```

## License

This repository contains integration code for the `usql` CLI. Refer to the upstream [usql license](https://github.com/xo/usql/blob/master/LICENSE) for the CLI itself.
