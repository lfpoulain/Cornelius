#!/usr/bin/env bash
# Installe Cornelius sur Linux : Debian, Ubuntu, Arch et leurs dérivées, en x86-64 ou en ARM64
# (Raspberry Pi 4 et 5 sous Raspberry Pi OS 64 bits compris).
#
# Usage : scripts/install-linux.sh [options]
#   --system-deps         installe les paquets du système (apt ou pacman, avec sudo)
#   --gpu auto|cpu|nvidia|amd
#                         moteur ONNX de la vision locale (auto : garde un moteur GPU installé,
#                         sinon NVIDIA si présent, sinon CPU ;
#                         amd : MIGraphX, réservé aux Radeon dédiées prises en charge par ROCm ;
#                         CPU seulement en ARM64)
#   --wake                permet de dire « Cornelius » pour ouvrir la conversation
#   --voice               permet aussi de reconnaître qui dit « Cornelius ». Comprend --wake
#   --no-models           ne télécharge aucun modèle, même avec --wake ou --voice
#   --no-build            ne compile pas l’interface
#   --systemd             installe et démarre les services utilisateur (serveur, perception),
#                         lancés au démarrage même sans session ouverte (loginctl, avec sudo)
#   -h, --help            affiche cette aide
#
# Le script est rejouable : il garde .env, l’environnement Python et les modèles déjà vérifiés.
set -euo pipefail
# shellcheck source=scripts/lib.sh
. "$(dirname "$0")/lib.sh"

system_deps=0
gpu=auto
wake=0
voice=0
voice_failed=0
models=1
build=1
systemd=0
while [ $# -gt 0 ]; do
  case "$1" in
    --system-deps) system_deps=1 ;;
    --gpu)
      [ $# -ge 2 ] || { echo "--gpu attend auto, cpu, nvidia ou amd." >&2; exit 2; }
      gpu="$2"; shift ;;
    --wake) wake=1 ;;
    --voice) voice=1; wake=1 ;;
    --no-models) models=0 ;;
    --no-build) build=0 ;;
    --systemd) systemd=1 ;;
    -h | --help) sed -n '2,/^# Le script/p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Option inconnue : $1 (voir --help)" >&2; exit 2 ;;
  esac
  shift
done
case "$gpu" in auto | cpu | nvidia | amd) ;; *) echo "--gpu attend auto, cpu, nvidia ou amd." >&2; exit 2 ;; esac

# Version de uv utilisée seulement si Python 3.12 manque au système.
UV_VERSION=0.12.23
# ONNX Runtime MIGraphX publié par AMD pour ROCm (même version que la doc AMD).
ROCM_RELEASE=7.2.1

step() { printf '\n== %s\n' "$1"; }
warn() { printf 'Attention : %s\n' "$1" >&2; }
die() { printf 'Erreur : %s\n' "$1" >&2; exit 1; }

if [ "$(id -u)" = 0 ] && [ -n "${SUDO_USER:-}" ]; then
  die "lancez ce script sans sudo : il demande lui-même les droits quand il en a besoin. Avec sudo, les fichiers et les services appartiendraient à root."
fi
cd "$ROOT"
init_dirs

# --- Distribution ----------------------------------------------------------------
family=other
if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  case " ${ID:-} ${ID_LIKE:-} " in
    *" arch "*) family=arch ;;
    *" debian "* | *" ubuntu "*) family=debian ;;
  esac
fi
echo "Distribution : ${PRETTY_NAME:-inconnue} (famille $family)."

# --- Processeur et petite machine ------------------------------------------------------
# Les roues Python (ONNX Runtime, OpenCV) n’existent qu’en 64 bits : x86-64 ou ARM64.
case "$(uname -m)" in
  x86_64 | amd64) arch=x64 ;;
  aarch64 | arm64) arch=arm64 ;;
  *) die "processeur $(uname -m) non pris en charge : Cornelius demande un système 64 bits (x86-64 ou ARM64). Sur Raspberry Pi, installez Raspberry Pi OS 64 bits." ;;
esac
board="$(board_model)"
echo "Processeur : $(uname -m)${board:+ ($board)}."
small=0
if small_machine; then
  small=1
  echo "Petite machine : sans vision locale ni génération d’images locale (OpenAI reste proposé)."
fi

if [ "$system_deps" = 1 ]; then
  step "Paquets du système"
  case "$family" in
    debian)
      sudo apt-get update
      sudo apt-get install -y git ca-certificates curl python3 python3-venv iproute2 procps
      ;;
    arch) sudo pacman -S --needed --noconfirm git python uv iproute2 procps-ng ;;
    *) warn "distribution non reconnue : installez git, Python 3 et Node.js 24." ;;
  esac
