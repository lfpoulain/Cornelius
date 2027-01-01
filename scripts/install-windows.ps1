# Installe Cornelius sous Windows 10 ou 11 (64 bits), l'équivalent de scripts/install-linux.sh.
# Vérifie Node.js, Python 3.12 et Git, puis installe les dépendances, compile l'interface,
# prépare la perception (.venv) et ses modèles, et crée .env s'il manque.
#
# Usage : powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1 [options]
#   -Vision            télécharge aussi LFM3-VL-2B pour la vision locale, adapté au moteur ONNX
#   -Gpu auto|cpu|nvidia|directml
#                      moteur ONNX de la vision locale (auto : garde le moteur déjà installé ;
#                      avec -Vision, NVIDIA si présente, sinon processeur ; directml : AMD ou
#                      Intel par DirectX 12)
#   -Wake              permet de dire « Cornelius » pour ouvrir la conversation
#   -Voice             permet aussi de reconnaître qui dit « Cornelius ». Comprend -Wake
#   -NoModels          ne télécharge aucun modèle, même avec -Wake ou -Voice
#   -NoBuild           ne compile pas l'interface (start.ps1 le fera au premier démarrage)
#   -Help              affiche cette aide
#
# Le script est rejouable : il garde .env, l'environnement Python et les modèles déjà vérifiés,
# et ne réinstalle les dépendances Node que si elles manquent ou ont changé.
# Il ne touche ni au pare-feu ni au démarrage automatique : voir le message de fin.
[CmdletBinding()]
param(
  [switch]$Vision,
  [ValidateSet('auto', 'cpu', 'nvidia', 'directml')]
  [string]$Gpu = 'auto',
  [switch]$Wake,
  [switch]$Voice,
  [switch]$NoModels,
  [switch]$NoBuild,
  [switch]$Help
)

. (Join-Path $PSScriptRoot 'lib.ps1')

if ($Help) {
  # L'aide est le commentaire d'en-tête de ce fichier.
  foreach ($line in (Get-Content -LiteralPath $PSCommandPath -Encoding UTF8)) {
    if ($line -notmatch '^#') { break }
    Write-Host ($line -replace '^# ?', '')
  }
  exit 0
}

function Write-Step {
  param([string]$Title)
  Write-Host ''
  Write-Host "== $Title" -ForegroundColor Cyan
}

# Lance un programme et arrête le script s'il échoue.
function Invoke-Checked {
  param([string]$What, [string]$FilePath, [string[]]$Arguments)
  & $FilePath @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$What a échoué (code $LASTEXITCODE)." }
}

Initialize-CorneliusDirs
Set-Location -LiteralPath $Root

# --- Logiciels nécessaires --------------------------------------------------------------
Write-Step 'Logiciels nécessaires'
if (-not [Environment]::Is64BitOperatingSystem) {
  throw 'Cornelius demande un Windows 64 bits.'
}
$problems = @()

$node = Resolve-CorneliusNode
$nodeProblem = Test-CorneliusNode -Node $node
if ($nodeProblem) {
  $range = Get-CorneliusNodeRange
  $problems += "$nodeProblem Installation : winget install -e --id OpenJS.NodeJS.$($range.Major), ou https://nodejs.org/"
} else {
  Write-Host "Node.js $(& $node --version) : $node"
}
$npm = Resolve-CorneliusNpm
if ($node -and -not $npm) {
  $problems += 'npm est introuvable dans le PATH : réinstallez Node.js (npm est fourni avec).'
}

# Python 3.12 : le lanceur py de python.org d'abord, sinon un python.exe en version 3.12. Son
# chemin n'est jamais relu sur sa sortie : celui d'un compte « Jérôme » en reviendrait illisible.
$python312 = $null
$python312Arguments = @()
$check = 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 12) else 1)'
$launcher = Get-Command 'py.exe' -ErrorAction SilentlyContinue
if ($launcher) {
  & $launcher.Source -3.12 -c $check 2>$null
  if ($LASTEXITCODE -eq 0) {
    $python312 = $launcher.Source
    $python312Arguments = @('-3.12')
  }
}
if (-not $python312) {
  foreach ($command in @(Get-Command 'python.exe' -All -ErrorAction SilentlyContinue)) {
    # L'alias du Microsoft Store (WindowsApps) ouvre la boutique au lieu de répondre.
    if ($command.Source -like '*\WindowsApps\*') { continue }
    & $command.Source -c $check 2>$null
    if ($LASTEXITCODE -eq 0) { $python312 = $command.Source; break }
  }
}
$venvPython = Join-Path $Root '.venv\Scripts\python.exe'
if ($python312) {
  Write-Host "Python 3.12 : $((@($python312) + $python312Arguments) -join ' ')"
} elseif (-not (Test-Path -LiteralPath $venvPython)) {
  $problems += ('Python 3.12 est introuvable. Installation : winget install -e --id Python.Python.3.12, ' +
    'ou https://www.python.org/downloads/windows/ (version 3.12, « Windows installer (64-bit) »).')
}

