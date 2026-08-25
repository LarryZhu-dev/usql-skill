$ErrorActionPreference = 'Stop'
# Keep the TUI palette visible in Windows console hosts that report a
# non-color stream even though ANSI rendering is supported.
if (-not $env:FORCE_COLOR) { $env:FORCE_COLOR = '1' }
$ensure = Join-Path $PSScriptRoot 'ensure-ui.mjs'
$manager = Join-Path $PSScriptRoot 'tui\manager.mjs'
$installer = Join-Path $PSScriptRoot 'install-windows.ps1'
$bundledUsql = Join-Path $env:LOCALAPPDATA 'Programs\usql\usql.exe'

if (-not (Test-Path -LiteralPath $bundledUsql) -and -not (Get-Command usql -ErrorAction SilentlyContinue)) {
  Write-Host 'usql was not found. Installing the verified platform release...'
  & $installer
  if ($LASTEXITCODE -ne 0) { throw 'Could not install usql.' }
}

node $ensure
if ($LASTEXITCODE -ne 0) { throw 'Could not prepare use-usql UI dependencies.' }
node $manager
