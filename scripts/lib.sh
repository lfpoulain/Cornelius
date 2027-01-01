# Fonctions partagées par les scripts Linux de Cornelius (Debian, Ubuntu, Arch).
# Ce fichier se charge avec : . "$(dirname "$0")/lib.sh"
# shellcheck shell=bash

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT/data/run"
LOG_DIR="$RUN_DIR/logs"

init_dirs() {
  mkdir -p "$LOG_DIR"
}

# Nombre d’une clé de .env, lu comme Node (--env-file) et comme lib.ps1 : espaces autour du
# signe égal, guillemets facultatifs, « export » et commentaire de fin de ligne admis ; la
# dernière ligne l’emporte. Sans cela, PORT="3100" faisait attendre le serveur sur 3000.
env_number() {
  local inherited="${!1:-}"
  if [[ "$inherited" =~ ^[0-9]+$ ]]; then echo "$inherited"; return 0; fi
  [ -f "$ROOT/.env" ] || return 0
  sed -n "s/^[[:space:]]*\(export[[:space:]][[:space:]]*\)\{0,1\}$1[[:space:]]*=[[:space:]]*[\"']\{0,1\}\([0-9][0-9]*\)[\"']\{0,1\}[[:space:]]*\(#.*\)\{0,1\}\$/\2/p" "$ROOT/.env" | tail -n 1
}

# Mot d’une clé de .env, lu de la même façon (oui, 1, auto…) ; vide si elle manque.
env_word() {
  local inherited="${!1:-}"
  if [ -n "$inherited" ]; then echo "$inherited"; return 0; fi
  [ -f "$ROOT/.env" ] || return 0
  sed -n "s/^[[:space:]]*\(export[[:space:]][[:space:]]*\)\{0,1\}$1[[:space:]]*=[[:space:]]*[\"']\{0,1\}\([^\"'#[:space:]]*\).*\$/\2/p" "$ROOT/.env" | tail -n 1
}

# Port du serveur : celui de .env, sinon 3000.
server_port() {
  local port
  port="$(env_number PORT)"
  echo "${port:-3000}"
}

# Port de l’interface de développement (Vite) : CORNELIUS_DEV_PORT de .env, sinon 5173.
dev_port() {
  local port
  port="$(env_number CORNELIUS_DEV_PORT)"
  echo "${port:-5173}"
}

# Nom de la carte donné par le device tree (« Raspberry Pi 5 Model B Rev 1.0 »), vide sur un PC.
board_model() {
  if [ -r /proc/device-tree/model ]; then tr -d '\0' </proc/device-tree/model; fi
}

# Petite machine (Raspberry Pi) : sans vision locale ni images locales. CORNELIUS_SMALL_MACHINE,
# dans l’environnement ou dans .env, impose 1 ou 0 ; le serveur applique la même règle.
small_machine() {
  local forced
  forced="$(env_word CORNELIUS_SMALL_MACHINE)"
  case "$(echo "$forced" | tr '[:upper:]' '[:lower:]')" in
    1 | true | oui | yes) return 0 ;;
    0 | false | non | no) return 1 ;;
  esac
  case "$(board_model)" in "Raspberry Pi"*) return 0 ;; esac
  return 1
}

# Services systemd de cette installation (install-linux.sh --systemd). Ils lancent et relancent
# Cornelius : un second serveur démarré à côté se battrait avec eux pour le port.
managed_by_systemd() {
  local unit="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/cornelius.service"
  command -v systemctl >/dev/null 2>&1 || return 1
  grep -Fxq "WorkingDirectory=${ROOT//%/%%}" "$unit" 2>/dev/null || return 1
  systemctl --user is-enabled --quiet cornelius.service 2>/dev/null
}

perception_python() {
  local python="$ROOT/.venv/bin/python"
  if [ -x "$python" ]; then echo "$python"; fi
}

pid_alive() {
  [[ "${1:-}" =~ ^[1-9][0-9]*$ ]] && [ "$1" -gt 1 ] && kill -0 "$1" 2>/dev/null
}

