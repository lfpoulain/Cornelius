import { useState, type ReactNode } from 'react';
import { Download, Eye, RefreshCw } from 'lucide-react';
import type {
  DevicesStatus,
  ModelDownload,
  VisionDevice,
  VisionMode,
  VisionStatus,
} from '../../../shared/types';
import {
  VISION_DEVICE_DEFAULT,
  VISION_DEVICES,
  VISION_MODEL,
  VISION_MODES,
} from '../../../shared/types';
import { api } from '../../api';
import type { RunAction } from './types';
import { formatWhen } from './format';
import {
  InstallConfirm,
  InstallFailure,
  InstallProgress,
  TechnicalDetails,
  downloadDuration,
  gigabytes,
  isInstalled,
  isInstalling,
  megabytes,
} from './ModelInstall';
import { ModulePanel } from './shared';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { Label } from '../ui/label';

const modes: Record<VisionMode, { label: string; detail: string }> = {
  off: {
    label: 'Jamais',
    detail:
      'Cornelius ne décrit pas ce qu’il voit. La reconnaissance des personnes continue de fonctionner.',
  },
  scene: {
    label: 'Au début et sur demande',
    detail:
      'Cornelius regarde une seconde après le début de la conversation, puis à nouveau à chaque question sur ce qu’il voit, même si vous ne regardez plus le miroir.',
  },
  tool: {
    label: 'Uniquement sur demande',
    detail: 'Cornelius ne regarde que lorsque vous lui posez une question sur ce qu’il voit.',
  },
};
const deviceLabels: Record<VisionDevice, string> = {
  auto: 'Automatique',
  gpu: 'Carte graphique',
  cpu: 'Processeur',
};
const deviceDetails: Record<VisionDevice, string> = {
  auto: 'Cornelius privilégie une carte graphique compatible, puis le processeur.',
  gpu: 'Utilise les fichiers fp16. Une carte graphique compatible est nécessaire.',
  cpu: 'Utilise le processeur avec un décodeur q4 et un encodeur q8.',
};
// Taille des fichiers LFM3-VL-2B (poids et configuration) du manifeste.
const diskGb = { cpu: 1.7, gpu: 3.92 };

function statusLabel(vision: VisionStatus, download?: ModelDownload) {
  if (vision.unavailable) return 'Indisponible';
  if (isInstalling(download)) return 'Installation…';
  if (download?.state === 'failed') return 'Échec';
  if (!isInstalled(download)) return 'À installer';
  if (vision.mode === 'off') return 'Désactivée';
  if (vision.deferred) return 'En attente';
  if (vision.model === 'unavailable') return 'Indisponible';
  return 'Activée';
}

function progressOf(download: ModelDownload) {
  const percent = download.total
    ? Math.min(100, Math.round((100 * download.received) / download.total))
    : null;
  return {
    step:
      download.state === 'checking'
        ? 'Vérification des fichiers déjà présents…'
        : 'Fichier ' + Math.min(download.completed + 1, download.files) + ' sur ' + download.files,
    percent,
    detail: download.total
      ? megabytes(download.received) + ' sur ' + megabytes(download.total)
      : null,
  };
}