fi

# --- Node.js 24 (fichier .nvmrc) -----------------------------------------------------
step "Node.js"
node_ok() {
  command -v node >/dev/null 2>&1 && node_supported
}
if ! node_ok && command -v fnm >/dev/null 2>&1; then
  fnm install "$(cat .nvmrc)" && eval "$(fnm env)" && fnm use "$(cat .nvmrc)"
fi
if ! node_ok && [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh" && nvm install && nvm use
fi
if ! node_ok; then
  die "Node.js 24.2 ou plus récent (version 24) est requis, voir .nvmrc. Sans droits administrateur :
  curl -fsSL https://fnm.vercel.app/install | bash
puis ouvrez un nouveau terminal et relancez ce script (il installera la version de .nvmrc)."
fi
NODE_BIN="$(node -p 'process.execPath')"
echo "Node $(node --version) : $NODE_BIN"

step "Dépendances Node et configuration"
# npm ci efface d’abord tout le dossier : inutile, et long, quand rien n’a changé.
dependencies_ready || npm ci
npm run setup
if [ "$build" = 1 ]; then npm run build; fi

# --- Python 3.12 pour la perception -------------------------------------------------------
step "Python 3.12 (perception)"
venv_is_312() {
  .venv/bin/python -c 'import sys; raise SystemExit(0 if sys.version_info[:2] == (3, 12) else 1)'
}
if [ -x .venv/bin/python ] && ! .venv/bin/python -m pip --version >/dev/null 2>&1; then
  # Installation coupée avant pip : rien à garder, et la suite échouerait à chaque essai.
  echo "Environnement .venv incomplet : recréé."
  rm -rf .venv
fi
if [ -x .venv/bin/python ]; then
  # Un environnement existant est gardé : le supprimer reste un choix explicite.
  venv_is_312 || warn ".venv n’utilise pas Python 3.12 (version validée) ; supprimez-le pour le recréer."
else
  if command -v python3.12 >/dev/null 2>&1; then
    python3.12 -m venv .venv
  else
    # Debian 12 fournit 3.11, Debian 13 et Arch une version plus récente : uv installe un
    # Python 3.12 autonome, sans toucher au Python du système.
    uv_bin="$(command -v uv || true)"
    if [ -z "$uv_bin" ]; then
      python3 -m venv .local/uv
      .local/uv/bin/python -m pip install --quiet "uv==$UV_VERSION"
      uv_bin="$ROOT/.local/uv/bin/uv"
    fi
    "$uv_bin" venv --seed --python 3.12 .venv
  fi
fi
[ -x .venv/bin/python ] || die "impossible de créer .venv avec Python 3.12."
.venv/bin/python -m pip install --disable-pip-version-check --quiet --upgrade pip

# --- Accélération de la vision locale (ONNX Runtime) -----------------------------------
step "Vision locale : moteur ONNX"
has_nvidia() { command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi -L >/dev/null 2>&1; }
# Les paquets onnxruntime, onnxruntime-gpu et onnxruntime-migraphx écrivent dans le même dossier.
# Si une ancienne installation avait plusieurs paquets, désinstaller le moteur en trop peut
# effacer des fichiers communs. Vérifier la présence de la classe utilisée par la perception.
repair_onnx() {
  .venv/bin/python -c 'from onnxruntime import InferenceSession' >/dev/null 2>&1 && return 0
  .venv/bin/python -m pip install --disable-pip-version-check --force-reinstall --no-deps "$@"
}
if [ "$arch" = arm64 ] && [ "$gpu" != auto ] && [ "$gpu" != cpu ]; then
  die "--gpu $gpu n’est pas proposé en ARM64 : la vision locale y tourne sur le processeur."
fi
if [ "$gpu" = auto ]; then
  if [ "$arch" = arm64 ]; then gpu=cpu
  elif .venv/bin/python -m pip show --quiet onnxruntime-migraphx >/dev/null 2>&1; then gpu=amd
  elif .venv/bin/python -m pip show --quiet onnxruntime-gpu >/dev/null 2>&1 || has_nvidia; then gpu=nvidia
  else gpu=cpu; fi
fi
# Ne pas écraser un moteur GPU existant en réinstallant la perception ou le mot d'appel.
requirements=perception/requirements.txt
if [ "$gpu" != cpu ]; then
  requirements="$RUN_DIR/install-requirements.txt"
  grep -v '^onnxruntime==' perception/requirements.txt >"$requirements"
else
  .venv/bin/python -m pip uninstall -y onnxruntime-gpu onnxruntime-migraphx >/dev/null 2>&1 || true
fi
.venv/bin/python -m pip install --disable-pip-version-check -r "$requirements"
case "$gpu" in
  nvidia)
    .venv/bin/python -m pip uninstall -y onnxruntime onnxruntime-migraphx >/dev/null 2>&1 || true
    .venv/bin/python -m pip install --disable-pip-version-check -r perception/requirements-gpu.txt
    repair_onnx "$(sed -n 's/^\(onnxruntime-gpu\)\[[^]]*\]\(==.*\)$/\1\2/p' perception/requirements-gpu.txt | head -n 1)"
    ;;
  amd)
    [ -d /opt/rocm ] || die "ROCm est absent (/opt/rocm) : installez-le d’abord (docs/installation/gpu.md)."
    warn "MIGraphX n’est pris en charge par AMD que sur les Radeon dédiées. Sur un Ryzen AI (Radeon 890M),
