#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidateSet('api', 'worker', 'web')] [string] $Service,
    [Parameter(Mandatory)] [string] $Root
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$releaseName = (Get-Content -LiteralPath (Join-Path $Root 'current.txt') -Raw).Trim()
if ($releaseName -cnotmatch '^trithuc-jkc-[0-9]{8}-[0-9]{6}-[a-f0-9]{10}$') { throw 'Invalid current release.' }
$release = Join-Path $Root "releases/$releaseName"
$manifest = Get-Content -LiteralPath (Join-Path $release 'manifest.json') -Raw | ConvertFrom-Json
$config = Get-Content -LiteralPath (Join-Path $Root 'config/server.json') -Raw | ConvertFrom-Json
if ($manifest.apiPort -ne $config.apiPort) { throw 'Build-time API port differs from the server config.' }

if ($Service -eq 'web') {
    $env:HOSTNAME = '127.0.0.1'
    $env:PORT = "$($config.webPort)"
    $env:NODE_ENV = 'production'
    $env:NEXT_TELEMETRY_DISABLED = '1'
    Set-Location (Join-Path $release 'web')
    & $config.nodeExecutable 'server.js'
} else {
    $runtime = Join-Path $release 'venv/Scripts/python.exe'
    $runtimeEnv = Join-Path $Root 'config/runtime.env'
    Set-Location (Join-Path $release 'api')
    if ($Service -eq 'api') {
        & $runtime -m dotenv -f $runtimeEnv run -- $runtime -m uvicorn app.main:app --host 127.0.0.1 --port $config.apiPort --no-proxy-headers
    } else {
        & $runtime -m dotenv -f $runtimeEnv run -- $runtime -m app.notification_worker
    }
}
exit $LASTEXITCODE