# Un port occupé ou un PID réutilisé après un redémarrage ne prouve rien. Vérifier la
# commande et le chemin du programme avant de le réutiliser ou de l'arrêter.
service_matches() {
  local pid="$1" service="$2" script runtime
  local -a args=()
  pid_alive "$pid" || return 1
  mapfile -d '' -t args 2>/dev/null <"/proc/$pid/cmdline" || return 1
  [ "${#args[@]}" -ge 2 ] || return 1
  runtime="${args[0]##*/}"
  case "$service:$runtime" in
    backend:node | backend:nodejs) script=server/index.ts ;;
    frontend:node | frontend:nodejs) script=node_modules/vite/bin/vite.js ;;
    perception:python*) script=perception/worker.py ;;
    image:python*) script=image_generation/worker.py ;;
    *) return 1 ;;
  esac
  local arg="${args[1]}"
  if [ "$service" = backend ]; then
    if [ "${#args[@]}" -lt 4 ] || [ "${args[-3]}" != --import ] || [ "${args[-2]}" != tsx ]; then return 1; fi
    arg="${args[-1]}"
  fi
  [ "$arg" = "$ROOT/$script" ] || { [ "$arg" = "$script" ] && [ "/proc/$pid/cwd" -ef "$ROOT" ]; }
}

read_pid() {
  cat "$RUN_DIR/$1.pid" 2>/dev/null || true
}

# Lance une commande détachée du terminal ; journaux dans data/run/logs.
start_service() {
  local name="$1"
  shift
  nohup "$@" >"$LOG_DIR/$name.out.log" 2>"$LOG_DIR/$name.err.log" </dev/null &
  echo "$!" >"$RUN_DIR/$name.pid"
  echo "$name lancé (PID $!)."
}

# Arrêt propre (SIGTERM), puis forcé après 5 s : le serveur ferme d’abord la session distante.
stop_pid() {
  local pid="$1"
  pid_alive "$pid" || return 1
  kill -TERM "$pid" 2>/dev/null || true
  local _
  for _ in $(seq 1 50); do
    pid_alive "$pid" || return 0
    sleep 0.1
  done
  kill -KILL "$pid" 2>/dev/null || true
  return 0
}

# Processus qui écoute un port TCP local : ss (iproute2), sinon lsof ou fuser. Vide si aucun
# outil n’est installé ; les fichiers PID suffisent alors.
port_owner() {
  local pid=""
  if command -v ss >/dev/null 2>&1; then
    pid="$(ss -Hltnp "sport = :$1" 2>/dev/null | sed -n 's/.*pid=\([0-9][0-9]*\).*/\1/p' | head -n 1 || true)"
  elif command -v lsof >/dev/null 2>&1; then
    pid="$(lsof -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | head -n 1 || true)"
  elif command -v fuser >/dev/null 2>&1; then
    pid="$(fuser "$1/tcp" 2>/dev/null | tr -s ' ' '\n' | sed -n 's/[^0-9]//g;/./p' | head -n 1 || true)"
  fi
  echo "$pid"
}

# Processus de cette installation, trouvés par leur commande : même après une relance faite par le
# serveur, et même sans port ouvert.
worker_pids() {
  local pid entry pattern='worker[.]py'
  if [ "$1" = backend ]; then pattern='server/index[.]ts'; fi
  if command -v pgrep >/dev/null 2>&1; then
    while read -r pid; do
      if service_matches "$pid" "$1"; then echo "$pid"; fi
    done < <(pgrep -f -- "$pattern" 2>/dev/null)
  else
    for entry in /proc/[0-9]*; do
      pid="${entry##*/}"
      if service_matches "$pid" "$1"; then echo "$pid"; fi
    done
  fi
}

# Attend l’état du serveur Cornelius ou la réponse de l’interface de développement.
# Avec un PID en troisième argument, renonce dès que ce processus s’arrête.
wait_http() {
  node "$ROOT/scripts/wait-server.mjs" "$1" "${2:-60}" "${3:-}"
}

# Version de Node admise : celle de package.json (engines : >=24.2.0 <25). Une seule règle pour
# l’installation et le démarrage ; lib.ps1 applique la même.
node_supported() {
  node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a===24&&b>=2?0:1)'
}

# Vérifie ce dont le serveur a besoin (Node 24.2, dépendances, .env) ; arrête le script sinon.
check_prerequisites() {
  local problems=()
  if ! command -v node >/dev/null 2>&1; then
    problems+=("Node.js est introuvable dans le PATH : installez Node.js 24 (fichier .nvmrc).")
  elif ! node_supported; then
    problems+=("Node.js $(node --version) détecté : Cornelius demande Node.js 24, à partir de 24.2 (node:sqlite, --env-file-if-exists). Voir .nvmrc.")
  fi
  [ -f "$ROOT/.env" ] || problems+=("Fichier .env absent : lancez « npm run setup » à la racine du projet.")
  if [ "${#problems[@]}" -gt 0 ]; then
    printf 'Attention : %s\n' "${problems[@]}" >&2
    echo "Cornelius ne peut pas démarrer : corrigez les points ci-dessus puis relancez." >&2
    exit 1
  fi
}

