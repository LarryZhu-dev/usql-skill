# Profile Schema

The Node broker reads `profiles.json` from `%APPDATA%/use-usql/profiles.json` on Windows or `$XDG_CONFIG_HOME/use-usql/profiles.json` on Linux. Set `USE_USQL_PROFILES` to override the path.

Use stable profile names containing only Unicode letters, numbers, and underscores. Never include a DSN or password in this file.

```json
{
  "version": 1,
  "profiles": {
    "orders_prod": {
      "protocol": "postgres",
      "username": "readonly",
      "hostname": "db.example.com",
      "port": "5432",
      "options": {"sslmode": "require"},
      "credential": "orders_prod"
    }
  }
}
```

The TUI manages PostgreSQL server-and-account profiles only and writes changes atomically after a completed edit. Select a database per operation with `--database`; the TUI does not ask for or store one. Existing files may retain a legacy `database` field, but the broker uses it only as a connection candidate during discovery and testing. It also tries `postgres`, the login-role database, and `template1`.

`credential` is an internal account reference in the OS keyring service `codex-usql`. It is not displayed in the TUI, and the password is never stored in JSON.
