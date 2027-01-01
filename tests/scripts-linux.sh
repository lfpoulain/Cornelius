#!/usr/bin/env bash
# Exécuté par scripts.test.ts dans un dossier temporaire. Git, npm, Python et les
# services sont simulés. Rien n'est installé, téléchargé ni arrêté.
set -euo pipefail
source_dir="${1:?Indiquez le dossier scripts du dépôt}"
mkdir 'copie de test %h'
cd 'copie de test %h'
export XDG_CONFIG_HOME="$PWD/configuration de test" USER=test
mkdir -p scripts .git .venv/bin perception
for name in update lib install-linux start stop; do
  tr -d '\r' <"$source_dir/$name.sh" >"scripts/$name.sh"
done
# Comme dans le dépôt : les scripts se lancent entre eux.
chmod +x scripts/*.sh

# Même chemin relatif, mais lancé ailleurs ou avec un autre programme.
if [ -r "/proc/$$/cmdline" ] && [ "$(uname -s)" = Linux ]; then
  bash -c 'exec -a node bash -c ". scripts/lib.sh; service_matches \$\$ backend" node --import tsx server/index.ts'
  if bash -c 'exec -a node bash -c ". scripts/lib.sh; cd ..; service_matches \$\$ backend" node --import tsx server/index.ts'; then exit 1; fi
fi

cat >>scripts/lib.sh <<'FIXTURES'
git() {
  echo "$*" >>git.log
  case "$1 $2" in
    'rev-parse HEAD') echo ancien ;;
    'rev-parse v1.2.3^{commit}' | 'rev-parse --verify') echo stable ;;
    'rev-parse '*) return 1 ;;
    'for-each-ref '*) printf 'v2.0.0-beta.1\nv2.0.0-rc\nv1.2.3\nv1.0.0\n' ;;
    'symbolic-ref '*) echo main ;;
    'merge-base '*) [ "$3" = ancien ] ;;
    'merge '*) [ "$scenario" != git ] ;;
    'diff '*) if [ "$scenario" = systemd-lock ]; then echo package-lock.json; else echo "perception/$scenario.txt"; fi ;;
  esac
}
systemctl() {
  echo "$*" >>systemctl.log
  case "$scenario" in
    installation)
      [ "$*" != '--user is-active --quiet cornelius-perception.service' ] ||
        [ "${perception_failed:-0}" = 0 ]
      return
      ;;
    systemd*) ;;
    *) return 1 ;;
  esac
  case "$2" in
    is-enabled | is-active)
      if [ "$4" = cornelius-perception.service ]; then
        case "$scenario" in
          systemd-server-only) return 1 ;;
          systemd-active) [ "$2" = is-active ] || return 1 ;;
          systemd-crash)
            if [ "$2" = is-active ] && [ "$(wc -l <services.log)" -eq 1 ]; then return 1; fi ;;
          systemd-broken) [ "$2" = is-enabled ] || return 1 ;;
        esac
      fi
      ;;
    restart)
      echo "$*" >>services.log
      if [ "$scenario" = systemd-restart ] && [ "$(wc -l <services.log)" -eq 1 ]; then return 1; fi
      ;;
    *) return 1 ;;
  esac
  return 0
}
wait_server() {
  echo health >>health.log
  case "$scenario" in systemd | systemd-lock) [ "$(wc -l <health.log)" -gt 1 ] ;; esac
}
loginctl() { echo yes; }
sudo() { echo "sudo inattendu" >&2; exit 1; }
npm() { echo "$*" >>npm.log; }
node() {
  if [ "$1" = -p ]; then echo '/dossier node %h/bin/node'; else echo node; fi
}
hostname() { echo 127.0.0.1; }
FIXTURES
cat >.venv/bin/python <<'PYTHON'
#!/usr/bin/env bash
echo "$*" >>python.log
case "$*" in
  *'pip show --quiet sherpa-onnx') [ "$scenario" = requirements-voice ];;
  *'pip show '*) exit 1 ;;
  *'pip install '*) [ "$scenario" = installation ];;
esac
PYTHON
printf '#!/usr/bin/env bash\necho restart >>restart.log\n' >scripts/restart.sh
chmod +x .venv/bin/python scripts/restart.sh

# Dépendances de la version installée, reconnaissables après un retour en arrière.
mkdir -p node_modules/{tsx,typescript,vite,.bin}
touch node_modules/{.package-lock.json,tsx/package.json,typescript/package.json,vite/package.json,.bin/tsc}
echo ancien >node_modules/version
export scenario
for scenario in git requirements requirements-voice systemd systemd-restart systemd-crash systemd-lock; do
  : >git.log
  : >restart.log
  : >health.log
  : >services.log
  if bash scripts/update.sh; then echo "Succès inattendu pour $scenario" >&2; exit 1; fi
  grep -q '"ok":false' data/run/update-result.json
  grep -Fq 'rev-parse v1.2.3^{commit}' git.log
  if [ "$scenario" = git ]; then
    if grep -q '^reset ' git.log || [ -s restart.log ]; then exit 1; fi
  elif [[ "$scenario" = systemd* ]]; then
    grep -q '^reset --keep --quiet ancien' git.log
    [ "$(grep -c '^--user restart cornelius.service cornelius-perception.service$' services.log)" -eq 2 ]
    if [ "$scenario" = systemd-restart ]; then
      [ "$(wc -l <health.log)" -eq 1 ]
    else
      [ "$(wc -l <health.log)" -eq 2 ]
    fi
    grep -q 'version précédente' data/run/update-result.json
    if [ "$scenario" = systemd-lock ]; then
      # Sans Internet, npm ci n’aurait rien remis : les dépendances d’avant reviennent telles quelles.
      [ "$(cat node_modules/version)" = ancien ]
      if [ -e data/run/node_modules.avant ]; then exit 1; fi
    fi
  else
    grep -q '^reset --keep --quiet ancien' git.log
    grep -q '^restart' restart.log
    grep -q "pip install .*$scenario.txt" python.log
  fi
done

# systemd-broken : une perception déjà en panne avant la mise à jour ne l’annule pas.
for scenario in systemd-active systemd-server-only systemd-broken; do
  : >services.log
  bash scripts/update.sh
  grep -q '"ok":true' data/run/update-result.json
  if [ "$scenario" = systemd-server-only ]; then
    [ "$(cat services.log)" = '--user restart cornelius.service' ]
  else
    [ "$(cat services.log)" = '--user restart cornelius.service cornelius-perception.service' ]
  fi
done

scenario=installation
echo 'export PORT = "3100" # salon' >.env
unset PORT
if [ "$(bash -c '. scripts/lib.sh; server_port')" != 3100 ]; then exit 1; fi
if [ "$(PORT=3200 bash -c '. scripts/lib.sh; server_port')" != 3200 ]; then exit 1; fi
echo 'CORNELIUS_SMALL_MACHINE = "Oui" # boîtier' >>.env
bash -c '. scripts/lib.sh; small_machine'
if CORNELIUS_SMALL_MACHINE=0 bash -c '. scripts/lib.sh; small_machine'; then exit 1; fi
sed -i '$d' .env
echo 'onnxruntime==1' >perception/requirements.txt
: >systemctl.log
bash scripts/install-linux.sh --gpu cpu --no-build --wake --systemd >install.log
units="$XDG_CONFIG_HOME/systemd/user"
escaped_root="${PWD//%/%%}"
for service in cornelius cornelius-perception; do
  grep -Fxq "WorkingDirectory=$escaped_root" "$units/$service.service"
  grep -Fxq 'Type=exec' "$units/$service.service"
  grep -Fxq -- "--user is-active --quiet $service.service" systemctl.log
done
grep -Fxq 'ExecStart="/dossier node %%h/bin/node" --env-file-if-exists=.env --import tsx server/index.ts' "$units/cornelius.service"
grep -Fxq "ExecStart=\"$escaped_root/.venv/bin/python\" perception/worker.py" "$units/cornelius-perception.service"
grep -Fxq -- '--user restart cornelius.service cornelius-perception.service' systemctl.log
# Un Cornelius lancé à la main libère le port avant que le service démarre.
[ "$(grep -n -- '^--user stop cornelius.service' systemctl.log | head -n 1 | cut -d: -f1)" -lt \
  "$(grep -n -- '^--user restart cornelius.service' systemctl.log | head -n 1 | cut -d: -f1)" ]

# Une fois les services en place, start.sh et stop.sh passent par eux.
: >systemctl.log
bash scripts/start.sh >start.log
grep -Fxq -- '--user restart cornelius.service cornelius-perception.service' systemctl.log
if grep -q 'lancé (PID' start.log; then echo 'Second serveur lancé à côté du service.' >&2; exit 1; fi
: >systemctl.log
bash scripts/stop.sh | grep -q 'services systemd'
grep -Fxq -- '--user stop cornelius.service cornelius-perception.service' systemctl.log

if perception_failed=1 bash scripts/install-linux.sh --gpu cpu --no-build --systemd >install.log 2>&1; then
  echo 'Succès inattendu sans démarrage de la perception.' >&2
  exit 1
fi
grep -q "cornelius-perception.service n’a pas démarré" install.log

for option in --no-models --wake --voice; do
  : >python.log
  args=(--gpu cpu --no-build "$option")
  if [ "$option" = --no-models ]; then args+=(--voice); fi
  bash scripts/install-linux.sh "${args[@]}" >install.log
  grep -q 'requirements-wake.txt' python.log
  if [ "$option" = --no-models ]; then
    if grep -Eq 'download_models|install_wake_features' python.log; then exit 1; fi
    grep -q 'sans --no-models' install.log
  else
    grep -q 'Quand il écoute' install.log
    grep -q 'install_wake_features' python.log
    if [ "$option" = --wake ]; then
      if grep -Eq 'requirements-voice|--voice' python.log; then exit 1; fi
    else
      grep -q 'download_models.py --voice' python.log
      grep -q 'Mémoriser la voix' install.log
    fi
  fi
done
