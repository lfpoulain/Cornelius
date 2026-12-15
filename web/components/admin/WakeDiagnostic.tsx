import { useEffect, useRef, useState } from 'react';
import { AudioLines, CircleAlert, CircleCheck, Radio, Speaker } from 'lucide-react';
import type { WakeDiagnostic, WakeStreamDiagnostic } from '../../../shared/types';
import { request } from '../../api';
import { Fold } from './shared';
import { Button } from '../ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

/** Trames attendues par seconde : 1280 échantillons à 16 kHz. */
const EXPECTED_FPS = 12.5;
/** Échelle de la barre de niveau, en dBFS : en dessous, le son est inaudible pour le modèle. */
const FLOOR_DBFS = -70;
/** Pic sous lequel une voix est trop faible pour être reconnue. */
const QUIET_DBFS = -45;
/** Quasi-réveils gardés à l’écran par flux, tant que la carte reste ouverte. */
const MAX_NEAR_MISSES = 8;

const decimal = (value: number, digits = 2) =>
  value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Un score minuscule (0,0008) dit autre chose que zéro : il garde ses premiers chiffres. */
const score = (value: number) => decimal(value, value > 0 && value < 0.01 ? 4 : 2);
const rate = (value: number) =>
  value.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number) => `${Math.max(0, Math.min(1, value)) * 100}%`;
const level = (dbfs: number) => (dbfs - FLOOR_DBFS) / -FLOOR_DBFS;

/** Un flux se reconnaît d’une conversation à l’autre par son appareil, pas par son identifiant. */
const deviceKey = (stream: WakeStreamDiagnostic) => stream.kind + ':' + stream.label;

type NearMiss = { at: number; score: number };

/**
 * Diagnostic du mot d’appel : pour chaque appareil qui écoute (miroir, satellites), les trames
 * reçues, le niveau du son, le meilleur score et les quasi-réveils, face au seuil. Des chiffres
 * seulement, calculés tant que la carte est ouverte, et oubliés quand elle se ferme.
 */
export function WakeDiagnosticCard({ wakeEnabled }: { wakeEnabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Diagnostic du mot d’appel</CardTitle>
        <CardDescription>
          Vérifiez si le micro entend « Cornelius ». Le test ne demande aucune empreinte vocale.
          Seules les mesures s’affichent, sans enregistrer le son.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs leading-relaxed text-muted-foreground">
            {wakeEnabled ? (
              'Lancez-le, puis dites « Cornelius » à votre distance habituelle.'
            ) : (
              <>
                Pour réveiller le miroir à la voix, choisissez « Cornelius » dans{' '}
                <a href="#voice" className="underline">
                  Quand il écoute
                </a>
                .
              </>
            )}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={!wakeEnabled && !open}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <AudioLines />
            {open ? 'Arrêter le diagnostic' : 'Lancer le diagnostic'}
          </Button>
        </div>
        {open && <WakeTester />}
      </CardContent>
    </Card>
  );
}

