import { Monitor, Plus, RefreshCw, Star } from 'lucide-react';
import type { Profile } from '../../../shared/types';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { SearchInput } from './shared';
import { plural } from './format';

const views = [
  { id: 'all', name: 'Tous' },
  { id: 'favorites', name: 'Favoris', icon: Star },
  { id: 'sources', name: 'Avec sources' },
  { id: 'permanent', name: 'Sur le miroir', icon: Monitor },
] as const;

export interface ModuleFilters {
  owner: string;
  search: string;
  view: (typeof views)[number]['id'];
}

export const initialFilters: ModuleFilters = { owner: 'all', search: '', view: 'all' };

export function ModuleToolbar({
  profiles,
  filters,
  onChange,
  count,
  loading,
  reload,
}: {
  profiles: Profile[];
  filters: ModuleFilters;
  onChange: (filters: ModuleFilters) => void;
  count: number;
  loading: boolean;
  reload: () => Promise<void>;
}) {
  const { owner, search, view } = filters;
  return (
    <div className="space-y-3">
      <div className="admin-module-tools">
        <div className="min-w-0 space-y-2">
          <Label htmlFor="module-search">Rechercher un module ou une source</Label>
          <SearchInput
            id="module-search"
            value={search}
            onChange={(event) => onChange({ ...filters, search: event.target.value })}
            placeholder="Heure, météo, arrêt de bus…"
          />
        </div>
        {profiles.length > 0 && (
          <div className="min-w-0 space-y-2" data-person-picker="">
            <Label htmlFor="module-owner">Sources de</Label>
            <NativeSelect
              id="module-owner"
              wrapperClassName="w-full"
              value={owner}
              onChange={(event) => onChange({ ...filters, owner: event.target.value })}
            >
              <NativeSelectOption value="all">Tout le monde</NativeSelectOption>
              <NativeSelectOption value="household">Le foyer</NativeSelectOption>
              {profiles.map((profile) => (
                <NativeSelectOption key={profile.id} value={profile.id}>
                  {profile.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        )}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            aria-label="Actualiser les sources"
            title="Actualiser les sources"
            disabled={loading}
            onClick={() => void reload()}
          >
            <RefreshCw className={loading ? 'animate-spin' : undefined} />
          </Button>
          <Button asChild variant="outline">
            <a href="#catalogue">
              <Plus />
              Installer
            </a>
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Afficher les modules" className="admin-module-views">
          {views.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={view === item.id}
              onClick={() => onChange({ ...filters, view: item.id })}
            >
              {'icon' in item && <item.icon className="size-3.5" aria-hidden="true" />}
              {item.name}
            </button>
          ))}
        </div>
        <span className="admin-module-count text-xs text-muted-foreground" role="status">
          {plural(count, 'module')}
        </span>
      </div>
      {(owner !== 'all' || view === 'permanent' || view === 'favorites') && (
        <p className="text-sm text-muted-foreground">
          {owner !== 'all' &&
            'Le choix de la personne filtre les sources. Les réglages communs restent partagés. '}
          {view === 'permanent' &&
            'Les sources du foyer s’affichent dès qu’une présence est détectée. Celles d’une personne apparaissent quand elle est reconnue.'}
          {view === 'favorites' &&
            count > 0 &&
            'À la prochaine ouverture, vos favoris apparaîtront en tête de leur groupe sur cet appareil.'}
        </p>
      )}
    </div>
  );
}
