import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { LogEntry, LogLevel } from '../../../shared/logs';
import { request, errorMessage } from '../../api';
import { plural } from './format';
import { Bug, Pause, Play, Download, ShieldAlert } from 'lucide-react';
import {
  ALL_SOURCES,
  filterLog,
  levelLabels,
  logSources,
  logSummary,
  routineRequest,
  sourceLabel,
} from './log-view';
import { Fold, SearchInput } from './shared';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

interface LogResponse {
  entries: LogEntry[];
  diskAvailable: boolean;
  debugUntil: number | null;
}

interface Snapshot extends LogResponse {
  /** Heure de la dernière lecture réussie. */
  at: number;
}

// Seul le journal technique survit à la fermeture de la rubrique ou à une déconnexion.
let lastSnapshot: Snapshot | null = null;

function snapshotFrom(result: LogResponse): Snapshot {
  const at = Date.now();
  const entries = result.entries.filter((entry) => entry.source !== 'debug');
  const previous = lastSnapshot?.entries;
  const unchanged =
    previous !== undefined &&
    previous.length === entries.length &&
    previous.at(-1)?.id === entries.at(-1)?.id &&
    previous[0]?.id === entries[0]?.id;
  lastSnapshot = {
    entries: unchanged ? previous : entries,
    diskAvailable: result.diskAvailable,
    debugUntil: null,
    at,
  };
  return result.debugUntil && result.debugUntil > at ? { ...result, at } : lastSnapshot;
}

const readLogs = (signal: AbortSignal) =>
  request<LogResponse>('/api/admin/logs', { signal, cache: 'no-store' });

const levelBadges: Record<LogLevel, string> = {
  info: 'text-muted-foreground',
  warn: 'border-warning/40 bg-warning/10 text-warning',
  error: 'border-destructive/40 bg-destructive/10 text-destructive',
};

const timeFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'medium' });

/**
 * La pause fige les lignes. L’expiration et l’arrêt du débogage continuent de s’appliquer.
 */
