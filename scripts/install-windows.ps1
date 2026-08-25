$ErrorActionPreference = 'Stop'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    throw 'Node.js 20+ is required and winget is unavailable. Install Node.js LTS, then rerun this script.'
  }
  winget install OpenJS.NodeJS.LTS --scope user --accept-package-agreements --accept-source-agreements
  $nodeCandidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\nodejs'),
    (Join-Path $env:ProgramFiles 'nodejs')
  )
  foreach ($nodeCandidate in $nodeCandidates) {
    if (Test-Path -LiteralPath (Join-Path $nodeCandidate 'node.exe')) { $env:PATH = "$nodeCandidate;$env:PATH"; break }
  }
}

node -e "const [M,m]=process.versions.node.split('.').map(Number);process.exit(((M===20&&m>=17)||(M===22&&m>=13)||(M===23&&m>=5)||M>=24)?0:1)"
if ($LASTEXITCODE -ne 0) { throw "A supported Node.js version (20.17+, 22.13+, 23.5+, or 24+) is required; found $(& node --version)." }

$candidate = Join-Path $env:LOCALAPPDATA 'Programs\usql\usql.exe'
if (-not (Test-Path -LiteralPath $candidate) -and -not (Get-Command usql -ErrorAction SilentlyContinue)) {
  $installDir = Split-Path -Parent $candidate
  $cache = Join-Path ([System.IO.Path]::GetTempPath()) ('use-usql-' + [guid]::NewGuid().ToString('N'))
  try {
    New-Item -ItemType Directory -Path $cache | Out-Null
    $zip = Join-Path $cache 'usql-0.21.4-windows-amd64.zip'
    Invoke-WebRequest -UseBasicParsing 'https://github.com/xo/usql/releases/download/v0.21.4/usql-0.21.4-windows-amd64.zip' -OutFile $zip
    $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash.ToLowerInvariant()
    if ($actual -ne '9f5e9311ba98703af69b6d8e1d618a232a0e6ec902edc2316b04dd5a99d6b1f3') { throw "usql checksum mismatch: $actual" }
    $extract = Join-Path $cache 'extract'
    Expand-Archive -LiteralPath $zip -DestinationPath $extract
    New-Item -ItemType Directory -Force -Path $installDir | Out-Null
    Copy-Item -Force -LiteralPath (Join-Path $extract 'usql.exe') -Destination $candidate
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (($userPath -split ';') -notcontains $installDir) { [Environment]::SetEnvironmentVariable('Path', (($userPath.TrimEnd(';') + ';' + $installDir).Trim(';')), 'User') }
  } finally {
    if (Test-Path -LiteralPath $cache) { Remove-Item -Recurse -Force -LiteralPath $cache }
  }
}

node (Join-Path $PSScriptRoot 'ensure-ui.mjs')
node (Join-Path $PSScriptRoot 'use-usql.mjs') doctor
Write-Host 'use-usql is ready. Run launch-setup-windows.ps1 to manage profiles.'
