import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  FlaskConical,
  Plus,
  Trash2,
  Star,
  Settings2,
  KeyRound,
  ExternalLink,
  TriangleAlert,
  Webhook,
} from 'lucide-react';
import type { DevicesStatus, MirrorState, Profile } from '../../../shared/types';
import { compareModules } from '../../../shared/ambient';
import { api, errorMessage } from '../../api';
import type {
  AddonDefinitionView,
  AddonInstanceView,
  AddonCatalog,
  AddonSecretView,
  HttpActionView,
  RunAction,
} from './types';
import { AmbientWithoutPresence } from './AmbientWithoutPresence';
import { Actions } from './Actions';
import { HomeAssistantSettings } from './HomeAssistant';
import { VisionSettings } from './VisionSettings';
import { ImageGenerationSettings } from './ImageGenerationSettings';
import { MailSettings } from './MailSettings';
import { AlarmSettings } from './AlarmSettings';
import { WebSearchSettings } from './WebSearchSettings';
import { CardSettings } from './CardSettings';
import { Switch } from '../ui/switch';
import { ModuleToolbar, initialFilters } from './ModuleToolbar';
import { InstanceForm } from './AddonForm';
import { addonIcon } from './addon-icons';
import { SecretField } from './Secrets';
import { useAdminResource } from './useAdminResource';
import { useConfirmations, waitingConfirmations } from './useConfirmations';
import { ConfirmAction, LoadError, LoadingCard, ModulePanel, Fold } from './shared';
import {
  commandsStatus,
  describeError,
  formatWhen,
  matchesSearch,
  moduleStatus,
  ownerLabel,
  plural,
  snapshotStatusLabel,
  sourceNeedsFix,
  sourceStatusLine,
  spokenPhrase,
} from './format';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Alert, AlertDescription } from '../ui/alert';

const FAVORITES_KEY = 'cornelius.modules.favorites';

/**
 * Nom, description, icône et mots-clés d'un module : ceux qu'il déclare (`display`), sinon
 * son `sourceLabel` et la prise par défaut. Livrés et externes sont traités pareil.
 */
function moduleDisplay(definition: AddonDefinitionView) {
  const display = definition.display;
  return {
    name: display?.name ?? definition.sourceLabel,
    description: display?.description ?? 'Source d’informations pour la conversation.',
    icon: addonIcon(display?.icon),
    keywords: (display?.keywords ?? []).join(' '),
    group: display?.group ?? 'daily',
  };
}

type GroupId = 'daily' | 'home' | 'capabilities';

const moduleGroups: { id: GroupId; title: string }[] = [
  { id: 'daily', title: 'Au quotidien' },
  { id: 'home', title: 'Maison' },
  { id: 'capabilities', title: 'Capacités de Cornelius' },
];

// Modules intégrés : ils ne dépendent pas d’une personne et se retrouvent par mots-clés.
const builtIns = [
  {
    id: 'alarms',
    group: 'daily',
    name: 'Alarmes et rappels',
    keywords:
      'alarme alarmes réveil réveils minuteur minuteurs chrono rappel rappels pense-bête sonnerie',
    householdOnly: false,
  },
  {
    id: 'home-assistant',
    group: 'home',
    name: 'Home Assistant',
    keywords:
      'home assistant maison lumière lumières prises domotique capteur capteurs minuterie température média musique enceinte lecteur',
    householdOnly: true,
  },
  {
    id: 'commands',
    group: 'home',
    name: 'Commandes HTTP',
    keywords: 'commandes http adresse url webhook portail volet scène action validation',
    householdOnly: false,
  },
  {
    id: 'cards',
    group: 'capabilities',
    name: 'Cartes',
    keywords: 'cartes carte affichage écran nombre durée disparition second plan raccourcir',
    householdOnly: false,
  },
  {
    id: 'web',
    group: 'capabilities',
    name: 'Web',
    keywords: 'web recherche internet actualité google sources',
    householdOnly: false,
  },
  {
    id: 'vision',
    group: 'capabilities',
    name: 'Vision',
    keywords: 'vision caméra voir image',
    householdOnly: false,
  },
  {
    id: 'image-generation',
    group: 'capabilities',
    name: 'Génération d’image',
    keywords: 'images génération dessin illustration création',
    householdOnly: false,
  },
  {
    id: 'mail',
    group: 'capabilities',
    name: 'E-mail',
    keywords: 'e-mail mail courriel smtp envoyer téléphone image pièce jointe gmail destinataires',
    householdOnly: false,
  },
] as const satisfies readonly {
  id: string;
  group: GroupId;
  name: string;
  keywords: string;
  householdOnly: boolean;
}[];