function WakeTester() {
  const [live, setLive] = useState<WakeDiagnostic | null>(null);
  const [failed, setFailed] = useState(false);
  // Quasi-réveils vus depuis l’ouverture de la carte, en mémoire seulement.
  const [nearMisses, setNearMisses] = useState<Record<string, NearMiss[]>>({});
  const seen = useRef(new Set<string>());
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = async () => {
      if (!document.hidden) {
        try {
          const result = await request<{ live: WakeDiagnostic }>('/api/admin/wake/live');
          if (!active) return;
          setLive(result.live);
          setFailed(false);
          const fresh: Record<string, NearMiss[]> = {};
          for (const stream of result.live.streams)
            for (const miss of stream.nearMisses) {
              const key = stream.id + ':' + miss.at + ':' + miss.score;
              if (seen.current.has(key)) continue;
              seen.current.add(key);
              (fresh[deviceKey(stream)] ??= []).push(miss);
            }
          if (Object.keys(fresh).length)
            setNearMisses((previous) => {
              const merged = { ...previous };
              for (const [device, misses] of Object.entries(fresh))
                merged[device] = [...[...misses].reverse(), ...(merged[device] ?? [])].slice(
                  0,
                  MAX_NEAR_MISSES,
                );
              return merged;
            });
        } catch {
          if (active) setFailed(true);
        }
      }
      if (active) timer = setTimeout(() => void next(), 500);
    };
    void next();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const empty = failed
    ? 'Diagnostic indisponible : le serveur ne répond pas.'
    : !live
      ? 'Mesure en cours…'
      : !live.connected
        ? 'L’écoute locale est arrêtée. Relancez Cornelius sur l’ordinateur du miroir.'
        : !live.ready
          ? (live.detail ?? 'Mot d’appel indisponible : son modèle n’est pas prêt.')
          : live.streams.length === 0
            ? 'Aucun appareil n’écoute en ce moment. Sur le miroir, touchez « Activer la voix » ; un satellite écoute quand il est en ligne, micro allumé, hors conversation.'
            : null;

  return (
    <div className="admin-tester">
      {empty ? (
        <p className="admin-tester-empty" aria-live="polite">
          <Radio className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          {empty}
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Seuil {decimal(live!.threshold ?? 0.5)} · sur les {live!.windowSeconds} dernières
            secondes · {rate(EXPECTED_FPS)} trames par seconde attendues.
          </p>
          <ul className="admin-wake-streams">
            {live!.streams.map((stream) => (
              <WakeStream
                key={stream.id}
                stream={stream}
                threshold={live!.threshold ?? 0.5}
                nearMisses={nearMisses[deviceKey(stream)] ?? []}
              />
            ))}
          </ul>
        </>
      )}
      <Fold
        variant="inline"
        summary="Comment lire ces mesures et quoi régler ?"
        className="admin-tester-help"
      >
        <ul>
          <li>
            <strong>Trames par seconde</strong> : le son arrive par morceaux de 80 ms, 12,5 par
            seconde. « Reçues » compte ce qui arrive au serveur, « analysées » ce que le modèle a
            vraiment écouté. En dessous de 11, des syllabes manquent et « Cornelius » passe
            inaperçu.
          </li>
          <li>
            <strong>Niveau</strong> : quand vous parlez, le pic doit monter nettement (vers -30 à
            -10 dBFS) sans rester collé à 0. Trop bas, rapprochez-vous ou montez le micro dans le
            système ; collé au bout, baissez-le.
          </li>
          <li>
            <strong>Meilleur score</strong> : le plus haut des dernières secondes. Le mot est
            reconnu quand il atteint le seuil (trait orange). Le pointillé marque la moitié du
            seuil.
          </li>
          <li>
            <strong>Quasi-réveils</strong> : « Cornelius » presque reconnu, entre la moitié du seuil
            et le seuil. S’il y en a souvent quand vous l’appelez, baissez un peu{' '}
            <code>CORNELIUS_WAKE_THRESHOLD</code> dans <code>.env</code> ; s’il se réveille tout
            seul, montez-le. Un redémarrage applique la nouvelle valeur.
          </li>
          <li>
            Pendant une conversation, l’appareil qui parle n’écoute plus le mot d’appel : il
            disparaît de la liste, puis revient.
          </li>
        </ul>
      </Fold>
    </div>
  );
}

