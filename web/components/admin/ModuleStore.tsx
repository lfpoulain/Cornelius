import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Download,
  ExternalLink,
  FolderGit2,
  PackageCheck,
  RefreshCw,
  RotateCw,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { addonIcons, type AddonIcon } from '../../../shared/addons';
import type {
  ModuleStoreView,
  StoreModuleView,
  StoreRepositoryView,
} from '../../../shared/module-store';
import { api, errorMessage } from '../../api';
import type { RunAction } from './types';
import { addonIcon } from './addon-icons';
import { formatWhen, matchesSearch, plural } from './format';
import { useAdminResource } from './useAdminResource';
import {
  CollapsibleSection,
  ConfirmAction,
  Fold,
  LoadError,
  LoadingCard,
  SearchInput,
} from './shared';
import { Alert, AlertDescription } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';

const shortCommit = (commit: string | null) => (commit ? commit.slice(0, 7) : '—');

function iconOf(name: string | null) {
  return addonIcon(
    name && (addonIcons as readonly string[]).includes(name) ? (name as AddonIcon) : undefined,
  );
}

type Filter = 'all' | 'available' | 'installed' | 'blocked' | 'local';

function installable(module: StoreModuleView) {
  return !module.installed && module.compatible && !module.problem;
}

function matchesFilter(module: StoreModuleView, filter: Filter) {
  switch (filter) {
    case 'all':
      return true;
    case 'available':
      return installable(module);
    case 'installed':
      return module.installed;
    case 'blocked':
      return !!module.problem || !module.compatible;
    case 'local':
      return false;
  }
}

/**
 * Catalogue de modules : les dépôts (l'officiel et ceux ajoutés), les modules de chacun à
 * installer ou désinstaller, et leurs mises à jour. Tout prend effet au redémarrage.
 */