$git = Get-Command 'git.exe' -ErrorAction SilentlyContinue
if ($git) {
  Write-Host "Git : $($git.Source)"
} else {
  # Sans Git, Cornelius tourne, mais ne peut pas se mettre à jour (scripts\update.ps1).
  $problems += 'Git est introuvable. Installation : winget install -e --id Git.Git, ou https://git-scm.com/download/win'
}

if ($problems.Count -gt 0) {
  foreach ($problem in $problems) { Write-Warning $problem }
  throw ('Installation interrompue : installez ce qui manque, fermez puis rouvrez PowerShell ' +
    '(pour qu''il trouve les nouveaux logiciels), et relancez ce script.')
}

# --- Dépendances Node, configuration et interface ----------------------------------------
Write-Step 'Dépendances Node'
Sync-CorneliusDependencies
Write-Host 'Dépendances Node à jour.'

Write-Step 'Configuration (.env)'
# npm run setup crée .env s'il manque (mot de passe de départ, jeton de la perception) et, sur
# un .env existant, complète seulement les lignes manquantes.
Invoke-Checked -What 'npm run setup' -FilePath $npm -Arguments @('run', '--silent', 'setup')

if ($NoBuild) {
  Write-Host 'Compilation ignorée (-NoBuild) : start.ps1 la fera au premier démarrage.'
} elseif (Test-CorneliusBuildStale) {
  Write-Step "Compilation de l'interface"
  Invoke-CorneliusBuild
} else {
  Write-Step "Interface"
  Write-Host 'Interface déjà compilée et à jour.'
}

# --- Python 3.12 pour la perception -------------------------------------------------------
Write-Step 'Python 3.12 (perception)'
$createVenv = $python312Arguments + @('-m', 'venv', (Join-Path $Root '.venv'))
if (Test-Path -LiteralPath $venvPython) {
  # Un environnement existant est gardé : le supprimer reste un choix explicite.
  & $venvPython -c $check
  if ($LASTEXITCODE -ne 0) {
    Write-Warning '.venv n''utilise pas Python 3.12 (version validée) ; supprimez le dossier .venv pour le recréer.'
  } else {
    & $venvPython -m pip --version >$null 2>$null
    if ($LASTEXITCODE -eq 0) {
      Write-Host 'Environnement .venv déjà présent.'
    } elseif ($python312) {
      # Installation coupée avant pip : relancer le script suffit à la réparer.
      Write-Host 'Environnement .venv incomplet : réparation.'
      Invoke-Checked -What 'La réparation de .venv' -FilePath $python312 -Arguments $createVenv
    }
  }
} else {
  Invoke-Checked -What 'La création de .venv' -FilePath $python312 -Arguments $createVenv
}
if (-not (Test-Path -LiteralPath $venvPython)) { throw 'Impossible de créer .venv avec Python 3.12.' }

# Moteur ONNX déjà installé, à garder en mode auto : requirements.txt remet la version
# processeur par-dessus une version GPU.
$installedOnnx = & $venvPython -c @'
import importlib.metadata as m
for name in ('onnxruntime-gpu', 'onnxruntime-directml'):
    try:
        m.version(name)
        print(name)
        break
    except m.PackageNotFoundError:
        pass
'@ 2>$null
$installedOnnx = "$installedOnnx".Trim()

