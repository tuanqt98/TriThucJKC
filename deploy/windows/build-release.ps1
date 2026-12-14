#Requires -Version 7.2
[CmdletBinding()]
param(
    [string] $Revision = 'HEAD',
    [string] $OutputDirectory = (Join-Path $PSScriptRoot '../../.local/windows'),
    [ValidateRange(1024, 65535)] [int] $ApiPort = 18100,
    [string] $Python = 'python'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Invoke-Checked {
    param([string] $Program, [string[]] $ArgumentList)
    & $Program @ArgumentList
    if ($LASTEXITCODE -ne 0) { throw "$Program failed (exit $LASTEXITCODE)." }
}

if (-not $IsWindows -or [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture -ne 'X64') {
    throw 'Build this release on Windows x64 so native Node and Python dependencies match the server.'
}
Invoke-Checked 'node' @('-e', 'if (+process.versions.node.split(".")[0] !== 22 || process.arch !== "x64") process.exit(1)')
Invoke-Checked $Python @('-c', 'import struct, sys; sys.exit(not (sys.version_info[:2] == (3, 12) and struct.calcsize("P") == 8))')

$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$commit = (Invoke-Checked 'git' @('-C', $repo, 'rev-parse', '--verify', '--end-of-options', "$Revision^{commit}")).Trim()
$output = (New-Item -ItemType Directory -Force $OutputDirectory).FullName
$name = 'trithuc-jkc-{0}-{1}' -f [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss'), $commit.Substring(0, 10)
$work = (New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "jkc-build-$([guid]::NewGuid())")).FullName
$source = Join-Path $work 'source'
$bundle = Join-Path $work 'bundle'
$previousApiUrl = $env:INTERNAL_API_URL
$previousTelemetry = $env:NEXT_TELEMETRY_DISABLED

try {
    $sourceZip = Join-Path $work 'source.zip'
    Invoke-Checked 'git' @('-C', $repo, 'archive', '--format=zip', "--output=$sourceZip", $commit, 'starter/apps/api', 'starter/apps/web', 'deploy/windows')
    Expand-Archive -LiteralPath $sourceZip -DestinationPath $source
    $webSource = Join-Path $source 'starter/apps/web'
    $apiSource = Join-Path $source 'starter/apps/api'
    $web = (New-Item -ItemType Directory (Join-Path $bundle 'web') -Force).FullName
    $api = (New-Item -ItemType Directory (Join-Path $bundle 'api')).FullName
    $wheelhouse = (New-Item -ItemType Directory (Join-Path $bundle 'wheelhouse')).FullName

    $env:INTERNAL_API_URL = "http://127.0.0.1:$ApiPort"
    $env:NEXT_TELEMETRY_DISABLED = '1'
    Push-Location $webSource
    try {
        Invoke-Checked 'npm.cmd' @('ci', '--no-audit', '--no-fund')
        Invoke-Checked 'npm.cmd' @('run', 'build')
    } finally {
        Pop-Location
    }

    Get-ChildItem -LiteralPath (Join-Path $webSource '.next/standalone') -Force |
        Copy-Item -Destination $web -Recurse -Force
    Copy-Item -LiteralPath (Join-Path $webSource '.next/static') -Destination (Join-Path $web '.next') -Recurse
    Copy-Item -LiteralPath (Join-Path $webSource 'public') -Destination $web -Recurse
    if (-not (Test-Path -LiteralPath (Join-Path $web 'server.js') -PathType Leaf)) {
        throw 'Next.js standalone server.js was not produced.'
    }

    foreach ($entry in 'app', 'alembic', 'alembic.ini', 'requirements.lock.txt') {
        Copy-Item -LiteralPath (Join-Path $apiSource $entry) -Destination $api -Recurse
    }
    Invoke-Checked $Python @('-m', 'pip', 'download', '--only-binary=:all:', '--dest', $wheelhouse, '-r', (Join-Path $api 'requirements.lock.txt'))
    Copy-Item -LiteralPath (Join-Path $source 'deploy/windows') -Destination $bundle -Recurse
    @{
        name = $name
        commit = $commit
        builtAtUtc = [DateTimeOffset]::UtcNow.ToString('o')
        platform = 'win-x64'
        apiPort = $ApiPort
        nodeMajor = 22
        pythonVersion = '3.12'
    } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $bundle 'manifest.json') -Encoding UTF8

    $zip = Join-Path $output "$name.zip"
    $checksum = "$zip.sha256"
    if ((Test-Path -LiteralPath $zip) -or (Test-Path -LiteralPath $checksum)) { throw 'Release already exists.' }
    $temporaryZip = Join-Path $work 'package.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($bundle, $temporaryZip, [IO.Compression.CompressionLevel]::Optimal, $false)
    Move-Item -LiteralPath $temporaryZip -Destination $zip
    $hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $name.zip" | Set-Content -LiteralPath $checksum -Encoding ascii
    Write-Output $zip
    Write-Output $checksum
} finally {
    $env:INTERNAL_API_URL = $previousApiUrl
    $env:NEXT_TELEMETRY_DISABLED = $previousTelemetry
    Remove-Item -LiteralPath $work -Recurse -Force
}