# Dépendances npm complètes et à jour : outils présents, et package-lock.json inchangé depuis la
# dernière installation réussie (npm écrit node_modules/.package-lock.json en dernier).
dependencies_ready() {
  local file
  for file in .package-lock.json tsx/package.json typescript/package.json vite/package.json .bin/tsc; do
    [ -e "$ROOT/node_modules/$file" ] || return 1
  done
  [ ! -f "$ROOT/package-lock.json" ] ||
    [ "$(stat -c %Y "$ROOT/package-lock.json")" -le "$(($(stat -c %Y "$ROOT/node_modules/.package-lock.json") + 10))" ]
}

# Installe les dépendances exactes (npm ci) si elles manquent, sont incomplètes ou ont changé.
sync_dependencies() {
  dependencies_ready && return 0
  command -v npm >/dev/null 2>&1 || { echo "npm est introuvable dans le PATH." >&2; exit 1; }
  echo "Dépendances absentes, incomplètes ou à mettre à jour : installation (npm ci)…"
  "$ROOT/scripts/stop.sh"
  if ! (cd "$ROOT" && npm ci) || ! dependencies_ready; then
    echo "L’installation des dépendances a échoué (npm ci) : supprimez node_modules, puis relancez." >&2
    exit 1
  fi
}

# Affiche la fin des journaux d’un service, pour comprendre un arrêt au démarrage.
show_log_tail() {
  local file
  for file in "$LOG_DIR/$1.err.log" "$LOG_DIR/$1.out.log"; do
    if [ -s "$file" ]; then
      echo "--- $file (fin) ---" >&2
      tail -n 25 "$file" >&2
    fi
  done
}

# Serveur (Fastify) sur le port donné, sauf s’il écoute déjà. Node directement, sans npm : le PID
# suivi est celui du serveur. SERVER_PID reste vide si le serveur tournait déjà.
launch_server() {
  local owner
  SERVER_PID=""
  owner="$(port_owner "$1")"
  if [ -n "$owner" ]; then
    service_matches "$owner" backend || {
      echo "Port $1 déjà occupé (PID $owner). Choisissez un autre PORT dans .env." >&2
      return 1
    }
    echo "Serveur déjà actif sur le port $1 (PID $owner)."
  else
    start_service backend node --env-file-if-exists=.env --import tsx server/index.ts
    SERVER_PID="$(read_pid backend)"
  fi
}

# Perception locale (worker Python de .venv), sauf si elle tourne déjà.
launch_perception() {
  local python
  python="$(perception_python)"
  if [ -z "$python" ]; then
    echo "Python de perception introuvable (.venv). Lancez scripts/install-linux.sh." >&2
  elif [ -n "$(worker_pids perception)" ]; then
    echo "Perception déjà active (PID $(worker_pids perception | tr '\n' ' '))."
  else
    # Ici, aucun superviseur : le serveur relance cette perception si elle s’arrête.
    CORNELIUS_KEEP_ALIVE=1 start_service perception "$python" "$ROOT/perception/worker.py"
  fi
}

# Le serveur répond, mais la perception a pu s’arrêter entre-temps (Python, caméra, modèles) :
# sans elle, ni regard ni « Cornelius ».
check_perception() {
  local pid
  pid="$(read_pid perception)"
  if [ -z "$pid" ] || service_matches "$pid" perception; then return 0; fi
  echo "Attention : la perception (caméra et mot d’appel) s’est arrêtée au démarrage." >&2
  show_log_tail perception
}

# Attend /api/health ; en cas d’échec, dit si le serveur s’est arrêté et affiche son journal.
wait_server() {
  local port="$1" timeout="$2" code=0
  if wait_http "http://127.0.0.1:$port/api/health" "$timeout" "${SERVER_PID:-}"; then
    echo "Cornelius est prêt."
    echo "  Miroir         : http://127.0.0.1:$port/"
    echo "  Administration : http://127.0.0.1:$port/admin"
    return 0
  fi
  if [ -n "${SERVER_PID:-}" ] && ! pid_alive "$SERVER_PID"; then
    wait "$SERVER_PID" 2>/dev/null || code=$?
    echo "Le serveur s’est arrêté au démarrage (code $code)." >&2
  else
    echo "Serveur non confirmé après $timeout s." >&2
  fi
  show_log_tail backend
  echo "Journaux complets : $LOG_DIR" >&2
  return 1
}
