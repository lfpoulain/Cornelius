import { GooglePhotosSettings } from './GooglePhotosSettings';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Download, ImagePlus, Trash2 } from 'lucide-react';
import {
  DEFAULT_SCREENSAVER,
  SCREENSAVER_IMAGE_MAX_BYTES,
  SCREENSAVER_IMAGE_TYPES,
  SCREENSAVER_INTERVALS_MS,
  SCREENSAVER_RETURN_DELAYS_MS,
  SCREENSAVER_DURATIONS_MS,
  type ScreensaverImage,
  type ScreensaverSettings as Settings,
  type ScreensaverFit,
  type ScreensaverTransition,
  type ScreensaverWake,
} from '../../../shared/screensaver';
import { cameraWatchesInStandby, currentOpening, type Opening } from '../../../shared/opening';
import type { MirrorState } from '../../../shared/types';
import { api, errorMessage, RequestTimeoutError } from '../../api';
import type { RunAction } from './types';
import { plural } from './format';
import { ConfirmAction, Fold, ResourceState } from './shared';
import { useAdminResource } from './useAdminResource';
import { useRequested } from './useRequested';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { ChoiceGroup, type ChoiceOption } from '../ui/choice-card';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

/** « 5 s », « 1 min », « 1 h ». */
export function durationLabel(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return seconds + ' s';
  if (seconds < 3600) return Math.round(seconds / 60) + ' min';
  return Math.round(seconds / 3600) + ' h';
}

