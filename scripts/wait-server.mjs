// Attend la réponse de Cornelius. Une page 404 d’un autre programme n’est pas un
// démarrage réussi. Avec un PID, renonce dès que ce processus s’arrête.
// Usage : node scripts/wait-server.mjs [adresse] [secondes] [pid]
const url = process.argv[2] ?? 'http://127.0.0.1:3000/api/health';
const seconds = Number(process.argv[3] ?? 60);
const pid = Number(process.argv[4] || 0);
const health = url.endsWith('/api/health');
const deadline = Date.now() + (Number.isFinite(seconds) ? seconds : 60) * 1000;

const alive = () => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

while (Date.now() < deadline) {
  if (pid > 0 && !alive()) process.exit(1);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!health) process.exit(0);
    if (response.ok) {
      const state = await response.json();
      if (state?.status === 'ok' && typeof state.version === 'string') process.exit(0);
    }
  } catch {
    // La connexion ou le corps de la réponse ne sont pas encore prêts.
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}
console.error('Pas de réponse de ' + url + '.');
process.exit(1);