gardez --gpu cpu pour la vision et utilisez ROCm pour la génération d’images (docs/installation/gpu.md)."
    .venv/bin/python -m pip uninstall -y onnxruntime onnxruntime-gpu >/dev/null 2>&1 || true
    .venv/bin/python -m pip install --disable-pip-version-check onnxruntime-migraphx \
      -f "https://repo.radeon.com/rocm/manylinux/rocm-rel-$ROCM_RELEASE/"
    repair_onnx onnxruntime-migraphx -f "https://repo.radeon.com/rocm/manylinux/rocm-rel-$ROCM_RELEASE/"
    ;;
  cpu)
    repair_onnx "$(grep '^onnxruntime==' perception/requirements.txt)"
    if [ "$small" = 1 ]; then echo "Vision locale désactivée sur cette machine."
    else echo "Vision sur le CPU (décodeur q4 et encodeur q8)."; fi
    ;;
esac

if [ "$models" = 1 ]; then
  step "Modèles locaux (vérifiés par SHA-256)"
  # Visages et parole d’abord : indispensables et légers.
  .venv/bin/python perception/download_models.py --no-vision
  if [ "$small" = 0 ]; then
    # Facultative et lourde : sur une connexion lente, elle ne doit pas faire échouer le reste.
    echo "Vision locale (Cornelius décrit ce qu’il voit) : 1,7 Go à télécharger, 3,9 Go avec une carte graphique."
    .venv/bin/python perception/download_models.py --vision-only --device auto ||
      warn "vision locale non téléchargée. Tout le reste fonctionne ; installez-la plus tard dans Modules → Vision."
  fi
fi

if [ "$wake" = 1 ]; then
  step "Mot d’appel local"
  .venv/bin/python -m pip install --disable-pip-version-check -r perception/requirements-wake.txt
  .venv/bin/python -m pip install --disable-pip-version-check --no-deps openwakeword==0.6.0
  if [ "$models" = 1 ]; then .venv/bin/python perception/install_wake_features.py; fi
  [ -f models/cornelius.onnx ] || warn "placez le modèle du mot d’appel dans models/cornelius.onnx (docs/fonctionnalites/mot-d-appel.md)."
fi

# Reconnaissance de la voix, sur demande seulement : qui dit « Cornelius »
# (docs/fonctionnalites/reconnaissance-de-la-voix.md). Son paquet et son modèle s’installent à
# part, jamais avec les modèles de base.
if [ "$voice" = 1 ]; then
  step "Reconnaissance de la voix"
  .venv/bin/python -m pip install --disable-pip-version-check -r perception/requirements-voice.txt
  if [ "$models" = 1 ]; then
    .venv/bin/python perception/download_models.py --voice || voice_failed=1
  fi
fi

# --- Accès à la caméra --------------------------------------------------------------------
step "Caméra"
cameras="$(ls /dev/video* 2>/dev/null || true)"
if [ -z "$cameras" ]; then
  warn "aucune caméra /dev/video* détectée."
else
  for camera in $cameras; do
    if [ ! -r "$camera" ]; then
      warn "$camera n’est pas lisible : sudo usermod -aG video \"$USER\" puis reconnectez-vous."
      break
    fi
  done
  echo "Caméras : $(echo "$cameras" | tr '\n' ' ')"
fi