$pipQuiet = @('-m', 'pip', 'install', '--disable-pip-version-check')
Invoke-Checked -What 'La mise à jour de pip' -FilePath $venvPython -Arguments ($pipQuiet + @('--quiet', '--upgrade', 'pip'))
# Un moteur GPU déjà en place (et pas -Gpu cpu) reste tel quel : la version processeur de
# requirements.txt l'abîmerait, comme dans update.ps1 (docs/installation/gpu.md).
$requirements = Join-Path $Root 'perception\requirements.txt'
if ($installedOnnx -and $Gpu -ne 'cpu') {
  $filtered = Join-Path $RunDir 'install-requirements.txt'
  Get-Content -LiteralPath $requirements |
    Where-Object { $_ -notmatch '^onnxruntime==' } |
    Set-Content -LiteralPath $filtered -Encoding ascii
  $requirements = $filtered
}
Invoke-Checked -What 'L''installation des paquets de la perception' -FilePath $venvPython `
  -Arguments ($pipQuiet + @('-r', $requirements))

# --- Moteur ONNX de la vision locale ---------------------------------------------------------
Write-Step 'Vision locale : moteur ONNX'
function Test-CorneliusNvidia {
  $smi = Get-Command 'nvidia-smi.exe' -ErrorAction SilentlyContinue
  if (-not $smi) { return $false }
  & $smi.Source -L *> $null
  return $LASTEXITCODE -eq 0
}
if ($Gpu -eq 'auto') {
  if ($installedOnnx -eq 'onnxruntime-gpu') { $Gpu = 'nvidia' }
  elseif ($installedOnnx -eq 'onnxruntime-directml') { $Gpu = 'directml' }
  elseif ($Vision -and (Test-CorneliusNvidia)) { $Gpu = 'nvidia' }
  else { $Gpu = 'cpu' }
}
$gpuRequirements = Get-Content -LiteralPath (Join-Path $Root 'perception\requirements-gpu.txt') -Raw
switch ($Gpu) {
  'nvidia' {
    $spec = [regex]::Match($gpuRequirements, '(?m)^(onnxruntime-gpu)\[[^\]]*\](==[\d.]+)')
    $package = $spec.Groups[1].Value + $spec.Groups[2].Value
    & $venvPython -m pip uninstall -y onnxruntime onnxruntime-directml *> $null
    Invoke-Checked -What 'L''installation du moteur NVIDIA' -FilePath $venvPython `
      -Arguments ($pipQuiet + @('-r', 'perception\requirements-gpu.txt'))
    $engine = 'NVIDIA (CUDA)'
  }
  'directml' {
    $spec = [regex]::Match($gpuRequirements, 'onnxruntime-directml==[\d.]+')
    $package = if ($spec.Success) { $spec.Value } else { 'onnxruntime-directml' }
    & $venvPython -m pip uninstall -y onnxruntime onnxruntime-gpu *> $null
    Invoke-Checked -What 'L''installation du moteur DirectML' -FilePath $venvPython -Arguments ($pipQuiet + @($package))
    $engine = 'DirectML (AMD ou Intel)'
  }
  default {
    $package = $null
    if ($installedOnnx) {
      # Retour au processeur demandé (-Gpu cpu) : le moteur GPU laisse sa place.
      & $venvPython -m pip uninstall -y $installedOnnx *> $null
      $cpuRequirements = Get-Content -LiteralPath (Join-Path $Root 'perception\requirements.txt') -Raw
      $package = [regex]::Match($cpuRequirements, '(?m)^onnxruntime==[\d.]+').Value
    }
    $engine = 'processeur'
  }
}
if ($package) {
  # Les moteurs ONNX partagent le même dossier : désinstaller la version processeur efface des
  # fichiers communs, et pip croit la version GPU déjà en place. On la remet alors de force.
  & $venvPython -c 'from onnxruntime import InferenceSession' *> $null
  if ($LASTEXITCODE -ne 0) {
    Invoke-Checked -What 'La réparation du moteur ONNX' -FilePath $venvPython `
      -Arguments ($pipQuiet + @('--force-reinstall', '--no-deps', $package))
  }
}
Write-Host "Moteur ONNX : $engine."

# --- Modèles locaux ---------------------------------------------------------------------------
if ($NoModels) {
  Write-Host ''
  Write-Host 'Modèles ignorés (-NoModels).'
} else {
  Write-Step 'Modèles locaux (vérifiés par SHA-256)'
  if ($Vision) {
    # Visages, voix et vision, dans la version adaptée au moteur ONNX installé.
    Invoke-Checked -What 'Le téléchargement des modèles' -FilePath $venvPython `
      -Arguments @('perception\download_models.py', '--device', 'auto')
  } else {
    Invoke-Checked -What 'Le téléchargement des modèles' -FilePath $venvPython `
      -Arguments @('perception\download_models.py', '--no-vision')
    Write-Host 'Vision locale non téléchargée : relancez avec -Vision, ou installez-la depuis l''administration.'
  }
}

# --- Mot d'appel -----------------------------------------------------------------------------
# La reconnaissance de la voix ne sert qu'avec le mot d'appel : -Voice l'installe aussi.
if ($Voice) { $Wake = [switch]$true }
if ($Wake) {
  Write-Step "Mot d'appel local"
  Invoke-Checked -What 'L''installation du mot d''appel' -FilePath $venvPython `
    -Arguments ($pipQuiet + @('-r', 'perception\requirements-wake.txt'))
  Invoke-Checked -What 'L''installation de openWakeWord' -FilePath $venvPython `
    -Arguments ($pipQuiet + @('--no-deps', 'openwakeword==0.6.0'))
  if (-not $NoModels) {
    Invoke-Checked -What 'L''installation des modèles du mot d''appel' -FilePath $venvPython `
      -Arguments @('perception\install_wake_features.py')
  }
  if (-not (Test-Path -LiteralPath (Join-Path $Root 'models\cornelius.onnx'))) {
    Write-Warning 'placez le modèle du mot d''appel dans models\cornelius.onnx (docs/fonctionnalites/mot-d-appel.md).'
  }
}