export function VisionSettings({
  status,
  run,
  hidden,
  action,
}: {
  status: DevicesStatus | null;
  run: RunAction;
  hidden?: boolean;
  action?: ReactNode;
}) {
  const vision = status?.perception.vision;
  const download = vision?.downloads?.[VISION_MODEL];
  const device = vision?.device ?? VISION_DEVICE_DEFAULT;
  const mode = vision?.mode ?? 'scene';
  const [confirming, setConfirming] = useState(false);
  const installing = isInstalling(download);
  const installed = isInstalled(download);
  const size =
    device === 'auto'
      ? gigabytes(diskGb.cpu) + ' à ' + gigabytes(diskGb.gpu) + ' selon le matériel'
      : gigabytes(diskGb[device]);
  const locked = !vision || !!vision.unavailable || installing;
  const install = (label: string) =>
    run(label, api.installVision, { key: 'vision-model' }).then((ok) => {
      if (ok) setConfirming(false);
    });

  return (
    <ModulePanel
      id="module-vision"
      icon={Eye}
      title="Vision"
      subtitle={
        installed && mode !== 'off' ? modes[mode].label : 'Décrire la scène devant le miroir'
      }
      badge={
        vision && (
          <Badge
            variant={
              vision.enabled && !vision.deferred && vision.model !== 'unavailable'
                ? 'secondary'
                : 'outline'
            }
          >
            {statusLabel(vision, download)}
          </Badge>
        )
      }
      action={action}
      hidden={hidden}
    >
      <p className="text-sm text-muted-foreground">
        Les images restent sur cet ordinateur. Seule la description rejoint la conversation.
      </p>
      {!vision ? (
        <p className="text-sm text-muted-foreground">En attente du serveur…</p>
      ) : vision.unavailable ? (
        <p className="text-sm text-muted-foreground">{vision.unavailable}</p>
      ) : installing && download ? (
        <InstallProgress title="Installation de la vision en cours…" {...progressOf(download)} />
      ) : download?.state === 'failed' ? (
        <InstallFailure
          title="L’installation a échoué"
          hint="Les fichiers vérifiés sont conservés. Vérifiez la connexion à Internet et la place disponible, puis réessayez."
          output={download.error}
          action={
            <Button
              size="sm"
              disabled={locked}
              onClick={() => void install('Installation relancée.')}
            >
              <RefreshCw />
              Réessayer
            </Button>
          }
        />
      ) : !installed ? (
        confirming ? (
          <InstallConfirm
            title="Installer la vision sur cet ordinateur ?"
            onConfirm={() => void install('Installation de la vision lancée.')}
            onCancel={() => setConfirming(false)}
          >
            <p>
              LFM3-VL-2B nécessite environ {size}. Comptez{' '}
              {downloadDuration(device === 'cpu' ? diskGb.cpu : diskGb.gpu)} selon votre connexion.
            </p>
            <p>Le réglage « {modes[mode].label} » s’appliquera à tout le foyer.</p>
          </InstallConfirm>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Prévoyez environ {size}.</p>
            <Button size="sm" onClick={() => setConfirming(true)}>
              <Download />
              Installer la vision…
            </Button>
          </div>
        )
      ) : (
        <>
          <div className="space-y-2">
            <Label htmlFor="vision-mode">Quand regarder</Label>
            <NativeSelect
              id="vision-mode"
              wrapperClassName="w-full"
              className="w-full"
              value={mode}
              onChange={(event) => {
                const value = event.target.value as VisionMode;
                void run('Réglage de la vision enregistré.', () => api.visionMode(value));
              }}
            >
              {VISION_MODES.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {modes[value].label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <p className="text-sm text-muted-foreground">{modes[mode].detail}</p>
          </div>
          {vision.deferred && (
            <p role="status" className="text-sm text-muted-foreground">
              {vision.detail}
            </p>
          )}
          {vision.lastDescription && (
            <p className="text-sm wrap-anywhere">
              <span className="text-muted-foreground">
                Dernière description {vision.lastTrigger === 'tool' ? 'sur demande' : 'au début'} (
                {formatWhen(vision.lastAt)})
              </span>{' '}
              {vision.lastDescription}
            </p>
          )}
        </>
      )}
      {vision && !vision.unavailable && (
        <TechnicalDetails>
          <div className="space-y-2">
            <Label htmlFor="vision-device">Calcul</Label>
            <NativeSelect
              id="vision-device"
              wrapperClassName="w-full"
              className="w-full"
              value={device}
              disabled={locked}
              onChange={(event) => {
                const value = event.target.value as VisionDevice;
                setConfirming(false);
                void run('Calcul de la vision enregistré.', () => api.visionDevice(value));
              }}
            >
              {VISION_DEVICES.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {deviceLabels[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">
              {deviceDetails[device]} Si la version choisie manque, installez-la ci-dessus.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">LFM3-VL-2B</Badge>
            {installed && download?.variant && (
              <Badge variant="outline">
                {download.variant === 'gpu' ? 'GPU fp16' : 'CPU q4 / q8'}
              </Badge>
            )}
            {installed && (
              <Badge variant="outline">
                {vision.model === 'ready'
                  ? 'Modèle prêt'
                  : vision.model === 'loading'
                    ? 'Chargement du modèle…'
                    : vision.model === 'unavailable'
                      ? 'Modèle indisponible'
                      : 'Modèle non chargé'}
              </Badge>
            )}
            {vision.provider && <Badge variant="outline">{vision.provider}</Badge>}
            <Badge variant="outline">
              {status?.perception.connected ? 'Service caméra connecté' : 'Service caméra arrêté'}
            </Badge>
            {vision.pending > 0 && <Badge variant="secondary">Analyse en cours</Badge>}
          </div>
          {!vision.deferred && vision.detail && (
            <p className="text-xs text-muted-foreground wrap-anywhere">{vision.detail}</p>
          )}
          {installed && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void install('Vérification des fichiers lancée.')}
            >
              Vérifier les fichiers
            </Button>
          )}
        </TechnicalDetails>
      )}
    </ModulePanel>
  );
}