# --- Services systemd utilisateur -------------------------------------------------------
if [ "$systemd" = 1 ]; then
  step "Services systemd (utilisateur)"
  command -v systemctl >/dev/null 2>&1 || die "systemd est absent : utilisez scripts/start.sh."
  port="$(server_port)"
  units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
  mkdir -p "$units"
  # ExecStart découpe ses arguments aux espaces. WorkingDirectory prend le chemin entier.
  # Dans les deux directives, %% désigne le caractère % du chemin.
  unit_executable() {
    local path="${1//\\/\\\\}"
    path="${path//\"/\\\"}"
    printf '"%s"' "${path//%/%%}"
  }
  cat >"$units/cornelius.service" <<UNIT
[Unit]
Description=Cornelius, serveur du miroir

[Service]
Type=exec
WorkingDirectory=${ROOT//%/%%}
ExecStart=$(unit_executable "$NODE_BIN") --env-file-if-exists=.env --import tsx server/index.ts
Restart=always
RestartSec=3
# Le serveur ferme la session distante et arrête le worker d’images avant de quitter.
TimeoutStopSec=20

[Install]
WantedBy=default.target
UNIT
  cat >"$units/cornelius-perception.service" <<UNIT
[Unit]
Description=Cornelius, perception locale (caméra, voix, vision)
After=cornelius.service
Wants=cornelius.service

[Service]
Type=exec
WorkingDirectory=${ROOT//%/%%}
ExecStart=$(unit_executable "$ROOT/.venv/bin/python") perception/worker.py
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
UNIT
  # Ancienne unité du mode kiosque, retirée du projet : elle ne doit plus démarrer.
  systemctl --user disable --now cornelius-kiosk.service 2>/dev/null || true
  rm -f "$units/cornelius-kiosk.service"
  systemctl --user daemon-reload
  # Une réinstallation peut avoir changé de moteur ou ajouté le mot d'appel. Une unité
  # déjà active conserverait son ancien processus avec « enable --now » seul.
  services=(cornelius.service cornelius-perception.service)
  systemctl --user enable "${services[@]}"
  # Cornelius déjà lancé par scripts/start.sh tiendrait le port, et le service échouerait en boucle.
  "$ROOT/scripts/stop.sh" >/dev/null
  systemctl --user restart "${services[@]}"
  wait_server "$port" 60
  for service in "${services[@]}"; do
    systemctl --user is-active --quiet "$service" ||
      die "$service n’a pas démarré. Consultez journalctl --user -u $service."
  done
  echo "Services actifs. Journaux : journalctl --user -u cornelius -f"
  # Sans « linger », systemd arrête les services à la fin de la dernière session (fermeture du
  # terminal SSH) et ne les lance pas au démarrage tant que personne ne se connecte.
  if [ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null || true)" != yes ]; then
    if sudo loginctl enable-linger "$USER"; then
      echo "Services lancés au démarrage de l’ordinateur, sans ouverture de session."
    else
      warn "les services s’arrêteront à la fermeture de votre session. Pour les garder : sudo loginctl enable-linger \"$USER\""
    fi
  fi
fi

# Depuis un autre appareil, l’administration refuse le mot de passe de départ : sur une
# installation par SSH, c’est ici qu’on peut le changer.
step "Mot de passe de l’administration"
npm run --silent password -- --if-default || warn "mot de passe inchangé : npm run password pour le choisir."

step "Terminé"
port="$(server_port)"
echo "Administration : http://127.0.0.1:$port/admin"
https_port="$(env_number CORNELIUS_HTTPS_PORT)"
lan_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
if [ -n "$lan_ip" ] && ! grep -Eqi '^CORNELIUS_LAN=(0|false|non|no)\s*$' .env; then
  echo "Depuis un autre appareil : https://$lan_ip:${https_port:-$((port + 443))}/admin (certificat à accepter)."
fi
echo "Conversation : vérifiez votre fournisseur dans l’administration (docs/fonctionnalites/fournisseur-vocal.md)."
if [ "$models" = 0 ]; then
  echo "Modèles ignorés. S’il en manque, relancez cette commande sans --no-models."
elif [ "$wake" = 1 ]; then
  echo "Dans « Quand il écoute », choisissez « Cornelius » et vérifiez que le mot est indiqué comme prêt."
  if [ "$voice_failed" = 1 ]; then
    warn "modèle de reconnaissance de la voix non téléchargé. Relancez avec --voice pour réessayer."
  elif [ "$voice" = 1 ]; then
    echo "Pour reconnaître qui parle, ouvrez le miroir puis « Membres du foyer » → « Mémoriser la voix »."
  fi
else
  echo "Dans « Quand il écoute », choisissez « Le regard ». Pour dire « Cornelius », relancez avec --wake."
fi
[ "$systemd" = 1 ] || echo "Démarrage : scripts/start.sh (arrêt : scripts/stop.sh), ou relancez avec --systemd."
