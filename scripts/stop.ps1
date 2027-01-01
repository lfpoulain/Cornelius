# Arrête le backend, le frontend Vite, la perception locale et le worker d'images, lancés par
# scripts\start.ps1 (production) ou scripts\dev.ps1 (développement).
# Usage : powershell -ExecutionPolicy Bypass -File scripts\stop.ps1
[CmdletBinding()]
param()

. (Join-Path $PSScriptRoot 'lib.ps1')
Initialize-CorneliusDirs

$state = Get-CorneliusState
$stopped = @()

# Processus suivis dans le fichier d'état.
foreach ($name in @('perception', 'frontend', 'backend')) {
  $processId = 0
  if ($state.ContainsKey($name)) { $processId = [int]$state[$name] }
  if ($processId -gt 0 -and (Stop-CorneliusTree -ProcessId $processId -Name $name -Tracked)) {
    $stopped += "$name (PID $processId)"
  }
}

# Après un redémarrage depuis l'administration, le serveur a changé de PID.
foreach ($name in @('frontend', 'backend')) {
  $port = if ($name -eq 'frontend') { Get-CorneliusDevPort } else { Get-CorneliusPort }
  $owner = Get-CorneliusPortOwner -Port $port
  if ($owner -gt 0 -and (Stop-CorneliusTree -ProcessId $owner -Name $name)) {
    $stopped += "port $port (PID $owner)"
  }
}
# Le serveur d'abord, pour qu'il ne relance pas la perception. Après une erreur, il peut attendre
# avant de repartir, sans écouter aucun port.
foreach ($name in @('backend', 'perception', 'image')) {
  foreach ($workerPid in @(Get-CorneliusWorkerPids -Name $name)) {
    if (Stop-CorneliusTree -ProcessId $workerPid -Name $name) { $stopped += "$name (PID $workerPid)" }
  }
}

if (Test-Path -LiteralPath $StateFile) { Remove-Item -LiteralPath $StateFile -Force }

if ($stopped.Count -gt 0) {
  Write-Host ('Arrêté : ' + ($stopped -join ', '))
} else {
  Write-Host 'Aucun processus Cornelius actif.'
}
