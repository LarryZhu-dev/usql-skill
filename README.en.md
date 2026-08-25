# use-usql

A Codex skill for managing PostgreSQL server profiles, discovering databases, and running SQL through the [usql](https://github.com/xo/usql) CLI.

The skill provides a Node.js profile manager, dependency preparation, connection testing, database discovery, and non-interactive SQL execution. Passwords are stored in the operating-system keyring instead of profile files, command arguments, SQL files, or logs.

[中文文档](README.md)

## AI Installation Prompt

Copy the following prompt into Codex or another AI agent to install and initialize this skill on the current machine:

```text
Install and initialize the use-usql skill from git@github.com:LarryZhu-dev/usql-skill.git.

Requirements:
1. Detect the current operating system and Node.js version first. If Node.js is missing or unsupported, run the platform installer bundled with the skill.
2. Check whether usql is installed. If it is missing, run the matching platform installer. It must download the pinned release and verify the repository's SHA-256 checksum; do not download from an unknown source.
3. Install the skill's lockfile-pinned Node dependencies, then start the platform setup wizard.
4. Never ask for, echo, or log a database password in chat. I must enter the password in the separate terminal wizard, where it is stored in the operating-system keyring.
5. Configure profiles with server and account details only; do not require a database name. After setup, discover accessible databases when I have not named one, then let me choose or execute SQL only against a database I explicitly specify.
6. Do not add profiles.json, node_modules, temporary configs, or credentials to the project or any Git commit.

Run the installation and dependency checks first. Open the visible interactive wizard only after preparation succeeds, and tell me which window contains it.
```

## Features

- Create, edit, and delete PostgreSQL server profiles with immediate atomic persistence.
- Select profiles and actions with arrow keys, `Enter`, and `Esc`.
- Reset passwords with two hidden entries.
- Test connections with a cancellable spinner and colored success/failure output.
- Keep database selection out of the profile so one server profile can cover multiple databases.
- Select a database per operation with `--database` without changing the profile.

## Requirements

- Node.js 20.17+, 22.13+, 23.5+, or 24+
- Windows or Linux
- Network access on first setup when Node.js, usql, or Node dependencies must be installed

When `usql` is missing, the launcher runs the platform installer, downloads the pinned release, verifies its SHA-256 checksum, and then installs it. Node dependencies are installed from `scripts/tui/package-lock.json`.

## Install And Open The Wizard

Install this repository under the Codex skills directory, then use the launcher for the current platform.

### Windows

```powershell
& "$env:USERPROFILE\.codex\skills\use-usql\scripts\launch-setup-default.ps1"
```

The wrapper prefers PowerShell 7 and falls back to Windows PowerShell. If `usql` is missing, it runs `install-windows.ps1` before opening the profile manager.

### Linux

```bash
~/.codex/skills/use-usql/scripts/launch-setup-linux.sh
```

If `usql` is missing, it runs `install-linux.sh` before opening the profile manager. Enter passwords only in the wizard, never in chat.

## Database Discovery And Queries

Discover databases when the user has not already specified one:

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

`--database` applies only to the current operation and is never written back to the profile. Interactive `usql` sessions are intentionally unsupported to avoid exposing unfiltered terminal connection streams.

## Profile And Password Storage

Default profile locations:

- Windows: `%APPDATA%\\use-usql\\profiles.json`
- Linux: `$XDG_CONFIG_HOME/use-usql/profiles.json`, or `~/.config/use-usql/profiles.json`

Set `USE_USQL_PROFILES` to use another profile path. JSON contains connection metadata only. Passwords are stored in the operating-system keyring under the `codex-usql` service. The credential reference is an internal mapping and is not displayed by the TUI.

## Security Notes

- Never paste a database password into Codex chat.
- Never put a password in a DSN, profile JSON, command argument, SQL file, or log.
- The broker creates a short-lived usql config restricted to the current user and removes it after each operation.
- A same-user TUI and broker are not a hard privilege boundary; use least-privilege database accounts in production.

## Repository Layout

```text
SKILL.md                         Codex skill instructions
agents/openai.yaml               Skill UI metadata
scripts/tui/manager.mjs          Interactive profile manager
scripts/tui/broker.mjs           Keyring, DSN, and usql broker
scripts/use-usql.mjs             Non-interactive entry point
scripts/launch-setup-*.sh|ps1    Platform launchers
scripts/install-*.sh|ps1         Node.js and usql preparation
references/                      Profile and credential details
```

## License

This repository contains integration code for the usql CLI. Refer to the upstream [license](https://github.com/xo/usql/blob/master/LICENSE) for usql itself.
