# Credential Setup

The Node broker stores no password in the Skill package or profile file. It uses `@napi-rs/keyring`, which calls the native operating-system credential store.

## Windows

Passwords are stored in Windows Credential Manager under service `codex-usql` and the profile's credential name. Open the TUI, select a profile, and choose **Reset password**. Enter the password twice at hidden prompts.

## Linux

Passwords are stored through the desktop keyring/Secret Service supported by the native keyring binding. A usable login keyring/session must be available. Open the TUI and choose **Reset password**.

## Boundary

The OS keyring prevents accidental disclosure and persistence in project files. A TUI and Codex running as the same OS user are not a hard privilege boundary. For production, prefer a separate restricted broker service and read-only database accounts.
