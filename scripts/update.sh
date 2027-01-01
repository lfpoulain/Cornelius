#!/usr/bin/env bash
# Met à jour Cornelius installé par git clone, puis le relance.
# Usage : scripts/update.sh [--target COMMIT] [--check]
#   sans --target : dernière version publiée (tag vX.Y.Z) sur main, branche distante sinon
#   --check       : affiche la version proposée sans rien changer
# Lancé aussi par l’administration (« Mettre à jour Cornelius »), avec --from-server.
# Seule une avance rapide est faite : des fichiers modifiés à la main bloquent la mise à jour.
# En cas d’échec, le dépôt revient au commit de départ et Cornelius est relancé.
set -euo pipefail
# shellcheck source=scripts/lib.sh
. "$(dirname "$0")/lib.sh"

# Tout le script est une fonction : bash la lit en entier avant de l’exécuter, alors que la
# mise à jour remplace ce fichier en cours de route.
main() {
target=""
check=0
from_server=0
while [ $# -gt 0 ]; do
  case "$1" in
    --target)
      [ $# -ge 2 ] || { echo "Option --target : indiquez un commit." >&2; exit 2; }
      target="$2"
      shift
      ;;
    --check) check=1 ;;
    --from-server) from_server=1 ;;
    -h | --help) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Option inconnue : $1 (voir --help)" >&2; exit 2 ;;
  esac
  shift
done

init_dirs
cd "$ROOT"
result="$RUN_DIR/update-result.json"
if [ "$from_server" = 1 ]; then
  exec >>"$LOG_DIR/update.log" 2>&1
  echo
  echo "=== Mise à jour du $(date '+%Y-%m-%d %H:%M:%S') ==="
fi

json_text() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr -d '\n'; }
write_result() {
  printf '{"ok":%s,"message":"%s","at":%s,"from":"%s","to":"%s"}\n' \
    "$1" "$(json_text "$2")" "$(date +%s)" "${3:-}" "${4:-}" >"$result"
}
fail() {
  echo "$1" >&2
  [ "$check" = 1 ] || write_result false "$1" "${old:-}" "${target:-}"
  exit 1
}

command -v git >/dev/null 2>&1 || fail "git est introuvable."
[ -d .git ] || fail "Ce dossier n’est pas un dépôt git : réinstallez avec git clone."
old="$(git rev-parse HEAD)" || fail "Version locale introuvable."
status="$(git status --porcelain --untracked-files=no)" || fail "Vérification des fichiers impossible."
[ -z "$status" ] ||
  fail "Des fichiers de Cornelius ont été modifiés à la main : mise à jour annulée ($(cut -c4- <<<"$status" | head -n 5 | paste -sd ' ' -))."

git fetch --quiet --tags --force origin || fail "Dépôt de Cornelius injoignable."
branch="$(git symbolic-ref --short -q HEAD || true)"
if [ -z "$target" ]; then
  if [ -z "$branch" ] || [ "$branch" = main ]; then
    tag="$(git for-each-ref --sort=-v:refname --format='%(refname:short)' 'refs/tags/v*' |
      awk '/^v[0-9]+\.[0-9]+\.[0-9]+$/ && !found {print; found=1}')" || fail "Lecture des versions impossible."
    [ -n "$tag" ] || fail "Aucune version publiée (tag vX.Y.Z)."
    target="$(git rev-parse "$tag^{commit}")" || fail "Version $tag introuvable."
  else
    target="$(git rev-parse '@{u}' 2>/dev/null)" ||
      fail "La branche « $branch » ne suit aucune branche distante."
  fi
fi
target="$(git rev-parse --verify --quiet "$target^{commit}")" || fail "Commit introuvable : $target"

if [ "$target" = "$old" ] || git merge-base --is-ancestor "$target" "$old"; then
  echo "Cornelius est déjà à jour ($(git describe --tags --always "$old"))."
  [ "$check" = 1 ] || write_result true "Cornelius est déjà à jour." "$old" "$old"
  exit 0
fi
git merge-base --is-ancestor "$old" "$target" ||
  fail "L’historique local a divergé : mettez à jour à la main (git pull)."

version="$(git show "$target:package.json" | sed -n 's/^  "version": "\(.*\)",$/\1/p' | head -n 1)"
echo "Mise à jour : $(git describe --tags --always "$old") → ${version:-?} ($(git rev-list --count "$old..$target") commits)"
git log --format='  %h %s' -n 15 "$old..$target"
[ "$check" = 0 ] || exit 0

changed="$(git diff --name-only "$old" "$target")" || fail "Comparaison des versions impossible."
configured_service() {
  systemctl --user is-enabled --quiet "$1" 2>/dev/null ||
    systemctl --user is-active --quiet "$1" 2>/dev/null
}

# Garder le même jeu de services pour le retour arrière, même si l’un d’eux tombe en
# panne pendant la mise à jour. La perception peut être absente de cette installation.
services=()
if command -v systemctl >/dev/null 2>&1 && configured_service cornelius.service; then
  services=(cornelius.service)
  if configured_service cornelius-perception.service; then services+=(cornelius-perception.service); fi