function readFavorites(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function Addons({
  state,
  run,
  status,
  openCommands = false,
  openAnnouncements = false,
}: {
  state: MirrorState;
  run: RunAction;
  status: DevicesStatus | null;
  /** Adresse #modules/commandes : le module Commandes HTTP s’ouvre et vient à l’écran. */
  openCommands?: boolean;
  openAnnouncements?: boolean;
}) {
  const profiles = state.profiles;
  const [filters, setFilters] = useState(initialFilters);
  const { search, view } = filters;
  const owner =
    filters.owner === 'household' || profiles.some((profile) => profile.id === filters.owner)
      ? filters.owner
      : 'all';
  const defaultProfileId = owner === 'all' || owner === 'household' ? null : owner;
  useEffect(() => {
    if (openCommands || openAnnouncements) setFilters(initialFilters);
  }, [openCommands, openAnnouncements]);
  const [favorites, setFavorites] = useState<string[]>(readFavorites);
  // L’ordre suit les favoris connus à l’ouverture : cliquer une étoile ne déplace pas le
  // module sous le pointeur, le nouvel ordre s’applique à la prochaine visite.
  const [pinned] = useState(favorites);
  const toggleFavorite = (id: string) => {
    const next = favorites.includes(id)
      ? favorites.filter((value) => value !== id)
      : [...favorites, id];
    setFavorites(next);
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    } catch {
      /* Organization still works for this page. */
    }
  };
  const favoriteButton = (id: string, name: string) => (
    <Button
      className="admin-module-favorite"
      variant="ghost"
      size="sm"
      aria-label={'Favori : ' + name}
      aria-pressed={favorites.includes(id)}
      title={
        favorites.includes(id) ? 'Retirer des favoris' : 'Ajouter aux favoris sur cet appareil'
      }
      onClick={() => toggleFavorite(id)}
    >
      <Star className={favorites.includes(id) ? 'fill-primary text-primary' : ''} />
    </Button>
  );
  const loadCatalog = useCallback(() => api.addons(), []);
  const {
    data: catalog,
    error: loadError,
    loading,
    reload,
  } = useAdminResource<AddonCatalog>(loadCatalog);

  if (!catalog && !loadError) return <LoadingCard label="Lecture des modules installés…" />;

  type Entry = { id: string; group: GroupId; visible: boolean } & (
    | { builtIn: (typeof builtIns)[number] }
    | {
        builtIn: null;
        definition: AddonDefinitionView;
        siblings: AddonInstanceView[];
        instances: AddonInstanceView[];
      }
  );
  const showFavorite = (id: string) => view !== 'favorites' || favorites.includes(id);
  const definitions = [...(catalog?.definitions ?? [])].sort(compareModules);
  const moduleEntry = (definition: AddonDefinitionView): Entry => {
    const display = moduleDisplay(definition);
    const terms = [display.name, display.keywords, display.description, definition.sourceLabel];
    const matchesModule = matchesSearch(search, ...terms);
    const siblings = (catalog?.instances ?? [])
      .filter((instance) => instance.addonId === definition.id)
      .sort((a, b) => Number(a.profileId !== null) - Number(b.profileId !== null));
    // Chaque résultat doit appartenir à la personne choisie et satisfaire à lui seul la recherche.
    const instances = siblings.filter(
      (instance) =>
        (owner === 'all' || instance.profileId === defaultProfileId) &&
        (view !== 'permanent' ||
          (definition.ambient && instance.enabled && instance.displayEnabled)) &&
        (matchesModule || matchesSearch(search, ...terms, instance.label, instance.ref)),
    );
    return {
      id: definition.id,
      group: display.group,
      builtIn: null,
      definition,
      siblings,
      instances,
      visible:
        showFavorite(definition.id) &&
        (instances.length > 0 || (matchesModule && view !== 'sources' && view !== 'permanent')),
    };
  };
  // Dans « Maison », un module vient après Home Assistant et les commandes HTTP.
  const entries: Entry[] = [
    ...definitions.filter((d) => moduleDisplay(d).group === 'daily').map(moduleEntry),
    // Raspberry Pi : la vision locale n’existe pas, son module n’est pas proposé.
    ...builtIns
      .filter((entry) => entry.id !== 'vision' || !status?.machine?.small)
      .map((entry): Entry => ({
        id: entry.id,
        group: entry.group,
        builtIn: entry,
        visible:
          view !== 'sources' &&
          view !== 'permanent' &&
          showFavorite(entry.id) &&
          matchesSearch(search, entry.name, entry.keywords) &&
          (!entry.householdOnly || defaultProfileId === null),
      })),
    ...definitions.filter((d) => moduleDisplay(d).group === 'home').map(moduleEntry),
  ];
  const count = entries.filter((entry) => entry.visible).length;

  const renderEntry = (entry: Entry) => {
    // Masqués plutôt que retirés : une recherche ne referme pas le panneau ni ne perd la
    // saisie en cours.
    const hidden = !entry.visible;
    if (entry.builtIn) {
      const props = { hidden, action: favoriteButton(entry.id, entry.builtIn.name) };
      if (entry.id === 'home-assistant')
        return (
          <HomeAssistantSettings
            key={entry.id}
            {...props}
            run={run}
            openAnnouncements={openAnnouncements}
          />
        );
      if (entry.id === 'commands')
        return (
          <CommandsPanel
            key={entry.id}
            {...props}
            profiles={profiles}
            run={run}
            openOnArrival={openCommands}
          />
        );
      if (entry.id === 'web')
        return <WebSearchSettings key={entry.id} {...props} state={state} run={run} />;
      if (entry.id === 'cards')
        return <CardSettings key={entry.id} {...props} state={state} run={run} />;
      if (entry.id === 'vision')
        return <VisionSettings key={entry.id} {...props} status={status} run={run} />;
      if (entry.id === 'mail')
        return <MailSettings key={entry.id} {...props} profiles={profiles} run={run} />;
      if (entry.id === 'alarms')
        return <AlarmSettings key={entry.id} {...props} profiles={profiles} run={run} />;
      return (
        <ImageGenerationSettings
          key={entry.id}
          {...props}
          status={status}
          blocked={state.openaiBlocked}
          run={run}
        />
      );
    }
    const definition = entry.definition;
    const display = moduleDisplay(definition);
    return (
      <AddonCard
        key={entry.id}
        hidden={hidden}
        definition={definition}
        instances={entry.instances}
        siblings={entry.siblings}
        profiles={profiles}
        run={run}
        onChanged={reload}
        defaultProfileId={defaultProfileId}
        action={favoriteButton(entry.id, display.name)}
      />
    );
  };

  return (
    <div className="admin-modules space-y-5">
      <ModuleToolbar
        profiles={profiles}
        filters={{ ...filters, owner }}
        onChange={setFilters}
        count={count}
        loading={loading}
        reload={reload}
      />
      {view === 'permanent' && <AmbientWithoutPresence state={state} run={run} />}
      {state.player && (
        // Ce qu’un module fait jouer sur le miroir, arrêtable d’ici (téléphone, autre pièce).
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
          role="status"
          aria-label="Lecture sur le miroir"
        >
          <p className="text-sm">
            En cours sur le miroir : <strong>{state.player.title}</strong>
            {state.player.subtitle ? ` · ${state.player.subtitle}` : ''}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void run('Lecture arrêtée.', () => api.stopPlayer())}
          >
            Arrêter
          </Button>
        </div>
      )}
      {loadError && <LoadError error={loadError} loading={loading} onRetry={reload} />}
      {moduleGroups.map((group) => {
        const members = entries.filter((entry) => entry.group === group.id);
        if (view !== 'permanent')
          members.sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)));
        return (
          <section
            key={group.id}
            className="admin-module-group space-y-2"
            data-group={group.id}
            aria-labelledby={`modules-group-${group.id}`}
            hidden={!members.some((entry) => entry.visible)}
          >
            <h2 id={`modules-group-${group.id}`} className="text-base font-semibold">
              {group.title}
            </h2>
            <div className="admin-module-list">{members.map(renderEntry)}</div>
          </section>
        );
      })}
      {count === 0 && (
        <div className="space-y-3 rounded-xl border border-dashed p-6 text-center">
          <p className="text-sm text-muted-foreground" role="status">
            {search.trim()
              ? `Aucun module ne correspond à « ${search.trim()} ».`
              : view === 'favorites'
                ? 'Ajoutez un favori avec l’étoile d’un module.'
                : view === 'permanent'
                  ? 'Aucune source active n’est réglée pour rester sur le miroir.'
                  : 'Aucune source pour cette sélection.'}
          </p>
          <Button variant="outline" onClick={() => setFilters(initialFilters)}>
            Voir tous les modules
          </Button>
        </div>
      )}
      {!!catalog?.rejected?.length && <RejectedModules rejected={catalog.rejected} />}
    </div>
  );
}

