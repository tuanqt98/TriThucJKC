#Requires -Version 7.2
#Requires -RunAsAdministrator
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string] $Root,
    [Parameter(Mandatory)] [ValidatePattern('^trithuc-jkc-[0-9]{8}-[0-9]{6}-[a-f0-9]{10}$')] [string] $Release,
    [switch] $Migrate
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $IsWindows) { throw 'Run this script on the Windows staging host.' }
$Root = (Resolve-Path -LiteralPath $Root).Path
$directory = Join-Path $Root "releases/$Release"
$python = Join-Path $directory 'venv/Scripts/python.exe'
$maintainer = Join-Path $directory 'windows/maintain-release.py'
$manifest = Get-Content -LiteralPath (Join-Path $directory 'manifest.json') -Raw | ConvertFrom-Json
$config = Get-Content -LiteralPath (Join-Path $Root 'config/server.json') -Raw | ConvertFrom-Json
if ($manifest.name -cne $Release -or $manifest.apiPort -ne $config.apiPort) { throw 'Release and server config do not match.' }

$services = @('TriThucJKC-Api', 'TriThucJKC-Web', 'TriThucJKC-Worker')
$pointer = Join-Path $Root 'current.txt'
$lock = [IO.File]::Open((Join-Path $Root 'deploy.lock'), 'OpenOrCreate', 'ReadWrite', 'None')

function Invoke-Maintenance {
    param([string[]] $Arguments)
    $result = & $python $maintainer @Arguments --root $Root
    if ($LASTEXITCODE -ne 0) { throw "Release maintenance failed ($($Arguments[0])). See the preceding error." }
    $result
}

function Set-CurrentRelease {
    param([string] $Name)
    $next = Join-Path $Root "current-$([guid]::NewGuid()).tmp"
    try {
        [IO.File]::WriteAllText($next, "$Name`n")
        [IO.File]::Move($next, $pointer, $true)
    } finally {
        if ([IO.File]::Exists($next)) { [IO.File]::Delete($next) }
    }
}

function Wait-Ready {
    $origin = $config.origin.TrimEnd('/')
    $addresses = @(
        "http://127.0.0.1:$($config.apiPort)/api/v1/health/ready"
        "$origin/api/v1/health/ready"
        "$origin/login"
    )
    $deadline = [DateTime]::UtcNow.AddSeconds(75)
    do {
        try {
            foreach ($address in $addresses) {
                $response = Invoke-WebRequest -Uri $address -TimeoutSec 5
                if ($response.StatusCode -ne 200) { throw 'Unexpected health status.' }
            }
            return
        } catch {
            Start-Sleep -Seconds 2
        }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Readiness failed through local API or HTTPS. Check the JKC service logs and TLS trust.'
}

try {
    $previous = if (Test-Path -LiteralPath $pointer) { (Get-Content -LiteralPath $pointer -Raw).Trim() } else { $null }
    if ($previous -and $previous -cnotmatch '^trithuc-jkc-[0-9]{8}-[0-9]{6}-[a-f0-9]{10}$') {
        throw 'Invalid current release.'
    }
    $running = @()
    foreach ($name in $services) {
        $service = Get-Service -Name $name
        if ($service.Status -eq 'Running') { $running += $name }
        elseif ($service.Status -ne 'Stopped') { throw "$name is in a transitional state." }
    }
    if (-not $previous -and $running.Count) { throw 'A JKC service is running without a current release.' }
    $status = Invoke-Maintenance @('status') | ConvertFrom-Json
    $schemaChange = $status.current -ne $status.target
    if ($schemaChange -and -not $Migrate) { throw 'This release needs migration. Re-run with -Migrate after reviewing its notes.' }
    $backup = Join-Path $Root ("backups/{0}-{1}" -f [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss'), [guid]::NewGuid().ToString('N').Substring(0, 8))
    $migrationAttempted = $false
    $switched = $false
    try {
        foreach ($name in @('TriThucJKC-Worker', 'TriThucJKC-Web', 'TriThucJKC-Api')) {
            if ($running -contains $name) {
                Stop-Service -Name $name
                (Get-Service -Name $name).WaitForStatus('Stopped', [TimeSpan]::FromSeconds(45))
            }
        }
        Invoke-Maintenance @('snapshot', '--backup', $backup)
        if ($schemaChange) {
            $migrationAttempted = $true
            Invoke-Maintenance @('migrate')
        }
        Set-CurrentRelease $Release
        $switched = $true
        Start-Service -Name 'TriThucJKC-Api', 'TriThucJKC-Web'
        Wait-Ready
        Start-Service -Name 'TriThucJKC-Worker'
        (Get-Service -Name 'TriThucJKC-Worker').WaitForStatus('Running', [TimeSpan]::FromSeconds(15))
        Write-Output "Active release: $Release"
        Write-Output "Backup: $backup"
    } catch {
        $failure = $_
        if ($switched) {
            foreach ($name in @('TriThucJKC-Worker', 'TriThucJKC-Web', 'TriThucJKC-Api')) {
                if ((Get-Service -Name $name).Status -ne 'Stopped') {
                    Stop-Service -Name $name
                    (Get-Service -Name $name).WaitForStatus('Stopped', [TimeSpan]::FromSeconds(45))
                }
            }
        }
        if ($migrationAttempted) {
            throw "Activation failed after a migration attempt. Services were left stopped. Backup: $backup. $failure"
        }
        if ($switched -and $previous) { Set-CurrentRelease $previous }
        if ($switched -and -not $previous) { Remove-Item -LiteralPath $pointer }
        foreach ($name in $running) {
            if ((Get-Service -Name $name).Status -ne 'Running') { Start-Service -Name $name }
        }
        throw $failure
    }
} finally {
    $lock.Dispose()
}
