import { Component, type ReactNode } from 'react';
import { reportDiagnostic } from '../diagnostics';

const key = 'cornelius-affichage-en-panne';
const FIRST_RELOAD_MS = 15_000;
const LAST_RELOAD_MS = 5 * 60_000;
/** Une page affichée depuis ce délai tient debout : la prochaine panne sera une nouvelle. */
const STABLE_MS = 10 * 60_000;

function failures(next?: number): number {
  try {
    if (next !== undefined) sessionStorage.setItem(key, String(next));
    return Number(sessionStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

/**
 * Dernier rempart : sans lui, une seule erreur d’affichage vide la page, et un miroir accroché au
 * mur reste noir jusqu’à ce que quelqu’un le recharge. Le cas le plus probable est une mise à
 * jour, quand l’ancienne page reçoit l’état du nouveau serveur. La page se recharge seule, de
 * plus en plus rarement si la panne persiste.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  private timer: ReturnType<typeof setTimeout> | undefined;

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidMount() {
    if (!this.state.failed) this.timer = setTimeout(() => failures(0), STABLE_MS);
  }

  override componentDidCatch(error: unknown) {
    reportDiagnostic('error', 'affichage interrompu', error);
    const count = failures();
    failures(count + 1);
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => location.reload(),
      Math.min(LAST_RELOAD_MS, FIRST_RELOAD_MS * 2 ** count),
    );
  }

  override componentWillUnmount() {
    clearTimeout(this.timer);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="loading-screen">
        <span className="brand">
          cornelius<span> / </span>
        </span>
        <p role="alert">
          L’affichage a rencontré un problème. Il redémarre tout seul dans un instant.
        </p>
        <button onClick={() => location.reload()}>Recharger maintenant</button>
      </main>
    );
  }
}