export function ModuleStore({ run }: { run: RunAction }) {
  const load = useCallback(() => api.moduleStore(), []);
  const resource = useAdminResource<ModuleStoreView>(load);
  const { data: current, error, loading, reload, replace } = resource;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);

  // Premier passage : un dépôt jamais lu (l'officiel, à l'installation) est téléchargé.
  const firstRead = useRef(false);
  useEffect(() => {
    if (!current || firstRead.current) return;
    firstRead.current = true;
    if (!current.autoCheck) return;
    const unread = current.repositories.filter((repository) => !repository.commit);
    if (unread.length === 0) return;
    void (async () => {
      setChecking(true);
      for (const repository of unread) {
        try {
          replace(await api.checkModuleRepository(repository.id));
        } catch (failure) {
          setCheckError(errorMessage(failure));
        }
      }
      setChecking(false);
    })();
  }, [current, replace]);

  /** Action du catalogue : la réponse est le nouvel état. */
  const act = (label: string, task: () => Promise<ModuleStoreView>) =>
    run(label, async () => replace(await task()));

  // Une vérification peut réussir en HTTP mais signaler un dépôt inaccessible dans sa réponse.
  const check = (id?: string) =>
    run(
      'Vérification terminée.',
      async () => {
        setChecking(true);
        setCheckError(null);
        try {
          const next = await (id ? api.checkModuleRepository(id) : api.checkModuleRepositories());
          replace(next);
          if (next.repositories.some((repo) => (!id || repo.id === id) && repo.error))
            throw new Error('Un dépôt n’a pas pu être vérifié. Consultez le message du dépôt.');
        } finally {
          setChecking(false);
        }
      },
      { apart: true },
    );

  if (error && !current) return <LoadError error={error} loading={loading} onRetry={reload} />;
  if (!current) return <LoadingCard label="Lecture du catalogue de modules…" />;
  if (!current.available)
    return (
      <Alert role="note">
        <AlertDescription>
          Le catalogue est fermé sur ce serveur (aucun dossier de modules installés).
        </AlertDescription>
      </Alert>
    );

  const reset = () => {
    setQuery('');
    setFilter('all');
  };
  const filtered = !!query.trim() || filter !== 'all';
  const repositories = current.repositories.map((repository) => ({
    repository,
    visible: repository.modules.filter(
      (module) =>
        matchesFilter(module, filter) &&
        matchesSearch(query, module.name, module.description, module.id, repository.name),
    ),
  }));
  const local = current.local;
  const localModules =
    local?.modules.filter(
      (module) =>
        (filter === 'all' || filter === 'local') &&
        matchesSearch(query, module.name, module.id, 'Dossier local'),
    ) ?? [];
  const count = repositories.reduce((sum, item) => sum + item.visible.length, localModules.length);
  const hasModules =
    !!local?.modules.length || repositories.some(({ repository }) => repository.modules.length);

  return (
    <div className="space-y-5">
      {current.pendingRestart && <RestartNotice run={run} />}
      <p className="text-sm text-muted-foreground">
        Choisissez un module, redémarrez Cornelius puis configurez-le dans <strong>Modules</strong>.
        Une désinstallation conserve vos sources.
      </p>
      {(hasModules || filtered) && (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="grid gap-2">
            <Label htmlFor="store-search">Rechercher dans le catalogue</Label>
            <SearchInput
              id="store-search"
              placeholder="Météo, radio, vélos…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="store-filter">Afficher</Label>
            <NativeSelect
              id="store-filter"
              wrapperClassName="w-full"
              value={filter}
              onChange={(event) => setFilter(event.target.value as Filter)}
            >
              <NativeSelectOption value="all">Tous les modules</NativeSelectOption>
              <NativeSelectOption value="available">À installer</NativeSelectOption>
              <NativeSelectOption value="installed">Installés</NativeSelectOption>
              <NativeSelectOption value="blocked">Indisponibles</NativeSelectOption>
              {!!local?.modules.length && (
                <NativeSelectOption value="local">Dossier local</NativeSelectOption>
              )}
            </NativeSelect>
          </div>
        </div>
      )}
      {(hasModules || filtered || checking || repositories.length > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground" role="status">
              {checking
                ? 'Vérification des dépôts…'
                : filtered && !count
                  ? 'Aucun module ne correspond à ces critères.'
                  : plural(count, 'module')}
            </span>
            {filtered && (
              <Button variant="link" size="sm" onClick={reset}>
                Tout afficher
              </Button>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={checking || loading}
            onClick={() => void check()}
          >
            <RefreshCw className={checking ? 'animate-spin' : undefined} aria-hidden="true" />
            Rechercher des mises à jour
          </Button>
        </div>
      )}
      {checkError && (
        <Alert variant="destructive">
          <AlertDescription>{checkError}</AlertDescription>
        </Alert>
      )}
      <fieldset className="min-w-0 space-y-5" disabled={checking} aria-label="Dépôts de modules">
        {repositories.map(({ repository, visible }) =>
          filtered &&
          !visible.length &&
          repository.commit &&
          !repository.update &&
          !repository.error ? null : (
            <RepositoryCard
              key={repository.id}
              repository={repository}
              visible={visible}
              coreVersion={current.coreVersion}
              check={() => void check(repository.id)}
              act={act}
            />
          ),
        )}
        {local && localModules.length > 0 && (
          <LocalFolderCard local={{ ...local, modules: localModules }} />
        )}
        <AddRepositoryCard act={act} onAdded={reset} />
      </fieldset>
    </div>
  );
}

function RestartNotice({ run }: { run: RunAction }) {
  const [confirming, setConfirming] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Alert role="status">
      <RotateCw aria-hidden="true" />
      <AlertDescription className="gap-3 text-foreground">
        <p>Des changements de modules attendent un redémarrage de Cornelius pour s’appliquer.</p>
        {confirming ? (
          <ConfirmAction
            message="Redémarrer maintenant ? Une conversation en cours sera coupée."
            confirmLabel="Redémarrer"
            returnFocusTo={trigger}
            onCancel={() => setConfirming(false)}
            onConfirm={() => {
              setConfirming(false);
              void run('Redémarrage du serveur…', () => api.restartServer());
            }}
          />
        ) : (
          <div>
            <Button ref={trigger} size="sm" onClick={() => setConfirming(true)}>
              <RotateCw aria-hidden="true" />
              Redémarrer Cornelius
            </Button>
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}

type Act = (label: string, task: () => Promise<ModuleStoreView>) => Promise<boolean>;

function RepositoryCard({
  repository,
  visible,
  coreVersion,
  check,
  act,
}: {
  repository: StoreRepositoryView;
  visible: StoreModuleView[];
  coreVersion: string;
  check: () => void;
  act: Act;
}) {
  const [removing, setRemoving] = useState(false);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  // Retirer ou mettre à jour un dépôt concerne aussi les modules masqués par la recherche.
  const installed = repository.modules.filter((module) => module.installed);
  const titleId = `repository-${repository.id}`;
  const verify = (
    <Button
      variant={repository.commit ? 'outline' : 'default'}
      size="sm"
      onClick={check}
      aria-describedby={titleId}
    >
      <RefreshCw aria-hidden="true" />
      {repository.commit ? 'Vérifier ce dépôt' : 'Afficher les modules disponibles'}
    </Button>
  );
  return (
    <Card aria-labelledby={titleId}>
      <CardHeader>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <CardTitle id={titleId} className="flex min-w-0 flex-wrap items-center gap-2">
            <FolderGit2 className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{repository.name}</span>
            <Badge variant={repository.official ? 'secondary' : 'outline'}>
              {repository.official ? 'Dépôt officiel' : 'Dépôt ajouté'}
            </Badge>
          </CardTitle>
          {repository.commit && verify}
        </div>
        {repository.commit && (
          <CardDescription>
            {plural(repository.modules.length, 'module')} · {plural(installed.length, 'installé')}
            {repository.checkedAt !== null && ` · Vérifié le ${formatWhen(repository.checkedAt)}`}
          </CardDescription>
        )}
        <Fold
          summary="Détails du dépôt"
          variant="inline"
          className="min-w-0 text-sm"
          contentClassName="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground"
        >
          <a
            className="inline-flex min-w-0 items-center gap-1 underline-offset-2 hover:underline"
            href={repository.url}
            target="_blank"
            rel="noreferrer"
          >
            <span className="min-w-0 break-all">{repository.url.replace(/^https:\/\//u, '')}</span>
            <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
          </a>
          <span className="break-all">Branche {repository.branch ?? 'par défaut'}</span>
          {repository.commit && <span>Commit {shortCommit(repository.commit)}</span>}
        </Fold>
      </CardHeader>
      <CardContent className="space-y-4">
        {repository.error && (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden="true" />
            <AlertDescription className="min-w-0 [overflow-wrap:anywhere]">
              {repository.error}
            </AlertDescription>
          </Alert>
        )}
        {repository.update && (
          <Alert role="status">
            <Download aria-hidden="true" />
            <AlertDescription className="gap-2 text-foreground">
              <p>
                Mise à jour prête pour tout le dépôt ({shortCommit(repository.update.commit)}).{' '}
                {[
                  repository.update.changed > 0 &&
                    plural(repository.update.changed, 'module modifié', 'modules modifiés'),
                  repository.update.added > 0 &&
                    plural(repository.update.added, 'nouveau module', 'nouveaux modules'),
                ]
                  .filter(Boolean)
                  .join(', ') || 'Corrections sans changement de version'}
                .
              </p>
              <div>
                <Button
                  size="sm"
                  onClick={() =>
                    void act('Mise à jour du dépôt appliquée.', () =>
                      api.updateModuleRepository(repository.id),
                    )
                  }
                >
                  <Download aria-hidden="true" />
                  Mettre à jour le dépôt
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}
        {!repository.commit && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Vérifiez ce dépôt pour télécharger la liste des modules. Rien ne sera installé.
            </p>
            {verify}
          </div>
        )}
        {repository.commit && !repository.modules.length && (
          <p className="text-sm text-muted-foreground">Aucun module trouvé dans ce dépôt.</p>
        )}
        {visible.length > 0 && (
          <ul className="divide-y" aria-label={`Modules de ${repository.name}`}>
            {visible.map((module) => (
              <ModuleRow
                key={module.id}
                module={module}
                repositoryId={repository.id}
                coreVersion={coreVersion}
                act={act}
              />
            ))}
          </ul>
        )}
        {!repository.official &&
          (removing ? (
            <ConfirmAction
              message={
                installed.length > 0
                  ? `Retirer ce dépôt désinstalle ${plural(installed.length, 'module')} (${installed
                      .map((module) => module.name)
                      .join(', ')}). Continuer ?`
                  : 'Retirer ce dépôt de la liste ?'
              }
              confirmLabel="Retirer"
              returnFocusTo={removeTrigger}
              onCancel={() => setRemoving(false)}
              onConfirm={() => {
                setRemoving(false);
                void act('Dépôt retiré.', () => api.removeModuleRepository(repository.id));
              }}
            />
          ) : (
            <Button
              ref={removeTrigger}
              variant="danger-outline"
              size="sm"
              onClick={() => setRemoving(true)}
            >
              <Trash2 aria-hidden="true" />
              Retirer le dépôt
            </Button>
          ))}
      </CardContent>
    </Card>
  );
}

function moduleState(module: StoreModuleView): string | null {
  if (!module.installed && module.loaded) return 'Retiré au redémarrage';
  if (module.problem || !module.compatible) return module.installed ? 'Non chargé' : 'Indisponible';
  if (module.installed && !module.loaded) return 'Actif après redémarrage';
  if (module.loadedVersion)
    return `${module.loadedVersion} en service, ${module.version ?? 'nouvelle version'} au redémarrage`;
  return null;
}

function ModuleRow({
  module,
  repositoryId,
  coreVersion,
  act,
}: {
  module: StoreModuleView;
  repositoryId: string;
  coreVersion: string;
  act: Act;
}) {
  const [confirming, setConfirming] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const Icon = iconOf(module.icon);
  const state = moduleState(module);
  const problem =
    module.problem || (!module.compatible && `Version incompatible avec Cornelius ${coreVersion}.`);
  const problemId = `store-${repositoryId}-${module.id}-problem`;
  return (
    <li className="grid min-w-0 gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="flex min-w-0 gap-3">
        <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="font-medium">{module.name}</h3>
            {state ? (
              <Badge
                className="max-w-full whitespace-normal"
                variant={problem ? 'destructive' : 'outline'}
              >
                {state}
              </Badge>
            ) : module.installed ? (
              <Badge variant="secondary">
                <PackageCheck aria-hidden="true" />
                Installé
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">{module.description}</p>
          {(module.nextVersion || (module.version && !module.loadedVersion)) && (
            <p className="text-xs text-muted-foreground">
              {module.version && `Version ${module.version}`}
              {module.version && module.nextVersion && ' · '}
              {module.nextVersion && `Mise à jour vers ${module.nextVersion}`}
            </p>
          )}
          {problem && (
            <p id={problemId} className="text-sm text-destructive">
              {problem}
            </p>
          )}
        </div>
      </div>
      <div className={confirming ? 'min-w-0 sm:col-span-2' : 'flex justify-end'}>
        {module.installed ? (
          confirming ? (
            <ConfirmAction
              message={`Désinstaller « ${module.name} » ? Ses sources sont gardées.`}
              confirmLabel="Désinstaller"
              returnFocusTo={trigger}
              onCancel={() => setConfirming(false)}
              onConfirm={() => {
                setConfirming(false);
                void act(`${module.name} désinstallé.`, () => api.uninstallModule(module.id));
              }}
            />
          ) : (
            <Button
              ref={trigger}
              variant="danger-outline"
              size="sm"
              aria-label={`Désinstaller ${module.name}`}
              onClick={() => setConfirming(true)}
            >
              <Trash2 aria-hidden="true" />
              Désinstaller
            </Button>
          )
        ) : (
          <Button
            size="sm"
            disabled={!installable(module)}
            aria-label={`Installer ${module.name}`}
            aria-describedby={problem ? problemId : undefined}
            onClick={() =>
              void act(`${module.name} installé.`, () => api.installModule(repositoryId, module.id))
            }
          >
            <Download aria-hidden="true" />
            Installer
          </Button>
        )}
      </div>
    </li>
  );
}

function LocalFolderCard({ local }: { local: NonNullable<ModuleStoreView['local']> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FolderGit2 className="size-4" aria-hidden="true" />
          Dossier local
        </CardTitle>
        <CardDescription>
          Ces modules se mettent à jour avec Git dans{' '}
          <code className="break-all">{local.directory}</code>. Une installation depuis le catalogue
          remplace la copie locale du même identifiant.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1 text-sm [overflow-wrap:anywhere]">
          {local.modules.map((module) => (
            <li key={module.id}>
              {module.name}{' '}
              <span className="text-muted-foreground">
                {module.version}
                {module.overridden && ' · remplacé par la version installée au redémarrage'}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function AddRepositoryCard({ act, onAdded }: { act: Act; onAdded: () => void }) {
  const [url, setUrl] = useState('');
  const [branch, setBranch] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await act('Dépôt ajouté.', () =>
      api.addModuleRepository(url.trim(), branch.trim() || null),
    );
    if (ok) {
      setUrl('');
      setBranch('');
      onAdded();
    }
  };
  return (
    <CollapsibleSection
      title="Ajouter un dépôt"
      icon={FolderGit2}
      defaultOpen={false}
      description="Pour installer des modules depuis un autre dépôt public."
    >
      <p className="text-sm text-muted-foreground">
        Indiquez l’adresse HTTPS d’un dépôt public (GitHub, GitLab, Gitea, Forgejo, Codeberg).
        Prévoyez un dossier par module avec son fichier <code>index.ts</code>.
      </p>
      <Alert role="note">
        <TriangleAlert aria-hidden="true" />
        <AlertDescription className="text-foreground">
          Un module a les mêmes droits que Cornelius. Il peut lire vos réglages et vos clés.
          N’installez que des modules dont vous connaissez l’auteur.
        </AlertDescription>
      </Alert>
      <form
        className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end"
        onSubmit={(event) => void submit(event)}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="module-repository-url">Adresse du dépôt</Label>
          <Input
            id="module-repository-url"
            type="url"
            inputMode="url"
            placeholder="https://github.com/nom/mes-modules"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="module-repository-branch">Branche (facultatif)</Label>
          <Input
            id="module-repository-branch"
            placeholder="par défaut"
            value={branch}
            onChange={(event) => setBranch(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={!url.trim().startsWith('https://')}>
          Ajouter
        </Button>
      </form>
    </CollapsibleSection>
  );
}
