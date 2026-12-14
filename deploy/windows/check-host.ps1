#Requires -Version 5.1
[CmdletBinding()]
param([int[]] $Ports = @(18100, 18101, 18443, 15432, 13310))

$ErrorActionPreference = 'Stop'
$os = Get-CimInstance -ClassName Win32_OperatingSystem
[pscustomobject]@{ Computer = $env:COMPUTERNAME; OS = $os.Caption; Architecture = $os.OSArchitecture }
$listeners = @(Get-NetTCPConnection -State Listen)
foreach ($port in $Ports) {
    $active = @($listeners | Where-Object LocalPort -eq $port)
    [pscustomobject]@{
        Port = $port
        Listening = $active.Count -ne 0
        Addresses = ($active.LocalAddress -join ', ')
        ProcessIds = ($active.OwningProcess -join ', ')
    }
}