/** « 0,5 s », « 1 s », « 1,5 s ». */
export function secondsLabel(ms: number): string {
  return (ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' s';
}

function durationOptions(presets: number[], saved: number): ChoiceOption<string>[] {
  return [
    ...presets.map((ms) => ({ value: String(ms), label: durationLabel(ms) })),
    ...(presets.includes(saved) ? [] : [{ value: String(saved), label: durationLabel(saved) }]),
  ];
}

export const transitionOptions: ChoiceOption<ScreensaverTransition>[] = [
  {
    value: 'vortex',
    label: 'Aspiration',
    description: 'L’image se grise, s’enroule et s’effondre dans l’orbe.',
  },
  {
    value: 'embers',
    label: 'Cendres',
    description: 'L’image se consume depuis l’orbe, un liseré de braise en tête.',
  },
  {
    value: 'ripple',
    label: 'Onde',
    description: 'Une onde partie de l’orbe traverse l’image et l’emporte.',
  },
  {
    value: 'mosaic',
    label: 'Mosaïque',
    description: 'L’image se défait en carreaux qui tournent et fondent, de l’orbe vers les bords.',
  },
  {
    value: 'curtain',
    label: 'Rideau',
    description: 'L’image s’ouvre en deux derrière l’orbe, chaque moitié glisse vers son bord.',
  },
  {
    value: 'fade',
    label: 'Fondu',
    description: 'L’image s’éteint doucement vers le noir, sans se griser.',
  },
  {
    value: 'random',
    label: 'Au hasard',
    description: 'Un des cinq effets animés, différent à chaque fois.',
  },
  { value: 'none', label: 'Sans transition', description: 'L’image disparaît d’un coup.' },
];

export const fitOptions: ChoiceOption<ScreensaverFit>[] = [
  {
    value: 'whole',
    label: 'Entière, de bord à bord',
    description: 'L’image entière touche deux bords de l’écran ; des bandes noires complètent.',
  },
  {
    value: 'canvas',
    label: 'Comme une toile',
    description:
      'Posée sur son propre flou, avec une ombre ; plein écran si ses proportions sont proches.',
  },
  {
    value: 'fill',
    label: 'Plein écran',
    description: 'L’image remplit tout l’écran, quitte à en couper les bords.',
  },
];

/** Ce qui réveille Cornelius (« Quand il écoute »), dit pour l’écran de veille. */
function openingWake(opening: Opening): string {
  const who = opening.audience === 'members' ? ' reconnue' : '';
  return opening.trigger === 'voice'
    ? 'Réglé sur le mot « Cornelius » : l’image reste jusqu’à ce qu’on l’appelle.'
    : opening.trigger === 'gaze'
      ? `Réglé sur le regard : l’image reste jusqu’à ce qu’une personne${who} regarde le miroir.`
      : `Réglé sur la présence : l’image part dès qu’une personne${who} se présente.`;
}

/** Écran de veille : activation et rythme, puis les images proposées au miroir. */
export function ScreensaverSettings({ state, run }: { state: MirrorState; run: RunAction }) {
  const [source, setSource] = useState<'local' | 'google-photos'>('local');
  const confirmed: Settings = state.screensaver
    ? {
        enabled: state.screensaver.enabled,
        intervalMs: state.screensaver.intervalMs,
        returnDelayMs: state.screensaver.returnDelayMs,
        transition: state.screensaver.transition,
        wake: state.screensaver.wake,
        durationMs: state.screensaver.durationMs,
        fit: state.screensaver.fit,
      }
    : DEFAULT_SCREENSAVER;
  const [saved, request] = useRequested(confirmed);
  const opening = currentOpening(state);
  const cameraWatching = cameraWatchesInStandby(opening);
  const wakeChoice =
    cameraWatching && !(opening.trigger === 'presence' && opening.audience === 'everyone');
  const wakeOptions: ChoiceOption<ScreensaverWake>[] = [
    {
      value: 'presence',
      label: 'Au moindre mouvement',
      description: 'Dès qu’une personne passe devant le miroir, même sans s’arrêter.',
    },
    {
      value: 'opening',
      label: 'Selon le réveil de Cornelius',
      description: openingWake(opening),
    },
  ];
  const save = (label: string, changes: Partial<Settings>) => {
    const next = { ...saved, ...changes };
    return request(next, () =>
      run(label, () => api.screensaverSettings(next), { key: 'screensaver', payload: next }),
    );
  };
  const imageCount = state.screensaver?.imageCount ?? 0;
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Écran de veille</CardTitle>
          <CardDescription>
            Affichez des peintures ou vos photos quand le miroir est au repos.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="screensaver-enabled">Afficher des images au repos</Label>
              <p className="text-xs text-muted-foreground">
                {imageCount
                  ? plural(imageCount, 'image prête', 'images prêtes') + '.'
                  : 'Ajoutez d’abord des images, ci-dessous : sans elles, l’écran reste noir.'}
              </p>
            </div>
            <Switch
              id="screensaver-enabled"
              checked={saved.enabled}
              onCheckedChange={(enabled) =>
                void save(enabled ? 'Écran de veille activé.' : 'Écran de veille désactivé.', {
                  enabled,
                })
              }
            />
          </div>
          {saved.enabled && (
            <>
              {wakeChoice && (
                <ChoiceGroup
                  legend="L’orbe revient"
                  value={saved.wake}
                  options={wakeOptions}
                  describedBy="screensaver-wake-help"
                  onValueChange={(wake) =>
                    save(
                      wake === 'presence'
                        ? 'L’orbe revient au moindre mouvement.'
                        : 'L’orbe revient selon le réveil de Cornelius.',
                      { wake },
                    )
                  }
                />
              )}
              <p
                id="screensaver-wake-help"
                className="text-sm leading-relaxed text-muted-foreground"
              >
                {wakeChoice
                  ? 'Une conversation fait toujours revenir l’orbe.'
                  : cameraWatching
                    ? 'L’orbe revient dès qu’une personne passe devant le miroir.'
                    : 'La caméra est éteinte en veille. Pour retrouver l’orbe, appelez Cornelius ou faites glisser un doigt ou la souris sur l’image.'}{' '}
                Le réveil de Cornelius se règle dans{' '}
                <a href="#voice" className="underline underline-offset-4">
                  Quand il écoute
                </a>
                .
              </p>
              <ChoiceGroup
                legend="Changer d’image toutes les"
                compact
                value={String(saved.intervalMs)}
                options={durationOptions(SCREENSAVER_INTERVALS_MS, saved.intervalMs)}
                onValueChange={(value) =>
                  save(`Une image toutes les ${durationLabel(Number(value))}.`, {
                    intervalMs: Number(value),
                  })
                }
              />

              <ChoiceGroup
                legend="Revenir aux images après"
                compact
                value={String(saved.returnDelayMs)}
                options={durationOptions(SCREENSAVER_RETURN_DELAYS_MS, saved.returnDelayMs)}
                describedBy="screensaver-return-help"
                onValueChange={(value) =>
                  save(`Retour aux images après ${durationLabel(Number(value))} au repos.`, {
                    returnDelayMs: Number(value),
                  })
                }
              />

              <p
                id="screensaver-return-help"
                className="text-xs leading-relaxed text-muted-foreground"
              >
                Ce délai commence quand le miroir est au repos, sans conversation ni carte affichée.
              </p>
              <Fold
                contentClassName="space-y-5"
                summary="Affichage et transitions"
                hint={transitionOptions.find((option) => option.value === saved.transition)?.label}
              >
                <ChoiceGroup
                  legend="Affichage des images"
                  value={saved.fit}
                  options={fitOptions}
                  describedBy="screensaver-fit-help"
                  onValueChange={(fit) =>
                    save(`Images : ${fitOptions.find((option) => option.value === fit)?.label}.`, {
                      fit,
                    })
                  }
                />
                <p
                  id="screensaver-fit-help"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  Une image n’est jamais étirée. Les peintures verticales conviennent à un miroir en
                  portrait, les horizontales à un écran en paysage.
                </p>

                <ChoiceGroup
                  legend="Transition"
                  value={saved.transition}
                  options={transitionOptions}
                  describedBy="screensaver-transition-help"
                  onValueChange={(transition) =>
                    save(
                      `Transition : ${transitionOptions.find((option) => option.value === transition)?.label}.`,
                      { transition },
                    )
                  }
                />
                <p
                  id="screensaver-transition-help"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  La même transition, jouée à l’envers, fait revenir les images. Si l’ordinateur
                  demande de réduire les animations, c’est toujours un simple fondu.
                </p>

                {saved.transition !== 'none' && (
                  <>
                    <ChoiceGroup
                      legend="Durée de l’effet"
                      compact
                      value={String(saved.durationMs)}
                      options={[
                        ...SCREENSAVER_DURATIONS_MS,
                        ...(SCREENSAVER_DURATIONS_MS.includes(saved.durationMs)
                          ? []
                          : [saved.durationMs]),
                      ].map((ms) => ({ value: String(ms), label: secondsLabel(ms) }))}
                      describedBy="screensaver-duration-help"
                      onValueChange={(value) =>
                        save(`Durée de l’effet : ${secondsLabel(Number(value))}.`, {
                          durationMs: Number(value),
                        })
                      }
                    />
                    <p
                      id="screensaver-duration-help"
                      className="text-xs leading-relaxed text-muted-foreground"
                    >
                      Temps que met l’image à disparaître quand l’orbe revient. Son retour prend un
                      peu plus longtemps, pour s’installer sans hâte.
                    </p>
                  </>
                )}
              </Fold>
            </>
          )}
        </CardContent>
      </Card>
      <GooglePhotosSettings run={run} onSourceChange={setSource} />
      <ScreensaverImages run={run} fallback={source === 'google-photos'} />
    </div>
  );
}

