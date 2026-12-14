#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string] $Zip,
    [Parameter(Mandatory)] [ValidatePattern('^[0-9a-fA-F]{64}$')] [string] $Sha256,
    [Parameter(Mandatory)] [string] $Root,
    [string] $Python = 'python'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $IsWindows) { throw 'Run this script on the Windows staging host.' }
$archive = (Resolve-Path -LiteralPath $Zip).Path
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $Sha256) {
    throw 'SHA-256 mismatch. The package was not extracted.'
}

$releases = (New-Item -ItemType Directory -Force (Join-Path $Root 'releases')).FullName
$temporary = (New-Item -ItemType Directory (Join-Path $releases ".incoming-$([guid]::NewGuid())")).FullName
$installed = $null
try {
    Expand-Archive -LiteralPath $archive -DestinationPath $temporary
    $manifest = Get-Content -LiteralPath (Join-Path $temporary 'manifest.json') -Raw | ConvertFrom-Json
    if ($manifest.platform -ne 'win-x64' -or
        $manifest.name -cnotmatch '^trithuc-jkc-[0-9]{8}-[0-9]{6}-[a-f0-9]{10}$' -or
        $manifest.name -ne [IO.Path]::GetFileNameWithoutExtension($archive)) {
        throw 'Invalid release manifest or archive name.'
    }
    & $Python -c 'import struct, sys; sys.exit(not (sys.version_info[:2] == (3, 12) and struct.calcsize("P") == 8))'
    if ($LASTEXITCODE -ne 0) { throw 'Python 3.12 x64 is required.' }

    $destination = Join-Path $releases $manifest.name
    [IO.Directory]::Move($temporary, $destination)
    $installed = $destination
    & $Python -m venv (Join-Path $installed 'venv')
    if ($LASTEXITCODE -ne 0) { throw 'Creating the Python runtime failed.' }
    $runtime = Join-Path $installed 'venv/Scripts/python.exe'
    & $runtime -m pip install --no-index --only-binary=:all: --find-links (Join-Path $installed 'wheelhouse') -r (Join-Path $installed 'api/requirements.lock.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Offline Python package installation failed.' }
    Push-Location (Join-Path $installed 'api')
    try {
        & $runtime -c 'from app.main import app; assert app'
        if ($LASTEXITCODE -ne 0) { throw 'API import failed.' }
    } finally {
        Pop-Location
    }
    Write-Output $installed
} catch {
    if ($installed) { Remove-Item -LiteralPath $installed -Recurse -Force }
    throw
} finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Recurse -Force }
}
