import { useState } from 'react';
import { ListPlus } from 'lucide-react';
import type { HomeAssistantLabels, HomeAssistantView } from '../../../shared/home-assistant';
import {
  HOME_ASSISTANT_QUERY_LIMIT,
  type HomeAssistantSelectionResult,
} from '../../../shared/home-assistant-selection';
import { api, errorMessage } from '../../api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { plural } from './format';

type Proposal = { id: string; name: string; aliases: string; reason: string; checked: boolean };

function names(row: Proposal) {
  return {
    name: row.name.trim(),
    aliases: [
      ...new Set(
        row.aliases
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
      ),
    ],
  };
}

/** L’aperçu reste privé. Seul « Affiner avec l’IA » permet de transmettre les candidates. */
export function HomeAssistantSelection({
  view,
  selected,
  labels,
  apply,
}: {
  view: HomeAssistantView;
  selected: string[];
  labels: HomeAssistantLabels;
  apply: (ids: string[], labels: HomeAssistantLabels) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<HomeAssistantSelectionResult | null>(null);
  const [rows, setRows] = useState<Proposal[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lookup = async (ai = false) => {
    setBusy(true);
    setError('');
    try {
      const result = await api.suggestHomeAssistant({
        query: query.trim(),
        revision: view.revision,
        ...(ai && preview?.provider
          ? { ai: true, provider: preview.provider, previewId: preview.previewId }
          : {}),
      });
      setPreview(ai ? { ...result, provider: null } : result);
      setRows(
        result.suggestions.map(({ id, name, aliases, reason }) => ({
          id,
          name: labels[id]?.name ?? name,
          aliases: (labels[id]?.aliases ?? aliases).join(', '),
          reason,
          checked: false,
        })),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const update = (id: string, patch: Partial<Proposal>) =>
    setRows((old) => old.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const checked = rows.filter((r) => r.checked);
  const nextIds = [...new Set([...selected, ...checked.map((r) => r.id)])];
  const invalid = checked.some((r) => {
    const { name, aliases } = names(r);
    return !name || name.length > 120 || aliases.length > 10 || aliases.some((a) => a.length > 120);
  });
  const commit = () => {
    const next = { ...labels };
    for (const row of checked) {
      const current = view.entities.find((e) => e.id === row.id);
      if (!current) {
        setError('Un appareil a disparu. Relancez la recherche.');
        return;
      }
      const label = names(row);
      if (
        label.name === current.name &&
        label.aliases.join(', ') === (current.aliases ?? []).join(', ')
      )
        delete next[row.id];
      else next[row.id] = label;
    }
    apply(nextIds, next);
    setOpen(false);
    setQuery('');
    setRows([]);
    setPreview(null);
    setError('');
  };
  return (
    <div className="space-y-3">
      <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ListPlus /> {open ? 'Masquer l’assistant' : 'Ajouter avec l’assistant'}
      </Button>
      {open && (
        <section
          aria-label="Assistant de sélection"
          className="space-y-3 rounded-lg border bg-muted/20 p-3"
        >
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (query.trim().length >= 2 && !busy) void lookup();
            }}
          >
            <Label htmlFor="ha-wanted">Quels appareils souhaitez-vous ajouter ?</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="ha-wanted"
                className="min-w-0 flex-auto sm:w-56"
                disabled={busy}
                placeholder="Les sondes de température du salon, le cumulus…"
                value={query}
                maxLength={HOME_ASSISTANT_QUERY_LIMIT}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPreview(null);
                  setRows([]);
                  setError('');
                }}
              />
              <Button type="submit" disabled={busy || query.trim().length < 2}>
                Chercher en local
              </Button>
            </div>
          </form>
          {busy && (
            <p role="status" className="text-sm">
              Recherche en cours…
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {preview && !busy && rows.length === 0 && (
            <p role="status" className="text-sm">
              Aucun appareil trouvé. Essayez le nom de la pièce ou de l’appareil.
            </p>
          )}
          {preview && rows.length > 0 && (
            <>
              <p role="status" className="text-sm">
                {plural(rows.length, 'proposition')} · {nextIds.length} / 100 appareils après ajout
              </p>
              <p className="text-xs text-muted-foreground">
                Cochez les appareils à retenir. Vous pouvez ajuster leurs noms dans Cornelius sans
                renommer les appareils dans Home Assistant.
              </p>
              <div className="max-h-96 space-y-2 overflow-auto">
                {rows.map((row) => (
                  <div key={row.id} className="space-y-2 rounded-md border bg-background p-3">
                    <label className="flex items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        aria-label={'Retenir ' + row.id}
                        checked={row.checked}
                        disabled={busy}
                        onChange={(event) => update(row.id, { checked: event.target.checked })}
                      />
                      <span className="min-w-0 wrap-anywhere">
                        <span className="font-medium">{row.name || row.id}</span>
                        {selected.includes(row.id) && (
                          <span className="ml-2 text-xs">Déjà sélectionné</span>
                        )}
                        <span className="block text-xs text-muted-foreground">
                          {row.id} · {row.reason}
                        </span>
                      </span>
                    </label>
                    {row.checked && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1 text-xs">
                          Nom dans Cornelius
                          <Input
                            value={row.name}
                            maxLength={120}
                            onChange={(e) => update(row.id, { name: e.target.value })}
                          />
                        </label>
                        <label className="space-y-1 text-xs">
                          Autres noms, séparés par des virgules
                          <Input
                            value={row.aliases}
                            maxLength={1210}
                            onChange={(e) => update(row.id, { aliases: e.target.value })}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {nextIds.length > 100 && (
                <p role="alert" className="text-sm text-destructive">
                  Limitez la sélection à 100 appareils.
                </p>
              )}
              {invalid && (
                <p role="alert" className="text-sm text-destructive">
                  Indiquez un nom et jusqu’à 10 autres noms, de 120 caractères chacun au maximum.
                </p>
              )}
              {checked.length > 0 ? (
                <>
                  <Button disabled={busy || invalid || nextIds.length > 100} onClick={commit}>
                    Appliquer au brouillon
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Vérifiez ensuite la sélection et cliquez sur « Enregistrer ».
                  </p>
                </>
              ) : (
                preview.provider &&
                preview.suggestions.some((item) => !item.selected) && (
                  <div className="space-y-2 border-t pt-3">
                    <p id="ha-ai-details" className="text-xs text-muted-foreground">
                      En option, {preview.provider} recevra votre demande et les identifiants, noms
                      et types des appareils proposés qui ne sont pas déjà enregistrés dans la
                      sélection. Leurs états et leurs mesures restent privés.
                    </p>
                    <Button
                      variant="outline"
                      disabled={busy}
                      aria-describedby="ha-ai-details"
                      onClick={() => void lookup(true)}
                    >
                      Affiner avec l’IA
                    </Button>
                  </div>
                )
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