/** Filtres de la grille : de quoi retirer d’un coup toutes les horizontales, par exemple. */
type ImageFilter = 'all' | 'collection' | 'upload' | 'portrait' | 'landscape';

/** Sens d’une image : un écart de moins de 5 % compte pour carré, ni l’un ni l’autre. */
export function imageShape(image: ScreensaverImage): 'portrait' | 'landscape' | 'square' | null {
  if (!image.width || !image.height) return null;
  if (image.height > image.width * 1.05) return 'portrait';
  if (image.width > image.height * 1.05) return 'landscape';
  return 'square';
}

const imageFilters: {
  value: ImageFilter;
  label: string;
  keep: (image: ScreensaverImage) => boolean;
}[] = [
  { value: 'all', label: 'Toutes', keep: () => true },
  { value: 'collection', label: 'Peintures', keep: (image) => image.origin === 'collection' },
  { value: 'upload', label: 'Vos photos', keep: (image) => image.origin === 'upload' },
  { value: 'portrait', label: 'Verticales', keep: (image) => imageShape(image) === 'portrait' },
  {
    value: 'landscape',
    label: 'Horizontales',
    keep: (image) => imageShape(image) === 'landscape',
  },
];

/**
 * Images gardées sur cet ordinateur. Avec l’album Google Photos, elles ne servent plus que de
 * secours : la carte le dit et se replie, pour ne pas laisser croire qu’elles s’affichent.
 */