/** Commandes HTTP : leur état, et le chemin vers l’onglet où elles se gèrent. */
function CommandsPanel({
  hidden,
  action,
  profiles,
  run,
  openOnArrival,
}: {
  hidden: boolean;
  action: ReactNode;
  profiles: Profile[];
  run: RunAction;
  openOnArrival: boolean;
}) {
  const load = useCallback(() => api.actions(), []);
  const { data: loaded } = useAdminResource(load);
  // Panneau ouvert, la liste d’Actions fait foi : une commande ajoutée ou supprimée met à jour
  // le sous-titre et le badge, que la lecture d’ouverture laisserait à « 0 commande ».
  const [listed, setListed] = useState<HttpActionView[] | null>(null);
  const commands = listed ?? loaded;
  const waiting = waitingConfirmations(useConfirmations().list).length;
  const count = commands?.length ?? 0;
  const status = commands ? commandsStatus(commands, waiting) : null;
  // Un module comme les autres : replié par défaut, ouvert quand l’adresse le désigne.
  const [open, setOpen] = useState(openOnArrival);
  const [visited, setVisited] = useState(openOnArrival);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!openOnArrival) return;
    setOpen(true);
    setVisited(true);
    const frame = requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [openOnArrival]);
  return (
    <div ref={panel} hidden={hidden}>
      <ModulePanel
        id="module-commands"
        icon={Webhook}
        title="Commandes HTTP"
        subtitle={
          <>
            <span>Adresses HTTP</span> · {plural(count, 'commande')}
          </>
        }
        badge={status && <Badge variant={status.variant}>{status.label}</Badge>}
        action={action}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setVisited(true);
        }}
      >
        <p className="text-sm text-muted-foreground">
          Cornelius déclenche à la voix les adresses que vous enregistrez : ouvrir le portail,
          lancer une scène… Les commandes sensibles attendent votre accord.
        </p>
        {visited && <Actions profiles={profiles} run={run} onActions={setListed} />}
      </ModulePanel>
    </div>
  );
}

