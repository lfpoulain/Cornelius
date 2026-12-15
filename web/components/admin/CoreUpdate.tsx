import { useEffect, useRef, useState } from 'react';
import { ArrowUpCircle, RefreshCw } from 'lucide-react';
import type { CoreUpdateView } from '../../../shared/module-store';
import { api, errorMessage } from '../../api';
import type { RunAction } from './types';
import { formatWhen, plural } from './format';
import { useAdminResource } from './useAdminResource';
import { ConfirmAction, LoadError, LoadingCard } from './shared';
import { Alert, AlertDescription } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';

/**
 * Version de Cornelius et sa mise à jour : dernière version publiée sur main, la branche
 * suivie sinon. L'application arrête le serveur le temps de l'installation.
 */
export function CoreUpdateCard({ run }: { run: RunAction }) {
  const { data, error, loading, reload } = useAdminResource(api.coreUpdate);
  const [view, setView] = useState<CoreUpdateView | null>(null);
  useEffect(() => setView(data), [data]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const rechecked = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = view ?? data;
  // Lecture locale uniquement. Le script peut refuser la mise à jour avant tout redémarrage,
  // ou écrire son résultat juste après le retour du serveur.
  useEffect(() => {
    if (!current?.supported || busy || loading) return;
    const pending = current.running || current.checking;
    if (!pending && (rechecked.current || current.checkedAt !== null)) return;
    const timer = setTimeout(
      () => {
        if (!pending) rechecked.current = true;
        void reload();
      },
      pending ? 2000 : 5000,
    );
    return () => clearTimeout(timer);
  }, [busy, current, loading, reload]);
  if (!current)
    return error ? (
      <LoadError error={error} loading={loading} onRetry={reload} />
    ) : (
      <LoadingCard label="Lecture de la version de Cornelius…" />
    );
  const target = current.target;
  const locked = busy || current.checking || current.running || loading;
  const problem = current.error ?? failure;
  const update = async (commit?: string) => {
    setConfirming(null);
    setBusy(true);
    setFailure(null);
    try {
      await run(
        commit ? 'Mise à jour lancée.' : 'Recherche terminée.',
        async () => {
          const next = commit ? await api.applyCoreUpdate(commit) : await api.checkCoreUpdate();
          setView(next);
          if (next.error) throw new Error(next.error);
        },
        {
          onError: (reason) => {
            setFailure(errorMessage(reason));
            void reload();
          },
        },
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card id="core-update">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          Cornelius {current.version}
          {current.branch && current.branch !== 'main' && (
            <Badge variant="outline">branche {current.branch}</Badge>
          )}
          {target && !current.running && <Badge>Mise à jour disponible</Badge>}
        </CardTitle>
        <CardDescription>
          {current.supported
            ? current.channel === 'branch'
              ? 'Suit les nouveautés de sa branche.'
              : 'Suit les versions publiées de Cornelius.'
            : current.reason}
          {current.checkedAt !== null && ` Dernière recherche : ${formatWhen(current.checkedAt)}.`}
        </CardDescription>
      </CardHeader>
      {current.supported && (
        <CardContent className="space-y-4">
          {error && <LoadError error={error} loading={loading} onRetry={reload} stale />}
          {!current.running && current.lastRun && (
            <p
              className={current.lastRun.ok ? 'text-sm' : 'text-sm text-destructive'}
              role="status"
            >
              {current.lastRun.ok ? 'Dernière mise à jour' : 'Échec de la mise à jour'} du{' '}
              {formatWhen(current.lastRun.at)}. {current.lastRun.message}
            </p>
          )}
          {problem && problem !== current.lastRun?.message && (
            <Alert variant="destructive">
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
          {current.running ? (
            <p role="status" className="text-sm">
              Mise à jour en cours. Cornelius va redémarrer. Si le suivi s’interrompt,
              reconnectez-vous à l’administration pour vérifier le résultat.
            </p>
          ) : target ? (
            <div className="space-y-3">
              <p className="text-sm">
                {target.version ? `Version ${target.version}` : target.ref} :{' '}
                {plural(target.count, 'changement')}.
              </p>
              <ul className="max-h-48 space-y-0.5 overflow-auto text-sm text-muted-foreground">
                {target.commits.map((commit) => (
                  <li key={commit.sha}>
                    <code className="mr-2 text-xs">{commit.sha.slice(0, 7)}</code>
                    {commit.subject}
                  </li>
                ))}
                {target.count > target.commits.length && (
                  <li>… et {plural(target.count - target.commits.length, 'autre')}</li>
                )}
              </ul>
              {current.dirty && (
                <Alert variant="destructive">
                  <AlertDescription>
                    Des fichiers de Cornelius ont été modifiés à la main : la mise à jour les
                    écraserait. Annulez-les (git status) ou mettez à jour à la main.
                  </AlertDescription>
                </Alert>
              )}
              {confirming === target.commit ? (
                <ConfirmAction
                  message="Mettre à jour maintenant ? Cornelius sera indisponible quelques minutes."
                  confirmLabel="Mettre à jour"
                  returnFocusTo={trigger}
                  onCancel={() => setConfirming(null)}
                  onConfirm={() => void update(target.commit)}
                />
              ) : (
                <Button
                  ref={trigger}
                  size="sm"
                  disabled={locked || current.dirty || !!error || !!problem}
                  onClick={() => setConfirming(target.commit)}
                >
                  <ArrowUpCircle aria-hidden="true" />
                  Mettre à jour vers {target.version ?? target.ref}
                </Button>
              )}
            </div>
          ) : (
            current.checkedAt !== null &&
            !problem &&
            !error &&
            !locked && <p className="text-sm">Cornelius est à jour.</p>
          )}
          <Button variant="outline" size="sm" disabled={locked} onClick={() => void update()}>
            <RefreshCw
              className={busy || current.checking ? 'animate-spin' : undefined}
              aria-hidden="true"
            />
            Rechercher une mise à jour
          </Button>
        </CardContent>
      )}
    </Card>
  );
}