function WakeStream({
  stream,
  threshold,
  nearMisses,
}: {
  stream: WakeStreamDiagnostic;
  threshold: number;
  nearMisses: NearMiss[];
}) {
  const advice = streamAdvice(stream);
  const Icon = stream.kind === 'mirror' ? AudioLines : Speaker;
  const best = stream.bestScore;
  return (
    <li className="admin-wake-stream">
      <div className="admin-tester-head">
        <p>
          <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
          <strong>{stream.label}</strong>
          <span className="text-xs text-muted-foreground">
            {stream.kind === 'mirror' ? 'miroir' : 'satellite'}
          </span>
        </p>
      </div>
      <p
        className={'admin-wake-advice ' + (advice.ok ? 'text-success' : 'text-warning')}
        aria-live="polite"
      >
        {advice.ok ? (
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
        ) : (
          <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
        )}
        {advice.text}
      </p>
      <ul className="admin-tester-bars">
        <li>
          <span className="admin-tester-name">Meilleur score</span>
          <span
            className="admin-tester-track"
            role="meter"
            aria-label={'Meilleur score de ' + stream.label}
            aria-valuemin={0}
            aria-valuemax={1}
            aria-valuenow={best ?? 0}
          >
            <span
              className="admin-tester-fill"
              data-best={best !== null && best >= threshold}
              style={{ width: percent(best ?? 0) }}
            />
            <span
              className="admin-wake-half"
              style={{ left: percent(threshold / 2) }}
              title={'Moitié du seuil : ' + decimal(threshold / 2)}
            />
            <span
              className="admin-tester-threshold"
              style={{ left: percent(threshold) }}
              title={'Seuil : ' + decimal(threshold)}
            />
          </span>
          <span className="admin-tester-score">{best === null ? '–' : score(best)}</span>
        </li>
        <li>
          <span className="admin-tester-name">Niveau du son</span>
          <span
            className="admin-tester-track"
            role="meter"
            aria-label={'Niveau du son de ' + stream.label + ', en dBFS'}
            aria-valuemin={FLOOR_DBFS}
            aria-valuemax={0}
            aria-valuenow={stream.rmsDbfs ?? FLOOR_DBFS}
          >
            <span
              className="admin-tester-fill"
              style={{ width: percent(level(stream.rmsDbfs ?? FLOOR_DBFS)) }}
            />
            {stream.peakDbfs !== null && (
              <span
                className="admin-wake-peak"
                style={{ left: percent(level(stream.peakDbfs)) }}
                title={'Pic : ' + Math.round(stream.peakDbfs) + ' dBFS'}
              />
            )}
          </span>
          <span className="admin-tester-score">
            {stream.rmsDbfs === null ? '–' : Math.round(stream.rmsDbfs)}
          </span>
        </li>
      </ul>
      <dl className="admin-tester-facts">
        <div>
          <dt>Trames reçues</dt>
          <dd className={stream.received >= 11 ? undefined : 'text-warning'}>
            {rate(stream.received)} / s
          </dd>
        </div>
        <div>
          <dt>Analysées</dt>
          <dd
            className={
              stream.analyzed === null || stream.analyzed >= 11 ? undefined : 'text-warning'
            }
          >
            {stream.analyzed === null ? '–' : rate(stream.analyzed) + ' / s'}
          </dd>
        </div>
        <div>
          <dt>Pic</dt>
          <dd>{stream.peakDbfs === null ? '–' : Math.round(stream.peakDbfs) + ' dBFS'}</dd>
        </div>
        <div>
          <dt>Quasi-réveils</dt>
          <dd>
            {nearMisses.length === 0
              ? 'aucun'
              : nearMisses.map((miss) => score(miss.score)).join(' · ')}
          </dd>
        </div>
      </dl>
    </li>
  );
}

/** Le conseil le plus utile pour un flux, du plus bloquant au plus fin. */
export function streamAdvice(stream: WakeStreamDiagnostic): { ok: boolean; text: string } {
  if (stream.received < 8)
    return {
      ok: false,
      text:
        stream.kind === 'mirror'
          ? `Le son arrive en pointillés : ${rate(stream.received)} trames par seconde sur 12,5. Gardez le miroir au premier plan, écran allumé : une tablette en économie d’énergie ralentit l’envoi.`
          : `Le son arrive en pointillés : ${rate(stream.received)} trames par seconde sur 12,5. Le Wi-Fi du satellite est peut-être trop faible.`,
    };
  if (
    stream.received - stream.forwarded > 1.5 ||
    (stream.analyzed !== null && stream.forwarded - stream.analyzed > 1.5)
  )
    return {
      ok: false,
      text: 'Le modèle prend du retard : une partie du son est écartée avant d’être écoutée. L’ordinateur est peut-être trop chargé.',
    };
  if (stream.peakDbfs !== null && stream.peakDbfs < QUIET_DBFS)
    return {
      ok: false,
      text: 'Son très faible : parlez à votre distance habituelle. S’il reste bas, montez le micro dans le système ou activez le gain automatique.',
    };
  if (stream.peakDbfs !== null && stream.peakDbfs > -1)
    return { ok: false, text: 'Son saturé : baissez le volume du micro dans le système.' };
  return {
    ok: true,
    text: 'Le son arrive bien. Dites « Cornelius » : le meilleur score doit passer le trait.',
  };
}