/** Dossiers de addons/ ignorés au démarrage : le nom et la raison, pour corriger le module. */
function RejectedModules({ rejected }: { rejected: { name: string; reason: string }[] }) {
  return (
    <Alert role="note" aria-labelledby="rejected-modules-title">
      <TriangleAlert aria-hidden="true" />
      <AlertDescription className="gap-2 text-foreground">
        <p id="rejected-modules-title" className="font-medium">
          {rejected.length > 1 ? 'Modules non chargés' : 'Module non chargé'}
        </p>
        <p className="text-muted-foreground">
          {rejected.length > 1 ? 'Ces dossiers' : 'Ce dossier'} du répertoire addons{' '}
          {rejected.length > 1 ? 'ont été ignorés' : 'a été ignoré'} au démarrage. Corrigez puis
          redémarrez Cornelius.
        </p>
        <ul className="space-y-1">
          {rejected.map((entry) => (
            <li key={entry.name} className="break-words">
              <code>{entry.name}</code> : {entry.reason}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function AddonCard({
  hidden = false,
  defaultProfileId,
  action,
  definition,
  instances,
  siblings,
  profiles,
  run,
  onChanged,
}: {
  hidden?: boolean;
  defaultProfileId: string | null;
  action: ReactNode;
  definition: AddonDefinitionView;
  instances: AddonInstanceView[];
  siblings: AddonInstanceView[];
  profiles: Profile[];
  run: RunAction;
  onChanged: () => Promise<void>;
}) {
  // Le filtre ne change jamais le propriétaire d’un brouillon déjà ouvert.
  const [adding, setAdding] = useState<{ profileId: string | null } | null>(null);
  const display = moduleDisplay(definition);
  const secrets = definition.secrets ?? [];
  const required = secrets.filter((secret) => !secret.optional && !secret.perSource);
  const missingRequired = required.filter((secret) => !secret.configured);
  const otherSecrets = secrets.filter((secret) => secret.optional || secret.perSource);
  const status = moduleStatus(instances, missingRequired.length);
  const permanent = definition.ambient
    ? instances.filter((instance) => instance.enabled && instance.displayEnabled).length
    : 0;
  const blockedId = `module-${definition.id}-blocked`;
  return (
    <ModulePanel
      id={'module-' + definition.id}
      hidden={hidden}
      icon={display.icon}
      title={display.name}
      subtitle={
        <>
          <span>
            {definition.sourceLabel === display.name ? display.description : definition.sourceLabel}
          </span>
          {instances.length > 0 && ` · ${plural(instances.length, 'source')}`}
          {permanent > 0 && ` · ${permanent} sur le miroir`}
        </>
      }
      badge={<Badge variant={status.variant}>{status.label}</Badge>}
      action={action}
    >
      {definition.sourceLabel !== display.name && (
        <p className="text-sm text-muted-foreground">{display.description}</p>
      )}
      {definition.id === 'weather' && (
        // Hors de France, Météo Concept ne trouve pas la commune : le dire avant le jeton et la source.
        <p className="text-sm text-muted-foreground" data-testid="weather-outside-france">
          Météo Concept couvre la France seulement. Ailleurs, installez Météo libre (Open-Meteo,
          sans jeton) depuis{' '}
          <a className="font-medium text-primary underline underline-offset-4" href="#catalogue">
            Installer des modules
          </a>
          .
        </p>
      )}
      {required.map((secret) => (
        <ModuleSecret
          key={secret.env + String(secret.configured)}
          secret={secret}
          run={run}
          onChanged={onChanged}
        />
      ))}
      {siblings.map((instance) => (
        <InstanceRow
          key={instance.id}
          hidden={!instances.includes(instance)}
          definition={definition}
          instance={instance}
          siblings={siblings}
          profiles={profiles}
          run={run}
          onChanged={onChanged}
        />
      ))}
      {adding ? (
        <>
          {adding.profileId !== defaultProfileId && (
            <p className="text-sm text-muted-foreground" role="status">
              Le filtre a changé. Vérifiez le propriétaire dans les options de la source.
            </p>
          )}
          <InstanceForm
            defaultProfileId={adding.profileId}
            definition={definition}
            siblings={siblings}
            profiles={profiles}
            run={run}
            onDone={async () => {
              setAdding(null);
              await onChanged();
            }}
            onCancel={() => setAdding(null)}
          />
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={missingRequired.length > 0}
            aria-describedby={missingRequired.length > 0 ? blockedId : undefined}
            onClick={() => setAdding({ profileId: defaultProfileId })}
          >
            <Plus />
            Ajouter une source
          </Button>
          {missingRequired.length > 0 && (
            <span id={blockedId} className="text-xs text-muted-foreground">
              {missingRequired.length > 1
                ? 'Ajoutez les jetons requis pour continuer.'
                : 'Ajoutez le jeton pour continuer.'}
            </span>
          )}
        </div>
      )}
      {otherSecrets.length > 0 && (
        <Fold summary="Accès facultatifs" variant="inline">
          {otherSecrets.map((secret) => (
            <ModuleSecret
              key={secret.env + String(secret.configured)}
              secret={secret}
              run={run}
              onChanged={onChanged}
            />
          ))}
        </Fold>
      )}
    </ModulePanel>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** « d’un jeton », « d’une clé », « de deux jetons » : élision devant une voyelle. */
function elide(label: string): string {
  return /^[aeéèêiîoôuyh]/iu.test(label) ? 'd’' + label : 'de ' + label;
}

/** Un jeton reste gérable dans le module après le premier enregistrement. */
function ModuleSecret({
  secret,
  run,
  onChanged,
}: {
  secret: AddonSecretView;
  run: RunAction;
  onChanged: () => Promise<void>;
}) {
  const label = secret.label.replace(/^(un|une)\s+/u, '');
  const field = {
    ...secret,
    group: 'modules' as const,
    label: label.charAt(0).toUpperCase() + label.slice(1),
    usedBy: '',
    source: secret.source ?? null,
    hint: secret.hint ?? null,
  };
  if (secret.configured) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
        <div className="min-w-0 flex-1 basis-48">
          <h4 className="flex items-center gap-2 text-sm font-medium">
            <KeyRound className="size-4 shrink-0 text-primary" aria-hidden="true" />
            {field.label}
          </h4>
          {secret.perSource && (
            <p className="mt-1 text-xs text-muted-foreground">
              Un jeton propre à une source reste prioritaire.
            </p>
          )}
        </div>
        <SecretField secret={field} run={run} onChanged={() => void onChanged()} />
      </div>
    );
  }
  return (
    <Alert role="note">
      <KeyRound aria-hidden="true" />
      <AlertDescription className="gap-2 text-foreground">
        <p>
          {secret.perSource
            ? `Vous pouvez définir ${secret.label} pour toutes les sources. Un jeton propre à une source reste prioritaire.`
            : secret.optional
              ? `Ce module fonctionne aussi sans ${label}.`
              : `Ce module a besoin ${elide(secret.label)}${secret.note ? ' (' + secret.note + ')' : ''}. Le jeton est utilisable dès l’enregistrement.`}
          {(secret.optional || secret.perSource) && secret.note && ' ' + secret.note}
        </p>
        <SecretField inline secret={field} run={run} onChanged={() => void onChanged()} />
        {secret.url && (
          <a
            className="text-sm font-medium text-primary underline underline-offset-4"
            href={secret.url}
            target="_blank"
            rel="noreferrer"
          >
            S’inscrire sur {hostOf(secret.url)}
            <ExternalLink className="ml-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
          </a>
        )}
      </AlertDescription>
    </Alert>
  );
}

function InstanceRow({
  hidden,
  definition,
  instance,
  siblings,
  profiles,
  run,
  onChanged,
}: {
  hidden: boolean;
  definition: AddonDefinitionView;
  instance: AddonInstanceView;
  siblings: AddonInstanceView[];
  profiles: Profile[];
  run: RunAction;
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [updating, setUpdating] = useState(false);
  const busy = testing || updating;

  async function changeDisplay(displayEnabled: boolean) {
    setUpdating(true);
    try {
      const ok = await run(
        displayEnabled ? 'Affichage permanent activé.' : 'Affichage permanent arrêté.',
        () => api.updateAddonInstance(instance.id, { displayEnabled }),
        { key: 'display-' + instance.id, payload: displayEnabled },
      );
      if (ok) await onChanged();
    } finally {
      setUpdating(false);
    }
  }
  const [testNote, setTestNote] = useState<{ text: string; failed: boolean } | null>(null);
  // Aperçu calculé par le serveur à partir de la carte du module (« 20 vélos · Gare »).
  const summary = instance.preview ?? null;
  const spoken = spokenPhrase(definition.display?.spoken, instance.ref, instance.label);

  async function test() {
    setTesting(true);
    setTestNote(null);
    try {
      const result = await api.testAddonInstance(instance.id);
      setTestNote(
        result.error
          ? { text: `Échec. ${describeError(result.error)}`, failed: true }
          : {
              text: `Réponse ${snapshotStatusLabel(result.snapshot.status)} · ${formatWhen(result.snapshot.fetchedAt)}`,
              failed: false,
            },
      );
      await onChanged();
    } catch (failure) {
      setTestNote({ text: errorMessage(failure), failed: true });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div hidden={hidden} className="space-y-3 rounded-lg border p-4">
      <div className="admin-module-source">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm font-medium">{instance.label}</strong>
            <Badge variant="outline">{ownerLabel(instance.profileId, profiles)}</Badge>
            {definition.ambient && instance.enabled && instance.displayEnabled && (
              <Badge variant="secondary">Affichage permanent</Badge>
            )}
            {!instance.enabled && <Badge variant="outline">Désactivée</Badge>}
          </div>
          <p
            className={
              'mt-2 text-xs ' +
              (sourceNeedsFix(instance) ? 'text-destructive' : 'text-muted-foreground')
            }
          >
            {sourceStatusLine(instance, summary)}
          </p>
          {instance.enabled && spoken && !editing && (
            <p className="mt-1 text-xs text-muted-foreground">
              Dites : <span className="text-foreground">« {spoken} »</span>
            </p>
          )}
        </div>
        {!editing && !deleting && (
          <div className="admin-module-source-actions">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              aria-label={
                testing
                  ? `Test de la source ${instance.label} en cours`
                  : `Tester la source ${instance.label}`
              }
              onClick={() => void test()}
            >
              <FlaskConical className={testing ? 'animate-pulse' : undefined} />
              {testing ? 'Test…' : 'Tester'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              aria-label={`Configurer la source ${instance.label}`}
              onClick={() => {
                setTestNote(null);
                setEditing(true);
              }}
            >
              <Settings2 />
              Configurer
            </Button>
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={busy}
              title="Supprimer la source"
              size="sm"
              aria-label={`Supprimer la source ${instance.label}`}
              onClick={() => setDeleting(true)}
            >
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
      {definition.ambient && instance.enabled && !editing && !deleting && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
          <Switch
            checked={instance.displayEnabled}
            disabled={busy}
            aria-label={`Affichage permanent de ${instance.label}`}
            onCheckedChange={(checked) => void changeDisplay(checked)}
          />
          {instance.profileId
            ? 'Sur le miroir quand cette personne est reconnue'
            : 'Sur le miroir avec les informations du foyer'}
        </label>
      )}
      {testNote && (
        <p
          className={'text-xs ' + (testNote.failed ? 'text-destructive' : 'text-muted-foreground')}
          role="status"
        >
          {testNote.text}
        </p>
      )}
      {deleting && (
        <ConfirmAction
          message={`Supprimer « ${instance.label} » ? Le dernier relevé sera effacé.`}
          onCancel={() => setDeleting(false)}
          onConfirm={() => {
            void run('Source supprimée.', () => api.deleteAddonInstance(instance.id)).then(
              (done) => {
                setDeleting(false);
                if (done) void onChanged();
              },
            );
          }}
        />
      )}
      {editing && (
        <InstanceForm
          definition={definition}
          profiles={profiles}
          instance={instance}
          siblings={siblings}
          run={run}
          onDone={async () => {
            setEditing(false);
            await onChanged();
          }}
          onCancel={() => setEditing(false)}
        />
      )}
    </div>
  );
}
