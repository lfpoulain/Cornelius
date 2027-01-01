import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, House, RefreshCw } from 'lucide-react';
import {
  controlActions,
  isControllable,
  type HomeAssistantEntity,
  type HomeAssistantLabels,
  type HomeAssistantView,
} from '../../../shared/home-assistant';
import { api, errorMessage } from '../../api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Alert, AlertDescription } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Switch } from '../ui/switch';
import { plural } from './format';
import { ConfirmAction, Fold, ModulePanel, SaveBar, SearchInput } from './shared';
import { AnnounceSettings } from './AnnounceSettings';
import { HomeAssistantSelection } from './HomeAssistantSelection';
import { PlayerOutputsSettings } from './PlayerOutputsSettings';
import { useUnsavedChanges } from './unsaved';
import type { RunAction } from './types';

function originOf(url: string) {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

const kindLabel = (entity: HomeAssistantEntity) =>
  entity.domain === 'media_player'
    ? 'Lecteur média'
    : !isControllable(entity)
      ? 'Lecture seule'
      : entity.domain === 'scene'
        ? 'Scène'
        : entity.domain === 'script'
          ? entity.scriptMode === 'fields'
            ? 'Script avec paramètres'
            : entity.scriptMode === 'simple'
              ? 'Script'
              : 'Paramètres non pris en charge'
          : entity.domain === 'input_boolean'
            ? 'Mode'
            : entity.domain === 'fan'
              ? 'Ventilateur'
              : entity.brightness
                ? 'Luminosité réglable'
                : 'Marche / arrêt';
const actionLabel = (entity: HomeAssistantEntity, action: 'turn_on' | 'turn_off') =>
  entity.domain === 'scene'
    ? 'Activer'
    : entity.domain === 'script'
      ? action === 'turn_on'
        ? 'Lancer'
        : 'Arrêter'
      : entity.domain === 'input_boolean'
        ? action === 'turn_on'
          ? 'Activer'
          : 'Désactiver'
        : action === 'turn_on'
          ? 'Allumer'
          : 'Éteindre';
const stateLabel = (state: string, domain?: string) =>
  (
    ({
      // Un script « on » est en cours d’exécution, un mode est activé.
      script: { on: 'En cours', off: 'Arrêté' },
      input_boolean: { on: 'Activé', off: 'Désactivé' },
    }) as Record<string, Record<string, string>>
  )[domain ?? '']?.[state] ??
  (
    { on: 'Allumé', off: 'Éteint', unavailable: 'Indisponible', unknown: 'Inconnu' } as Record<
      string,
      string
    >
  )[state] ??
  state;

/** État lisible d’un capteur : unité, heure de fin d’un horodatage ou d’une minuterie. */
function sensorLabel(entity: HomeAssistantEntity): string {
  if (['unavailable', 'unknown'].includes(entity.state)) return stateLabel(entity.state);
  const at = (value: unknown) =>
    typeof value === 'string' && Number.isFinite(Date.parse(value))
      ? new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(
          new Date(value),
        )
      : null;
  if (entity.domain === 'media_player') {
    const title =
      typeof entity.attributes?.media_title === 'string' ? entity.attributes.media_title : null;
    const artist =
      typeof entity.attributes?.media_artist === 'string' ? entity.attributes.media_artist : null;
    const track = title ? (artist ? `${title} · ${artist}` : title) : null;
    const labels: Record<string, string> = {
      playing: 'En lecture',
      paused: 'En pause',
      idle: 'Au repos',
      buffering: 'Chargement',
      standby: 'Veille',
      off: 'Éteint',
      on: 'Allumé',
    };
    const label = labels[entity.state] ?? stateLabel(entity.state);
    return track ? `${label} · ${track}` : label;
  }
  if (entity.domain === 'timer') {
    const end = at(entity.attributes?.finishes_at);
    return entity.state === 'active'
      ? 'En cours' + (end ? ' · fin à ' + end : '')
      : entity.state === 'paused'
        ? 'En pause'
        : 'Inactive';
  }
  if (entity.deviceClass === 'timestamp') return at(entity.state) ?? entity.state;
  if (entity.domain === 'binary_sensor')
    return entity.state === 'on' ? 'Actif' : entity.state === 'off' ? 'Inactif' : entity.state;
  return entity.state + (entity.unit ? ' ' + entity.unit : '');
}
const kinds = [
  { value: 'all', label: 'Tout' },
  { value: 'devices', label: 'Lumières et prises' },
  { value: 'media', label: 'Médias' },
  { value: 'sensors', label: 'Capteurs' },
] as const;

export function HomeAssistantSettings({
  run,
  hidden,
  action,
  openAnnouncements = false,
}: {
  run: RunAction;
  hidden?: boolean;
  action?: ReactNode;
  openAnnouncements?: boolean;
}) {
  const [open, setOpen] = useState(openAnnouncements);
  const [view, setView] = useState<HomeAssistantView | null>(null);
  const [loadError, setLoadError] = useState('');
  const announcements = useRef<HTMLDivElement>(null);
  const loading = !view && !loadError;
  useEffect(() => {
    if (!openAnnouncements) return;
    setOpen(true);
    // La sélection des appareils apparaît au-dessus des annonces après lecture.
    if (loading) return;
    const frame = requestAnimationFrame(() =>
      announcements.current?.scrollIntoView({ block: 'start' }),
    );
    return () => cancelAnimationFrame(frame);
  }, [openAnnouncements, loading]);
  const [editingConnection, setEditingConnection] = useState(false);
  const [draftUrl, setDraftUrl] = useState<string | null>(null);
  const url = draftUrl ?? view?.url ?? '';
  const [token, setToken] = useState('');
  // Sélection en cours de modification ; null tant qu’elle suit la sélection enregistrée.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [draftLabels, setDraftLabels] = useState<HomeAssistantLabels | null>(null);
  const [assistWarning, setAssistWarning] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [kind, setKind] = useState<(typeof kinds)[number]['value']>('all');
  const [connecting, setConnecting] = useState(false);
  // Connexion impossible : dite sous le formulaire, reliée au champ en cause, jusqu’au prochain
  // essai ou à une modification de ce champ.
  const [connectError, setConnectError] = useState<string | null>(null);
  const tokenRefused = !!connectError && /jeton/iu.test(connectError);
  const newAddress = !!view?.hasToken && originOf(url) !== view.url;
  const replacingConnection = newAddress || (!!view?.hasToken && !!token.trim());
  const dirtyConnection = !!token || url !== (view?.url ?? '');
  const showConnection = !view?.connected || editingConnection || dirtyConnection || !!connectError;
  useUnsavedChanges(dirtyConnection);
  const closeEditor = () => {
    setEditingConnection(false);
    setConnectError(null);
    setDraftUrl(null);
    setToken('');
  };
  const [removing, setRemoving] = useState(false);
  // Révision lue au moment de l’action : deux réglages enchaînés ne se contredisent pas, et
  // une modification faite ailleurs entre-temps reste signalée par le serveur.
  const revision = useRef(0);
  const saved = view?.selected ?? [];
  const selected = draft ?? saved;
  const labels = draftLabels ?? view?.labels ?? {};
  const changes =
    selected.filter(
      (id) =>
        !saved.includes(id) || JSON.stringify(labels[id]) !== JSON.stringify(view?.labels?.[id]),
    ).length + saved.filter((id) => !selected.includes(id)).length;
  const blockedBySelection = changes > 0 && replacingConnection;
  // Sélection enregistrée, mais l’interrupteur du dessus reste coupé : la voix répond alors
  // qu’elle ne peut rien faire, sans que rien ici ne le montre.
  const unused = !!view && view.selected.length > 0 && !view.enabled;
  const cannotConnect = connecting || !view || blockedBySelection || (newAddress && !token.trim());
  // Vrai dès qu’une lecture a rempli le formulaire : avant cela, une relecture périodique
  // réussie tient lieu de première lecture.
  const loaded = useRef(false);
  const accept = (next: HomeAssistantView, keepSelection = false) => {
    loaded.current = true;
    setLoadError('');
    setView(next);
    closeEditor();
    if (!keepSelection) {
      setDraft(null);
      setDraftLabels(null);
      setAssistWarning(null);
    }
    revision.current = next.revision;
  };
  useEffect(() => {
    let active = true;
    api
      .homeAssistant()
      .then((next) => {
        // Une relecture périodique a pu aboutir avant : la saisie commencée depuis reste.
        if (active && !loaded.current) accept(next);
      })
      .catch((error) => {
        if (active && !loaded.current) setLoadError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, []);
  // Une lecture partie avant un enregistrement ne le fait pas oublier.
  const newest = (next: HomeAssistantView) =>
    setView((previous) => (previous && next.revision < previous.revision ? previous : next));
  useEffect(() => {
    if (!open || hidden) return;
    let active = true;
    const timer = setInterval(() => {
      if (document.hidden) return;
      api
        .homeAssistant()
        .then((next) => {
          if (!active) return;
          // Première lecture échouée : celle-ci remplit l’adresse et la révision, et efface
          // l’erreur ; sans cela les enregistrements partiraient avec la révision 0.
          if (!loaded.current) accept(next);
          else newest(next);
        })
        .catch(() => {});
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [open, hidden]);
  const setAccess = (
    patch: { enabled?: boolean; knownPeopleOnly?: boolean; climateControl?: boolean },
    label: string,
  ) =>
    void run(
      label,
      async () => {
        const next = await api.homeAssistantAccess({ ...patch, revision: revision.current });
        // La sélection en cours de modification reste un brouillon.
        setView(next);
        revision.current = next.revision;
      },
      { key: 'home-assistant-access-' + Object.keys(patch).join(), payload: patch },
    );
  const entities =
    view?.entities.filter(
      (entity) =>
        // Les nouveaux appareils restent visibles : le bandeau invite à les examiner.
        (!selectedOnly ||
          selected.includes(entity.id) ||
          !!view.newEntities?.includes(entity.id)) &&
        (kind === 'all' ||
          (kind === 'devices' && isControllable(entity)) ||
          (kind === 'media' && entity.domain === 'media_player') ||
          (kind === 'sensors' && !isControllable(entity) && entity.domain !== 'media_player')) &&
        [
          entity.name,
          entity.id,
          ...(entity.aliases ?? []),
          labels[entity.id]?.name,
          ...(labels[entity.id]?.aliases ?? []),
        ]
          .join(' ')
          .toLocaleLowerCase('fr')
          .includes(search.toLocaleLowerCase('fr')),
    ) ?? [];
  const toggle = (id: string, checked: boolean) =>
    setDraft((previous) => {
      const base = previous ?? saved;
      return checked ? [...base, id] : base.filter((value) => value !== id);
    });
  const refreshView = async () => newest(await api.homeAssistant());
  return (
    <ModulePanel
      id="module-home-assistant"
      icon={House}
      title="Home Assistant"
      subtitle="Choisissez les appareils et lecteurs à commander et les capteurs à consulter."
      badge={
        <Badge variant={view?.connected ? 'secondary' : 'outline'}>
          {view?.connected ? 'Connecté' : view?.hasToken ? 'Déconnecté' : 'À configurer'}
        </Badge>
      }
      action={action}
      hidden={hidden}
      open={open}
      onOpenChange={setOpen}
    >
      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}
      {view?.error && (
        <p className="text-sm text-muted-foreground">
          {view.error} Les états affichés peuvent être anciens.
        </p>
      )}
      {!showConnection && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 break-all text-sm text-muted-foreground">{view?.url}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setEditingConnection(true)}
          >
            Modifier la connexion
          </Button>
        </div>
      )}
      <form
        hidden={!showConnection}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (cannotConnect) return;
          setConnecting(true);
          setConnectError(null);
          void run(
            'Home Assistant connecté. Choisissez les appareils autorisés, puis enregistrez.',
            async () => {
              accept(
                await api.connectHomeAssistant({
                  url: url.trim(),
                  ...(token.trim() ? { token: token.trim() } : {}),
                  revision: revision.current,
                }),
                // Une reconnexion avec le jeton enregistré conserve les modifications en cours.
                !replacingConnection,
              );
            },
            {
              key: 'home-assistant-connect',
              onError: (error) => setConnectError(errorMessage(error)),
            },
          ).finally(() => setConnecting(false));
        }}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="ha-url">Adresse Home Assistant</Label>
            <Input
              id="ha-url"
              placeholder="http://homeassistant.local:8123"
              autoComplete="off"
              spellCheck={false}
              type="url"
              required
              value={url}
              disabled={connecting || !view}
              aria-invalid={(!!connectError && !tokenRefused) || undefined}
              aria-describedby={connectError && !tokenRefused ? 'ha-connect-error' : undefined}
              onChange={(event) => {
                const next = event.target.value;
                if (originOf(url) !== originOf(next)) setToken('');
                setDraftUrl(next);
                setConnectError(null);
              }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ha-token">Jeton longue durée</Label>
            <Input
              id="ha-token"
              type="password"
              autoComplete="new-password"
              value={token}
              placeholder={
                view?.hasToken && !newAddress
                  ? 'Jeton enregistré (masqué)'
                  : 'Coller le jeton Home Assistant'
              }
              disabled={connecting || !view}
              aria-invalid={tokenRefused || undefined}
              aria-describedby={tokenRefused ? 'ha-connect-error' : undefined}
              onChange={(event) => {
                // Garder le jeton associé à cette adresse même si une relecture change la connexion.
                setDraftUrl(url);
                setToken(event.target.value);
                if (tokenRefused) setConnectError(null);
              }}
            />
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {view?.hasToken
            ? newAddress
              ? 'Une nouvelle adresse nécessite un nouveau jeton.'
              : 'Laissez le jeton vide pour conserver celui qui est enregistré.'
            : 'Dans votre profil Home Assistant, ouvrez Sécurité → Jetons d’accès longue durée. Créez un jeton et collez-le ici.'}
        </p>
        {replacingConnection && (
          <p role="status" className="text-sm text-warning">
            Changer d’adresse ou de jeton vide la sélection des appareils et retire à Cornelius
            l’autorisation de les utiliser.
          </p>
        )}
        {blockedBySelection && (
          <p role="status" className="text-sm">
            Enregistrez ou annulez la sélection des appareils avant de modifier la connexion.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={cannotConnect}>
            {connecting ? 'Connexion en cours…' : 'Connecter Home Assistant'}
          </Button>
          {(view?.connected || dirtyConnection) && (
            <Button type="button" variant="ghost" disabled={connecting} onClick={closeEditor}>
              Annuler
            </Button>
          )}
        </div>
        {connectError && (
          <p
            id="ha-connect-error"
            role="alert"
            className="flex items-start gap-2 text-sm leading-relaxed text-destructive"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>Connexion impossible : {connectError}</span>
          </p>
        )}
      </form>
      {view?.hasToken && (
        <fieldset className="min-w-0 space-y-4" disabled={connecting}>
          <div className="space-y-4 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor="ha-enabled">Autoriser Cornelius à utiliser la sélection</Label>
                <p className="text-xs text-muted-foreground">
                  Cornelius commande les appareils cochés (lumières, prises, modes, ventilateurs,
                  scripts et scènes) et lit les capteurs cochés (« quelle température dans la
                  chambre ? »). Cocher un lecteur média autorise aussi la lecture, les changements
                  de piste, le volume, le mode aléatoire et le choix de la source.
                </p>
              </div>
              <Switch
                id="ha-enabled"
                checked={view.enabled}
                aria-describedby={unused ? 'ha-unused' : undefined}
                onCheckedChange={(enabled) =>
                  setAccess(
                    { enabled },
                    enabled
                      ? 'Cornelius peut utiliser la sélection Home Assistant.'
                      : 'Cornelius n’utilise plus Home Assistant.',
                  )
                }
              />
            </div>
            {unused && (
              <p id="ha-unused" role="status" className="text-sm text-warning">
                {plural(view.selected.length, 'appareil coché', 'appareils cochés')}, mais Cornelius
                n’a pas le droit de s’en servir : activez cet interrupteur.
              </p>
            )}
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor="ha-known-people">Réserver aux personnes reconnues</Label>
                <p className="text-xs text-muted-foreground">
                  {view.knownPeopleOnly
                    ? 'Un visiteur inconnu ne peut ni commander les appareils ni lire les capteurs : un membre du foyer doit être reconnu. Si « Cornelius » ouvre la conversation, activez aussi « Reconnaître la personne pendant la conversation » dans « Quand il écoute ». Un satellite peut agir au nom d’une personne : réglez-le dans « Satellites audio ».'
                    : 'Désactivé : toute personne qui parle au miroir, même inconnue, peut commander la sélection et lire ses capteurs (une serrure, par exemple).'}
                </p>
              </div>
              <Switch
                id="ha-known-people"
                checked={view.knownPeopleOnly}
                onCheckedChange={(knownPeopleOnly) =>
                  setAccess(
                    { knownPeopleOnly },
                    knownPeopleOnly
                      ? 'Home Assistant est réservé aux personnes reconnues.'
                      : 'Home Assistant est ouvert à toute personne devant le miroir.',
                  )
                }
              />
            </div>
            {(view.climateControl ||
              view.entities.some((entity) => entity.domain === 'climate')) && (
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <Label htmlFor="ha-climate-control">Régler les thermostats</Label>
                  <p className="text-xs text-muted-foreground">
                    {view.climateControl
                      ? 'Cornelius peut changer la consigne des thermostats cochés (« mets le bureau à 20 degrés »), dans leur plage. Il ne change jamais leur mode.'
                      : 'Désactivé : les thermostats cochés sont seulement lus.'}
                  </p>
                </div>
                <Switch
                  id="ha-climate-control"
                  checked={view.climateControl}
                  onCheckedChange={(climateControl) =>
                    setAccess(
                      { climateControl },
                      climateControl
                        ? 'Cornelius peut régler les thermostats cochés.'
                        : 'Les thermostats cochés sont seulement lus.',
                    )
                  }
                />
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                void run('Liste des appareils actualisée.', async () => {
                  const next = await api.refreshHomeAssistant();
                  setView(next);
                  if (!next.connected)
                    throw new Error(
                      (next.error ?? 'Home Assistant ne répond pas.') +
                        ' Les états affichés restent ceux de la dernière connexion.',
                    );
                })
              }
            >
              <RefreshCw />
              Actualiser les appareils
            </Button>
            <Button
              variant="outline"
              disabled={!view.connected}
              onClick={() =>
                void run('Sélection Assist reprise : vérifiez-la, puis enregistrez.', async () => {
                  const result = await api.importHomeAssistantAssist();
                  setDraft(result.selected);
                  setAssistWarning(result.warning);
                  // Montrer seulement ce qu’Assist expose, plutôt que tout le catalogue.
                  setSelectedOnly(true);
                  setKind('all');
                  setSearch('');
                })
              }
            >
              Reprendre la sélection Assist
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            L’import Assist demande un jeton administrateur Home Assistant. Il prépare une sélection
            à vérifier et enregistrer ; les réglages Assist ne changent pas. Les boutons Allumer et
            Éteindre restent disponibles ici pour toutes les lumières et prises.
          </p>
          <HomeAssistantSelection
            key={view.revision}
            view={view}
            selected={selected}
            labels={labels}
            apply={(ids, names) => {
              setDraft(ids);
              setDraftLabels(names);
              setAssistWarning(null);
              setSelectedOnly(true);
              setKind('all');
              setSearch('');
            }}
          />
          <div className="space-y-2">
            <Label htmlFor="ha-search">Rechercher un appareil</Label>
            <SearchInput
              id="ha-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Salon, lampe, prise, lave-linge, température…"
            />
          </div>
          {!!view.newEntities?.length && (
            <p className="text-sm" role="status">
              {plural(
                view.newEntities.length,
                'nouvel appareil dans Home Assistant',
                'nouveaux appareils dans Home Assistant',
              )}{' '}
              depuis le dernier choix des appareils : cochez ceux que Cornelius doit utiliser, puis
              enregistrez la sélection. Ils sont marqués « Nouveau » dans la liste, même avec «
              Afficher uniquement la sélection ».
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {plural(selected.length, 'appareil sélectionné', 'appareils sélectionnés')} sur{' '}
            {view.entities.length.toLocaleString('fr-FR')} ·{' '}
            {view.connected ? 'États suivis en direct' : 'Derniers états connus'}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selectedOnly}
                onChange={(event) => setSelectedOnly(event.target.checked)}
              />
              Afficher uniquement la sélection
            </label>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Type d’entité">
              {kinds.map((entry) => (
                <Button
                  key={entry.value}
                  size="sm"
                  variant={kind === entry.value ? 'secondary' : 'ghost'}
                  aria-pressed={kind === entry.value}
                  onClick={() => setKind(entry.value)}
                >
                  {entry.label}
                </Button>
              ))}
            </div>
          </div>
          {kind === 'media' && (
            <p className="text-sm text-muted-foreground">
              Cocher un lecteur autorise les commandes vocales de lecture, de volume et de source.
              Les fonctions disponibles dépendent du lecteur.
            </p>
          )}
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {entities.map((raw) => {
              const label = labels[raw.id];
              const entity = label ? { ...raw, ...label } : raw;
              return (
                <div
                  key={entity.id}
                  className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
                >
                  <label className="flex min-w-0 basis-full items-center gap-3 sm:basis-0 sm:flex-1">
                    <input
                      type="checkbox"
                      aria-label={'Autoriser ' + entity.name}
                      checked={selected.includes(entity.id)}
                      onChange={(event) => toggle(entity.id, event.target.checked)}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {entity.name}
                        {view.newEntities?.includes(entity.id) && (
                          <span className="ml-2 rounded bg-secondary px-1.5 py-0.5 text-xs font-normal">
                            Nouveau
                          </span>
                        )}
                      </span>
                      {!!entity.aliases?.length && (
                        <span className="block text-xs text-muted-foreground">
                          Autres noms : {entity.aliases.join(', ')}
                        </span>
                      )}
                      <span className="block text-xs wrap-anywhere text-muted-foreground">
                        {entity.id} · {kindLabel(entity)}
                      </span>
                    </span>
                  </label>
                  <span className="min-w-0 text-sm wrap-anywhere text-muted-foreground">
                    {entity.domain === 'scene'
                      ? ''
                      : isControllable(entity)
                        ? stateLabel(entity.state, entity.domain)
                        : sensorLabel(entity)}
                    {isControllable(entity) &&
                    entity.state === 'on' &&
                    entity.brightnessPct !== null
                      ? ' · ' + entity.brightnessPct + ' %'
                      : ''}
                  </span>
                  {label && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={'Reprendre les noms de ' + raw.name}
                      onClick={() => {
                        const next = { ...labels };
                        delete next[entity.id];
                        setDraftLabels(next);
                      }}
                    >
                      Noms d’origine
                    </Button>
                  )}
                  {controlActions(entity)
                    .filter(
                      (action) =>
                        action !== 'turn_on' ||
                        entity.domain !== 'script' ||
                        entity.scriptMode === 'simple',
                    )
                    .map((action) => (
                      <Button
                        key={action}
                        size="sm"
                        variant="outline"
                        aria-label={actionLabel(entity, action) + ' ' + entity.name}
                        onClick={() =>
                          void run(
                            actionLabel(entity, action) +
                              ' « ' +
                              entity.name +
                              ' » : commande envoyée.',
                            async () => {
                              const result = await api.controlHomeAssistant({
                                entityId: entity.id,
                                action,
                                brightnessPct: null,
                              });
                              if (result.status !== 'succeeded') throw new Error(result.summary);
                              await refreshView();
                            },
                            { key: 'home-assistant-control-' + entity.id, payload: action },
                          )
                        }
                      >
                        {actionLabel(entity, action)}
                      </Button>
                    ))}
                </div>
              );
            })}
            {!entities.length && (
              <p className="text-sm text-muted-foreground">
                {view.entities.length
                  ? 'Aucune entité ne correspond.'
                  : 'Aucune lumière, prise ni capteur trouvé. Utilisez « Actualiser les appareils ».'}
              </p>
            )}
          </div>
          {selected.some((id) => !view.entities.some((entity) => entity.id === id)) && (
            <Button
              variant="outline"
              onClick={() =>
                setDraft(selected.filter((id) => view.entities.some((entity) => entity.id === id)))
              }
            >
              Retirer les appareils disparus de la sélection
            </Button>
          )}
          <SaveBar
            label="Sélection des appareils"
            count={changes}
            error={selected.length > 100 ? 'Sélectionnez au maximum 100 appareils.' : null}
            onSave={() =>
              void run(
                'Sélection enregistrée.',
                async () => {
                  const next = await api.selectHomeAssistant({
                    selected,
                    labels: Object.fromEntries(
                      Object.entries(labels).filter(([id]) => selected.includes(id)),
                    ),
                    revision: revision.current,
                  });
                  setView(next);
                  revision.current = next.revision;
                  setDraft(null);
                  setDraftLabels(null);
                  setAssistWarning(null);
                },
                { key: 'home-assistant-selection', payload: selected },
              )
            }
            onCancel={() => {
              setDraft(null);
              setDraftLabels(null);
              setAssistWarning(null);
            }}
          >
            {assistWarning && <p className="text-xs text-muted-foreground">{assistWarning}</p>}
          </SaveBar>
          <PlayerOutputsSettings run={run} revision={view.revision} enabled={view.enabled} />
          <div>
            <Button variant="danger-outline" onClick={() => setRemoving(true)}>
              Supprimer la connexion
            </Button>
          </div>
          {removing && (
            <ConfirmAction
              message="Supprimer le jeton enregistré et les autorisations Home Assistant ?"
              confirmLabel="Supprimer la connexion"
              onCancel={() => setRemoving(false)}
              onConfirm={() =>
                void run('Connexion supprimée.', async () => {
                  accept(await api.disconnectHomeAssistant(revision.current));
                  setRemoving(false);
                })
              }
            />
          )}
        </fieldset>
      )}
      <div ref={announcements}>
        <Fold
          key={String(openAnnouncements)}
          defaultOpen={openAnnouncements}
          summary="Annonces et déclenchement à distance"
        >
          <AnnounceSettings run={run} />
        </Fold>
      </div>
    </ModulePanel>
  );
}
