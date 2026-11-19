# Run ONCE in an ADMINISTRATOR PowerShell. Keeps this PC awake and keeps Ubuntu (WSL) running.
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
powercfg /setactive SCHEME_CURRENT

$arg = '-WindowStyle Hidden -Command "wsl.exe -d __DISTRO__ --exec /bin/sleep infinity"'
$a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
$t = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable
Register-ScheduledTask -TaskName 'MehranaKeepAlive' -Action $a -Trigger $t -Settings $s -Force | Out-Null
Start-ScheduledTask -TaskName 'MehranaKeepAlive'
Write-Host 'Done. The PC will not sleep on power, and Ubuntu stays running after you sign in.'