function ScreensaverImages({ run, fallback }: { run: RunAction; fallback: boolean }) {
  const load = useCallback(() => api.screensaver(), []);
  const resource = useAdminResource(load);
  const { data, reload } = resource;
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [filter, setFilter] = useState<ImageFilter>('all');
  const [confirming, setConfirming] = useState(false);
  /** « Envoi 2 / 5… » pendant l’envoi de photos, sinon null. */
  const [uploading, setUploading] = useState<string | null>(null);
  // Une image retirée ailleurs (autre onglet) quitte aussi la sélection.
  useEffect(() => {
    if (!data) return;
    setSelected((current) => {
      const kept = new Set(data.images.filter((image) => current.has(image.id)).map((i) => i.id));
      return kept.size === current.size ? current : kept;
    });
  }, [data]);
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const removeSelected = () => {
    const ids = [...selected];
    void run(
      ids.length > 1 ? `${ids.length} images retirées.` : 'Image retirée.',
      () => api.removeScreensaverImages(ids),
      { key: 'screensaver-remove', payload: ids },
    ).then((done) => {
      setConfirming(false);
      if (done) setSelected(new Set());
      void reload();
    });
  };
  const downloading = data?.collection.downloading === true;
  // Téléchargement en cours : relire l’avancement jusqu’à la fin.
  useEffect(() => {
    if (!downloading) return;
    const timer = setInterval(() => void reload(), 1500);
    return () => clearInterval(timer);
  }, [downloading, reload]);

  /** Photos envoyées une par une : une photo refusée est nommée, les autres sont gardées. */
  const upload = (files: File[]) => {
    void run(
      files.length > 1 ? `${files.length} images ajoutées.` : 'Image ajoutée.',
      async () => {
        const refused: string[] = [];
        try {
          for (const [index, file] of files.entries()) {
            setUploading(`Envoi ${index + 1} / ${files.length}…`);
            try {
              if (file.size > SCREENSAVER_IMAGE_MAX_BYTES)
                throw new Error(`plus de ${SCREENSAVER_IMAGE_MAX_BYTES / 1024 / 1024} Mo.`);
              await api.addScreensaverImage(file);
            } catch (failure) {
              // Serveur injoignable : inutile d’essayer les suivantes.
              if (failure instanceof TypeError || failure instanceof RequestTimeoutError)
                throw failure;
              refused.push(`« ${file.name} » : ${errorMessage(failure)}`);
            }
          }
        } finally {
          setUploading(null);
        }
        if (refused.length)
          throw new Error(
            (refused.length === files.length
              ? 'Aucune photo ajoutée. '
              : `${plural(files.length - refused.length, 'photo ajoutée', 'photos ajoutées')}, ${refused.length} refusée${refused.length > 1 ? 's' : ''}. `) +
              refused.slice(0, 3).join(' ') +
              (refused.length > 3 ? ' …' : ''),
          );
      },
      { key: 'screensaver-upload', apart: true },
    ).finally(() => void reload());
  };
  const collection = data?.collection;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{fallback ? 'Images locales de secours' : 'Images'}</CardTitle>
        <CardDescription>
          {fallback
            ? 'Avec l’album Google Photos, ces images ne s’affichent que si l’album est indisponible. Vous pouvez n’en garder aucune.'
            : `Vos photos (JPEG, PNG ou WebP, ${SCREENSAVER_IMAGE_MAX_BYTES / 1024 / 1024} Mo au plus), et une sélection de peintures célèbres du domaine public. Elles restent sur cet ordinateur, dans le dossier data/screensaver.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ImagesFold fold={fallback}>
          <div className="flex flex-wrap gap-2">
            <Button disabled={uploading !== null} onClick={() => input.current?.click()}>
              <ImagePlus aria-hidden="true" />
              {uploading ?? 'Ajouter des photos'}
            </Button>
            <input
              ref={input}
              type="file"
              className="sr-only"
              tabIndex={-1}
              aria-label="Photos à ajouter"
              accept={SCREENSAVER_IMAGE_TYPES.join(',')}
              multiple
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                if (files.length) upload(files);
              }}
            />
            {collection && collection.installed < collection.total && (
              <Button
                variant="outline"
                disabled={downloading}
                onClick={() =>
                  void run('Téléchargement des peintures lancé.', () =>
                    api.installScreensaverCollection(),
                  ).finally(() => void reload())
                }
              >
                <Download aria-hidden="true" />
                {downloading
                  ? `Téléchargement… ${collection.installed} / ${collection.total}`
                  : collection.installed
                    ? `Compléter les peintures (${collection.total - collection.installed})`
                    : `Télécharger ${collection.total} peintures`}
              </Button>
            )}
          </div>
          {collection && collection.installed < collection.total && !downloading && (
            <p className="text-xs leading-relaxed text-muted-foreground" role="status">
              {collection.error ??
                'Les peintures viennent de Wikimedia Commons et sont téléchargées quand vous cliquez.'}
            </p>
          )}
          <ResourceState
            resource={resource}
            loadingLabel="Lecture des images…"
            isEmpty={(view) => view.images.length === 0}
            empty={{
              title: 'Aucune image',
              description: 'Ajoutez vos photos, ou téléchargez les peintures proposées.',
            }}
          >
            {(view) => {
              const shown = view.images.filter(
                imageFilters.find((entry) => entry.value === filter)!.keep,
              );
              const allShown = shown.length > 0 && shown.every((image) => selected.has(image.id));
              const paintings = view.images.filter((image) => image.origin === 'collection').length;
              return (
                <div className="space-y-3">
                  <div
                    className="flex flex-wrap gap-2"
                    role="group"
                    aria-label="Afficher seulement"
                  >
                    {imageFilters.map((entry) => {
                      const count = view.images.filter(entry.keep).length;
                      if (!count && entry.value !== 'all' && entry.value !== filter) return null;
                      return (
                        <Button
                          key={entry.value}
                          size="sm"
                          variant={filter === entry.value ? 'secondary' : 'ghost'}
                          aria-pressed={filter === entry.value}
                          onClick={() => setFilter(entry.value)}
                        >
                          {entry.label} ({count})
                        </Button>
                      );
                    })}
                  </div>
                  {/* Reste en vue pendant le défilement : la sélection et sa confirmation. */}
                  <div className="sticky top-0 z-10 space-y-3 rounded-lg border bg-card p-3 shadow-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="mr-auto text-sm" role="status">
                        {selected.size
                          ? plural(selected.size, 'image sélectionnée', 'images sélectionnées')
                          : 'Cochez les images à retirer.'}
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={shown.length === 0}
                        onClick={() =>
                          setSelected((current) => {
                            const next = new Set(current);
                            for (const image of shown)
                              if (allShown) next.delete(image.id);
                              else next.add(image.id);
                            return next;
                          })
                        }
                      >
                        {allShown
                          ? 'Désélectionner ces images'
                          : `Tout sélectionner (${shown.length})`}
                      </Button>
                      {selected.size > 0 && (
                        <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                          Aucune
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="danger-outline"
                        disabled={selected.size === 0}
                        aria-label={`Retirer les ${selected.size} images sélectionnées`}
                        onClick={() => setConfirming(true)}
                      >
                        <Trash2 aria-hidden="true" />
                        Retirer ({selected.size})
                      </Button>
                    </div>
                    {confirming && selected.size > 0 && (
                      <ConfirmAction
                        message={
                          (selected.size > 1
                            ? `Retirer ces ${selected.size} images de l’écran de veille ? Les fichiers sont effacés de cet ordinateur.`
                            : 'Retirer cette image de l’écran de veille ? Le fichier est effacé de cet ordinateur.') +
                          (paintings
                            ? ' Une peinture retirée peut revenir avec « Compléter les peintures ».'
                            : '')
                        }
                        confirmLabel="Retirer"
                        onCancel={() => setConfirming(false)}
                        onConfirm={removeSelected}
                      />
                    )}
                  </div>
                  {shown.length === 0 && (
                    <p className="text-sm text-muted-foreground">Aucune image dans ce filtre.</p>
                  )}
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {shown.map((image) => {
                      const checked = selected.has(image.id);
                      return (
                        <li key={image.id}>
                          <label
                            className={
                              'relative block cursor-pointer overflow-hidden rounded-lg border bg-muted/30 transition-shadow has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ' +
                              (checked ? 'border-destructive ring-2 ring-destructive/60' : '')
                            }
                          >
                            <input
                              type="checkbox"
                              className="sr-only"
                              checked={checked}
                              aria-label={`Sélectionner ${image.title}`}
                              onChange={() => toggle(image.id)}
                            />
                            <img
                              src={image.url}
                              alt=""
                              loading="lazy"
                              className={
                                'aspect-video w-full bg-black object-contain transition-opacity ' +
                                (checked ? 'opacity-60' : '')
                              }
                            />
                            <span
                              aria-hidden="true"
                              className={
                                'absolute left-2 top-2 flex size-6 items-center justify-center rounded-md border-2 ' +
                                (checked
                                  ? 'border-destructive bg-destructive text-white'
                                  : 'border-white/80 bg-black/40')
                              }
                            >
                              {checked && <Check className="size-4" />}
                            </span>
                            <span className="block min-w-0 p-2">
                              <span className="block truncate text-sm" title={image.title}>
                                {image.title}
                              </span>
                              {image.credit && (
                                <span className="block truncate text-xs text-muted-foreground">
                                  {image.credit}
                                </span>
                              )}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            }}
          </ResourceState>
        </ImagesFold>
      </CardContent>
    </Card>
  );
}

function ImagesFold({ fold, children }: { fold: boolean; children: ReactNode }) {
  if (!fold) return <>{children}</>;
  return (
    <details className="group">
      <summary className="inline-flex min-h-9 cursor-pointer items-center rounded-md border px-3 text-sm font-medium">
        <span className="group-open:hidden">Gérer les images de secours</span>
        <span className="hidden group-open:inline">Masquer les images de secours</span>
      </summary>
      <div className="space-y-4 pt-4">{children}</div>
    </details>
  );
}
