#!/usr/bin/env bash
# Arrête le serveur, l’interface Vite, la perception locale et le worker d’images, lancés par
# scripts/start.sh (production) ou scripts/dev.sh (développement).
# Usage : scripts/stop.sh
set -euo pipefail
# shellcheck source=scripts/lib.sh
. "$(dirname "$0")/lib.sh"

init_dirs
stopped=()
for name in perception frontend backend; do
  pid="$(read_pid "$name")"
  if service_matches "$pid" "$name" && stop_pid "$pid"; then stopped+=("$name (PID $pid)"); fi
  rm -f "$RUN_DIR/$name.pid"
done

# Après un redémarrage depuis l’administration, le serveur a changé de PID.
for name in frontend backend; do
  if [ "$name" = frontend ]; then port="$(dev_port)"; else port="$(server_port)"; fi
  owner="$(port_owner "$port")"
  if service_matches "$owner" "$name" && stop_pid "$owner"; then stopped+=("port $port (PID $owner)"); fi
done
for name in perception image; do
  for pid in $(worker_pids "$name"); do
    if stop_pid "$pid"; then stopped+=("$name (PID $pid)"); fi
  done
done

if [ "${#stopped[@]}" -gt 0 ]; then
  echo "Arrêté : ${stopped[*]}"
else
  echo "Aucun processus Cornelius actif."
fi
