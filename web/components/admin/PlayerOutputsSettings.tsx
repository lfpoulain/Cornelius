import { useCallback, useState } from 'react';
import {
  PLAYER_ROOM_MAX_LENGTH,
  playerOutputsProblem,
  type PlayerOutputSettings,
  type PlayerOutputsView,
} from '../../../shared/player-outputs';
import { api } from '../../api';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { LoadError, SaveBar } from './shared';
import type { RunAction } from './types';
import { useAdminResource } from './useAdminResource';

/** Brouillon : la sortie par défaut suit l’enceinte, même pendant que sa pièce change de nom. */
interface Draft {
  outputs: PlayerOutputSettings['outputs'];
  defaultId: string | null;
}

/** Réglage enregistré, sans les enceintes décochées depuis : le serveur les refuserait. */
function savedDraft(view: PlayerOutputsView): Draft {
  const ticked = new Set(view.available.map((entity) => entity.id));
  const outputs = view.outputs.filter((output) => ticked.has(output.entityId));
  return {
    outputs,
    defaultId: outputs.find((output) => output.room === view.defaultRoom)?.entityId ?? null,
  };
}

function settingsOf({ outputs, defaultId }: Draft): PlayerOutputSettings {
  return {
    outputs,
    defaultRoom: outputs.find((output) => output.entityId === defaultId)?.room ?? null,
  };
}

/**
 * Home Assistant → Enceintes du lecteur : la radio ou le podcast d’un module peut jouer sur une
 * enceinte cochée dans la sélection (Sonos, Google Cast…), nommée par sa pièce.
 */
export function PlayerOutputsSettings({
  run,
  revision,
  enabled,
}: {
  run: RunAction;
  /** Change à chaque enregistrement dans Home Assistant : les enceintes cochées sont relues. */
  revision: number;
  /** Cornelius est autorisé à utiliser la sélection. */
  enabled: boolean;
}) {
  const load = useCallback(() => api.playerOutputs(), [revision]);
  const resource = useAdminResource<PlayerOutputsView>(load);
  const view = resource.data;
  const [edited, setEdited] = useState<Draft | null>(null);
  if (!view)
    return resource.error ? (
      <LoadError error={resource.error} loading={resource.loading} onRetry={resource.reload} />
    ) : null;
  if (!view.available.length)
    return (
      <section className="space-y-1 rounded-md border p-4">
        <Label>Enceintes du lecteur</Label>
        <p className="text-xs text-muted-foreground">
          {enabled
            ? 'Cochez une enceinte (`media_player`) dans la sélection ci-dessus pour y faire jouer la radio ou les podcasts des modules. Sans enceinte, le miroir joue.'
            : 'Activez d’abord « Autoriser Cornelius à utiliser la sélection », puis cochez une enceinte. En attendant, le miroir joue.'}
        </p>
      </section>
    );
  const saved = savedDraft(view);
  const draft = edited ?? saved;
  const roomOf = (id: string) => draft.outputs.find((output) => output.entityId === id)?.room;
  const setRoom = (id: string, room: string | null) => {
    const known = roomOf(id) !== undefined;
    setEdited({
      outputs:
        room === null
          ? draft.outputs.filter((output) => output.entityId !== id)
          : known
            ? draft.outputs.map((output) => (output.entityId === id ? { ...output, room } : output))
            : [...draft.outputs, { entityId: id, room }],
      defaultId: room === null && draft.defaultId === id ? null : draft.defaultId,
    });
  };
  const settings = settingsOf(draft);
  const dirty = JSON.stringify(settings) !== JSON.stringify(settingsOf(saved));
  return (
    <section className="space-y-3 rounded-md border p-4" aria-labelledby="player-outputs-title">
      <div className="space-y-1">
        <Label id="player-outputs-title">Enceintes du lecteur</Label>
        <p className="text-xs text-muted-foreground">
          Donnez une pièce à une enceinte : « mets France Inter dans la cuisine » la fait jouer là.
          L’adresse du flux part alors à Home Assistant, et c’est l’enceinte qui la lit. Un flux HLS
          reste sur le miroir, sauf si le module donne une adresse directe.
        </p>
      </div>
      <ul className="space-y-2">
        {view.available.map((entity) => {
          const room = roomOf(entity.id);
          return (
            <li key={entity.id} className="flex flex-wrap items-center gap-3">
              <label className="flex min-w-48 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={room !== undefined}
                  onChange={(event) => setRoom(entity.id, event.target.checked ? '' : null)}
                />
                {entity.name}
              </label>
              {room !== undefined && (
                <Input
                  aria-label={`Pièce de ${entity.name}`}
                  placeholder="cuisine"
                  maxLength={PLAYER_ROOM_MAX_LENGTH}
                  className="w-48"
                  value={room}
                  onChange={(event) => setRoom(entity.id, event.target.value)}
                />
              )}
            </li>
          );
        })}
      </ul>
      <div className="space-y-1">
        <Label htmlFor="player-default-room">Sans pièce précisée, jouer sur</Label>
        <NativeSelect
          id="player-default-room"
          value={draft.defaultId ?? ''}
          onChange={(event) => setEdited({ ...draft, defaultId: event.target.value || null })}
        >
          <NativeSelectOption value="">Le miroir</NativeSelectOption>
          {draft.outputs.map((output) => (
            <NativeSelectOption key={output.entityId} value={output.entityId}>
              {output.room.trim() || '…'}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <SaveBar
        label="Enceintes du lecteur"
        count={dirty ? 1 : 0}
        error={playerOutputsProblem(settings)}
        onCancel={() => setEdited(null)}
        onSave={() =>
          void run('Enceintes du lecteur enregistrées.', async () => {
            resource.replace(await api.setPlayerOutputs(settings));
            setEdited(null);
          })
        }
      />
    </section>
  );
}