# --- Reconnaissance de la voix ---------------------------------------------------------------
# Sur demande seulement : qui dit « Cornelius » (docs/fonctionnalites/reconnaissance-de-la-voix.md).
# Son paquet et son modèle s'installent à part, jamais avec les modèles de base.
$voiceFailed = $false
if ($Voice) {
  Write-Step 'Reconnaissance de la voix'
  Invoke-Checked -What 'L''installation de la reconnaissance de la voix' -FilePath $venvPython `
    -Arguments ($pipQuiet + @('-r', 'perception\requirements-voice.txt'))
  if (-not $NoModels) {
    & $venvPython perception\download_models.py --voice
    $voiceFailed = $LASTEXITCODE -ne 0
  }
}

# --- Mot de passe de l'administration --------------------------------------------------------
# Depuis un autre appareil, l'administration refuse le mot de passe de départ.
Write-Step "Mot de passe de l'administration"
& $npm run --silent password -- --if-default
if ($LASTEXITCODE -ne 0) { Write-Warning 'mot de passe inchangé : npm run password pour le choisir.' }

# --- Fin ---------------------------------------------------------------------------------------
Write-Step 'Terminé'
$port = Get-CorneliusPort
Write-Host 'Démarrage : powershell -ExecutionPolicy Bypass -File scripts\start.ps1'
Write-Host "Puis ouvrez l'administration : http://127.0.0.1:$port/admin"
Write-Host "Conversation : vérifiez votre fournisseur dans l'administration (docs/fonctionnalites/fournisseur-vocal.md)."
if ($NoModels) {
  Write-Host "Modèles ignorés. S'il en manque, relancez cette commande sans -NoModels."
} elseif ($Wake) {
  Write-Host 'Dans « Quand il écoute », choisissez « Cornelius » et vérifiez que le mot est indiqué comme prêt.'
  if ($voiceFailed) {
    Write-Warning 'Modèle de reconnaissance de la voix non téléchargé. Relancez avec -Voice pour réessayer.'
  } elseif ($Voice) {
    Write-Host 'Pour reconnaître qui parle, ouvrez le miroir puis « Membres du foyer » > « Mémoriser la voix ».'
  }
} else {
  Write-Host 'Dans « Quand il écoute », choisissez « Le regard ». Pour dire « Cornelius », relancez avec -Wake.'
}
Write-Host ''
Write-Host 'Ce que le script ne fait pas :'
Write-Host ('- Pare-feu : au premier démarrage, Windows demande d''autoriser Node.js. Cochez « Réseaux privés » ' +
  'pour ouvrir le miroir depuis un autre appareil (docs/utilisation/reseau-local.md).')
Write-Host ('- Démarrage avec Windows : Cornelius ne se lance pas tout seul. Relancez scripts\start.ps1 ' +
  'après un redémarrage, ou créez vous-même une tâche planifiée qui le lance.')