fi
# Un service déjà en panne avant la mise à jour (caméra, Python) n’est pas la faute de la nouvelle
# version : l’exiger ensuite annulerait toutes les mises à jour, y compris celle qui le répare.
required=()
for service in ${services[@]+"${services[@]}"}; do
  if [ "$service" = cornelius.service ] || systemctl --user is-active --quiet "$service"; then
    required+=("$service")
  fi
done

# npm ci efface node_modules avant de télécharger : une coupure d’Internet laisserait Cornelius
# sans dépendances, ancienne version comprise. L’ancien dossier attend à côté.
saved_modules="$RUN_DIR/node_modules.avant"
set_modules_aside() {
  rm -rf "$saved_modules"
  [ ! -d node_modules ] || mv node_modules "$saved_modules"
}
restore_modules() {
  [ -d "$saved_modules" ] || return 0
  rm -rf node_modules
  mv "$saved_modules" node_modules
  # Git vient de réécrire package-lock.json : plus ancien, ce repère les ferait croire périmées.
  touch node_modules/.package-lock.json
}

# Relance Cornelius tel qu’il est installé : services systemd, ou scripts/start.sh.
relaunch() {
  if [ "${#services[@]}" -gt 0 ]; then
    local service
    if ! dependencies_ready; then npm ci || return 1; fi
    npm run build || return 1
    systemctl --user restart "${services[@]}" || return 1
    wait_server "$(server_port)" 60 || return 1
    # La réponse HTTP du serveur ne garantit pas que la perception a survécu au démarrage.
    for service in "${required[@]}"; do
      systemctl --user is-active --quiet "$service" || {
        echo "$service n’a pas redémarré. Consultez journalctl --user -u $service." >&2
        return 1
      }
    done
  else
    "$ROOT/scripts/restart.sh" --build || return 1
  fi
}

# Ne pas tenter de retour arrière si Git a refusé l'avance (par exemple à cause d'un
# fichier non suivi). Le serveur et le dépôt restent dans leur état initial.
if [ -n "$branch" ]; then
  git merge --ff-only --quiet "$target" || fail "Git a refusé la mise à jour. Vérifiez git status."
else
  git checkout --quiet --detach "$target" || fail "Git a refusé la mise à jour. Vérifiez git status."
fi

# Appelée dans un « if », cette fonction ne bénéficie pas de set -e. Propager chaque
# erreur bloquante, même si le serveur arriverait à démarrer avec l'ancienne perception.
apply() {
  if grep -Fxq 'package-lock.json' <<<"$changed"; then set_modules_aside || return 1; fi
  python="$(perception_python)"
  if [ -n "$python" ] && grep -Fxq 'perception/requirements.txt' <<<"$changed"; then
    echo "Dépendances Python modifiées : installation…"
    requirements=perception/requirements.txt
    # Une variante GPU d’ONNX Runtime installée reste en place : la version processeur de
    # requirements.txt l’abîmerait (docs/installation/gpu.md).
    if "$python" -m pip show --quiet onnxruntime-gpu onnxruntime-migraphx >/dev/null 2>&1; then
      requirements="$RUN_DIR/update-requirements.txt"
      grep -v '^onnxruntime==' perception/requirements.txt >"$requirements" || return 1
    fi
    "$python" -m pip install --disable-pip-version-check --quiet -r "$requirements" || return 1
  fi
  # Modèles de base manquants (visages, voix, angle de la tête…) : une mise à jour les installe,
  # sans quoi l’installation resterait sur un calcul de secours. download_models.py vérifie les
  # empreintes et ne retélécharge rien d’inchangé ; un échec réseau ne bloque pas la mise à jour.
  if [ -n "$python" ] && [ -d models ]; then
    "$python" perception/download_models.py --no-vision ||
      echo "Modèles de base : téléchargement à refaire plus tard (réseau indisponible ?)."
  fi
  # Reconnaissance de la voix déjà installée (install-linux.sh --voice) : son paquet et son
  # modèle suivent la mise à jour. Absente, elle le reste : elle s’installe à part, sur demande.
  if [ -n "$python" ] && "$python" -m pip show --quiet sherpa-onnx >/dev/null 2>&1; then
    if grep -Fxq 'perception/requirements-voice.txt' <<<"$changed"; then
      echo "Reconnaissance de la voix modifiée : installation…"
      "$python" -m pip install --disable-pip-version-check --quiet -r perception/requirements-voice.txt || return 1
    fi
    "$python" perception/download_models.py --voice ||
      echo "Modèle de la voix : téléchargement à refaire plus tard (réseau indisponible ?)."
  fi
  relaunch
}

if apply; then
  rm -rf "$saved_modules"
  write_result true "Cornelius ${version:-} installé." "$old" "$target"
  echo "Mise à jour terminée."
  exit 0
fi

echo "Échec : retour au commit de départ…" >&2
if [ -n "$branch" ]; then
  git reset --keep --quiet "$old" || fail "Retour au commit $old impossible. Vérifiez git status."
else
  git checkout --quiet --detach "$old" || fail "Retour au commit $old impossible. Vérifiez git status."
fi
restore_modules || fail "Dépendances précédentes non restaurées : lancez npm ci, puis scripts/start.sh."
relaunch || fail "Code précédent restauré, mais redémarrage impossible. Consultez data/run/logs/."
fail "La mise à jour a échoué, Cornelius est revenu à la version précédente (voir data/run/logs/update.log)."
}

main "$@"
