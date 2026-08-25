---
name: use-usql
description: Securely configure, discover, manage, and use named PostgreSQL server profiles with a Node-based TUI, the usql CLI, and the operating-system keyring. Use when Codex needs first-time database setup, dependency preparation, missing-profile detection, a secure configuration wizard, profile editing/deletion, password reset, connection testing, database discovery, schema inspection, SQL execution, or database switching without placing passwords in prompts, files, command arguments, or logs.
---

# Use usql

Use `scripts/use-usql.mjs` as the only noninteractive database entry point. The Node broker reads non-secret profile metadata, obtains passwords through the native OS keyring, creates a short-lived usql config, runs usql, redacts output, and removes the config. Never ask the user to paste a password into chat or put a password in a DSN, command argument, profile file, or SQL file.

## First Discovery

Before any database operation:

1. Check for a supported Node version. If Node is missing or too old, run the platform installer from the Skill root: `scripts/install-windows.ps1` on Windows or `scripts/install-linux.sh` on Linux. The Windows installer can install Node LTS with winget; the Linux installer uses apt, dnf, or pacman when available.
2. Run `node scripts/ensure-ui.mjs`. It installs the Skill-local, lock-file-pinned Node dependencies when missing. Do this before asking whether to open the wizard.
3. Run `node scripts/use-usql.mjs profile status --quiet`.
4. If the status exits nonzero, ask in the user's language with this meaning: "I could not find a usable database profile. I prepared the secure configuration tools and can open a setup wizard where you enter connection details and the password in a separate terminal. Would you like to configure it now?"
5. Only launch the visible wizard after the user confirms. If they decline, explain that they can ask to configure profiles later.

Run `profile status` without `--quiet` only when the user asks why profiles are unavailable. It reports aliases and readiness, never passwords or DSNs.

## Profile Manager

On Windows, launch the default-shell wrapper:

```powershell
& '<skill-root>\scripts\launch-setup-default.ps1'
```

The wrapper prefers an installed `pwsh` and falls back to Windows PowerShell.
Set `USE_USQL_SHELL` to override that choice for one launch.

Resolve `<skill-root>` from this Skill's actual `SKILL.md` location. Never hardcode the installing user's home directory.

The Windows launcher automatically runs `install-windows.ps1` when `usql` is absent, then opens the TUI. The installer verifies the downloaded release before installation.

On Linux, run `scripts/launch-setup-linux.sh` in the user's terminal. It automatically runs `install-linux.sh` when `usql` is absent, then opens the TUI. Do not proxy interactive prompts through chat.

The TUI must provide:

- Arrow-key selection of profiles and actions.
- A profile detail view before actions.
- Edit with sequential questions; `Esc` returns without applying the unfinished edit.
- Immediate atomic persistence after an edit; no save menu.
- Reset password with two hidden entries; `Esc` returns without changing it.
- Delete profile and associated password only after two confirmations; `Esc` returns.
- Test connection with a spinner; green success, red failure, and `Esc` cancels the process tree.
- Back via `Esc` from profile and action menus.

Profile names use only letters, numbers, and underscores.

## Run Operations

Treat a profile as a PostgreSQL server and account, not as one database. When the user has not specified a database, discover accessible databases before inspecting schemas or executing SQL:

```text
node scripts/use-usql.mjs database list --profile dev
node scripts/use-usql.mjs run --profile dev --database orders --command "select 1"
node scripts/use-usql.mjs run --profile dev --database orders --file query.sql
```

`--database` is required for SQL execution and is never written back to the profile. A legacy `database` field, when present, is used only as a connection candidate during discovery and testing. The broker then tries the `postgres` maintenance database, the login-role database, and `template1`.

Use `--file -` for SQL from standard input. Interactive database sessions remain unsupported because unfiltered terminal streams could expose connection details. For destructive SQL, state the intended change and require explicit user confirmation. Prefer read-only database accounts.

## Safety Rules

- Do not call the keyring directly or create a command that prints a secret.
- Do not use `usql` directly with a password-bearing DSN.
- Do not commit `profiles.json`, `node_modules`, temporary configs, or database exports containing secrets.
- If a credential is missing, offer the profile manager instead of requesting the password in chat.
- Keep the TUI dependencies local to `scripts/tui` and install from `package-lock.json`.

## Resource Map

- `scripts/use-usql.mjs`: dependency-aware Node broker entry point.
- `scripts/ensure-ui.mjs`: install and verify local Node dependencies.
- `scripts/tui/broker.mjs`: OS keyring, profile status, usql execution, and redaction.
- `scripts/tui/manager.mjs`: interactive profile manager.
- `scripts/launch-setup-windows.ps1`: visible Windows TUI launcher.
- `scripts/launch-setup-linux.sh`: Linux TUI launcher with automatic `usql` preparation.
- `scripts/install-windows.ps1` and `scripts/install-linux.sh`: Node/usql/dependency preparation.
- `references/profile-schema.md` and `references/credential-setup.md`: profile and credential details.
