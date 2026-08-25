$ErrorActionPreference = 'Stop'

$launcher = Join-Path $PSScriptRoot 'launch-setup-windows.ps1'
$override = $env:USE_USQL_SHELL

if ($override) {
  $shell = Get-Command $override -ErrorAction Stop
} else {
  $shell = Get-Command pwsh -ErrorAction SilentlyContinue
  if (-not $shell) {
    $shell = Get-Command powershell -ErrorAction Stop
  }
}

Start-Process -FilePath $shell.Source -ArgumentList @(
  '-NoLogo',
  '-NoExit',
  '-ExecutionPolicy', 'Bypass',
  '-File', $launcher
) -WindowStyle Normal