export function Logs({ fresh }: { fresh: boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(lastSnapshot);
  const [error, setError] = useState('');
  const [source, setSource] = useState(ALL_SOURCES);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [paused, setPaused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const reading = useRef<AbortController | null>(null);
  const writing = useRef<AbortController | null>(null);
  const exporting = useRef<AbortController | null>(null);
  const debugUntil = snapshot?.debugUntil ?? null;

  useEffect(() => {
    if (!fresh) {
      setSnapshot(lastSnapshot);
      setSaving(false);
    }
    return () => {
      writing.current?.abort();
      exporting.current?.abort();
    };
  }, [fresh]);

  useEffect(() => {
    if (!debugUntil) return;
    const timer = setTimeout(() => setSnapshot(lastSnapshot), debugUntil - Date.now());
    return () => {
      clearTimeout(timer);
      exporting.current?.abort();
    };
  }, [debugUntil]);

  useEffect(() => {
    if (!fresh || saving || (paused && !debugUntil)) return;
    const abort = new AbortController();
    reading.current = abort;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      // Onglet masqué : inutile d’interroger le serveur toutes les 2 secondes.
      if (document.hidden) {
        timer = setTimeout(refresh, 2000);
        return;
      }
      try {
        const result = await readLogs(abort.signal);
        if (!abort.signal.aborted) {
          if (!paused || result.debugUntil !== debugUntil) setSnapshot(snapshotFrom(result));
          setError('');
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          exporting.current?.abort();
          setSnapshot(lastSnapshot);
          setError(errorMessage(error));
        }
      } finally {
        if (!abort.signal.aborted) timer = setTimeout(refresh, 2000);
      }
    };
    void refresh();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [fresh, paused, saving, debugUntil]);

  async function toggleDebug() {
    reading.current?.abort();
    exporting.current?.abort();
    const abort = new AbortController();
    writing.current = abort;
    setSaving(true);
    setActionError('');
    try {
      const result = await request<LogResponse>('/api/admin/logs/debug', {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !debugUntil }),
        signal: abort.signal,
      });
      if (!abort.signal.aborted) {
        setSnapshot(snapshotFrom(result));
        setError('');
      }
    } catch (error) {
      if (!abort.signal.aborted) setActionError(errorMessage(error));
    } finally {
      if (!abort.signal.aborted) setSaving(false);
    }
  }

  const showDebug = fresh && !saving && debugUntil !== null && debugUntil > Date.now();
  const entries = (showDebug ? snapshot : lastSnapshot)?.entries ?? null;
  const selectedSource = source === 'debug' && !showDebug ? ALL_SOURCES : source;
  const visible = useMemo(
    () => filterLog(entries ?? [], { source: selectedSource, problemsOnly, search }),
    [entries, selectedSource, problemsOnly, search],
  );
  const sources = useMemo(() => logSources(entries ?? []), [entries]);
  const hiddenRequests =
    selectedSource === ALL_SOURCES ? (entries ?? []).filter(routineRequest).length : 0;
  // Seul un export incluant des traces privées doit vérifier l’autorisation en ligne.
  async function exportVisible(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (!visible.length) return;
    const link = document.createElement('a');
    link.download = event.currentTarget.download;
    if (visible.some((entry) => entry.source === 'debug')) {
      if (!showDebug) return;
      exporting.current?.abort();
      const abort = new AbortController();
      exporting.current = abort;
      try {
        const latest = await readLogs(abort.signal);
        if (abort.signal.aborted) return;
        if (latest.debugUntil !== debugUntil || Date.now() >= debugUntil) {
          setSnapshot(snapshotFrom(latest));
          return;
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          setSnapshot(lastSnapshot);
          setError(errorMessage(error));
        }
        return;
      }
    }
    const url = URL.createObjectURL(
      new Blob(
        [
          visible
            .slice()
            .reverse()
            .map((entry) => JSON.stringify(entry))
            .join('\n'),
        ],
        { type: 'application/x-ndjson' },
      ),
    );
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return (
    <Card className="min-w-0 shadow-none xl:col-span-2">
      <CardHeader>
        <CardTitle>Journal détaillé</CardTitle>
        <CardDescription>
          Les 1 000 derniers événements depuis le démarrage, mis à jour toutes les 2 secondes.{' '}
          {snapshot === null
            ? ''
            : snapshot.diskAvailable
              ? 'Une copie des événements techniques est gardée sur le disque de cet ordinateur.'
              : 'Aucune copie sur le disque : le journal repart de zéro au redémarrage.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          className={`flex flex-wrap items-center gap-3 rounded-lg border p-3 ${debugUntil ? 'border-warning/40 bg-warning/5' : 'bg-muted/25'}`}
        >
          <div className="min-w-0 flex-1 basis-80 space-y-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium" role="status">
              {debugUntil ? (
                <ShieldAlert className="size-4 text-warning" aria-hidden="true" />
              ) : (
                <Bug className="size-4" aria-hidden="true" />
              )}
              Débogage complet
              {debugUntil && (
                <span className="text-warning tabular-nums">
                  Actif jusqu’à {new Date(debugUntil).toLocaleTimeString('fr-FR')}
                </span>
              )}
            </p>
            <p id="debug-information" className="text-sm text-muted-foreground">
              {debugUntil
                ? 'Les traces privées s’effacent à l’arrêt ou après 15 min, même en pause.'
                : 'À activer avant la conversation. Les traces restent en mémoire pendant 15 min au maximum, sans enregistrement sonore ni vidéo.'}{' '}
              Les textes disponibles, les appels d’outils, leurs résultats et les mesures sont
              visibles des administrateurs et inclus dans l’export filtré.
            </p>
          </div>
          <Button
            type="button"
            variant={debugUntil ? 'danger-outline' : 'outline'}
            aria-describedby="debug-information"
            disabled={!fresh || saving || !snapshot}
            onClick={() => void toggleDebug()}
          >
            {debugUntil ? 'Arrêter et effacer' : 'Activer pour 15 min'}
          </Button>
          {actionError && (
            <p role="alert" className="basis-full text-sm text-warning">
              {actionError}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <NativeSelect
            aria-label="Origine des événements du journal"
            wrapperClassName="w-52"
            className="w-full"
            value={selectedSource}
            onChange={(event) => setSource(event.target.value)}
          >
            <NativeSelectOption value={ALL_SOURCES}>Toutes les origines</NativeSelectOption>
            {sources.map((item) => (
              <NativeSelectOption key={item} value={item}>
                {sourceLabel(item)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Label className="min-h-9 cursor-pointer font-normal">
            <input
              type="checkbox"
              checked={problemsOnly}
              onChange={(event) => setProblemsOnly(event.target.checked)}
            />
            Problèmes seulement
          </Label>
          <SearchInput
            aria-label="Rechercher dans le journal"
            className="max-w-xs"
            placeholder="OpenAI, microphone, interaction…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button variant="outline" aria-pressed={paused} onClick={() => setPaused(!paused)}>
            {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            {paused ? 'Reprendre' : 'Pause'}
          </Button>
          <Button variant="outline" asChild>
            <a
              href="#logs"
              download="cornelius-journal.jsonl"
              aria-disabled={visible.length ? undefined : 'true'}
              onClick={(event) => void exportVisible(event)}
            >
              <Download aria-hidden="true" />
              Exporter le journal filtré
            </a>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {entries === null
            ? ''
            : (paused ? 'Actualisation en pause · ' : '') +
              plural(visible.length, 'événement') +
              (visible.length !== entries.length ? ' sur ' + entries.length : '') +
              (hiddenRequests
                ? ' · ' +
                  plural(hiddenRequests, 'requête réussie masquée', 'requêtes réussies masquées') +
                  ' (origine « Requêtes au serveur » pour les voir)'
                : '')}
        </p>
        {error && (
          <p role="status" className="text-sm text-warning">
            Journal non actualisé : {error}
            {snapshot
              ? ` Entrées affichées : lecture de ${new Date(snapshot.at).toLocaleTimeString('fr-FR')}.`
              : ''}
          </p>
        )}
        <div
          className="max-h-[36rem] divide-y overflow-auto rounded-lg border"
          role="log"
          aria-live="off"
          aria-label="Journal détaillé"
          tabIndex={0}
        >
          {entries === null ? (
            <p className="p-4 text-sm text-muted-foreground">Lecture du journal…</p>
          ) : (
            visible.length === 0 && (
              <p className="p-4 text-sm text-muted-foreground">
                {entries.length
                  ? 'Aucun événement ne correspond à ces filtres.'
                  : 'Aucun événement pour le moment.'}
              </p>
            )
          )}
          {visible.map((entry) => {
            const summary = logSummary(entry);
            const hasDetails = Object.keys(entry.details).length > 0;
            return (
              <div key={entry.id} className="space-y-1.5 p-3 text-sm [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <time
                    className="font-mono text-xs text-muted-foreground tabular-nums"
                    dateTime={entry.time}
                  >
                    {timeFormat.format(new Date(entry.time))}
                  </time>
                  <Badge variant="outline" className={levelBadges[entry.level]}>
                    {levelLabels[entry.level]}
                  </Badge>
                  <span className="text-muted-foreground">{sourceLabel(entry.source)}</span>
                  <span className="font-medium">{entry.event}</span>
                </div>
                {summary && <p className="break-words text-muted-foreground">{summary}</p>}
                {hasDetails && (
                  <Fold variant="inline" summary="Détails" className="text-xs">
                    <pre className="font-mono break-all whitespace-pre-wrap text-muted-foreground">
                      {JSON.stringify(entry.details, null, 2)}
                    </pre>
                  </Fold>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
