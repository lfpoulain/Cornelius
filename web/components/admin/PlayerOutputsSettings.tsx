import { useEffect, useState } from 'react';
import {
  PLAYER_ROOM_MAX_LENGTH,
  playerOutputsProblem,
  type PlayerOutputSettings,
  type PlayerOutputsView,
} from '../../../shared/player-outputs';
import { api } from '../../api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import type { RunAction } from './types';

/**
 * Home Assistant → Enceintes du lecteur : la radio ou le podcast d’un module peut jouer sur une
 * enceinte cochée dans la sélection (Sonos, Google Cast…), nommée par sa pièce.
 */
export function PlayerOutputsSettings({ run }: { run: RunAction }) {
  const [view, setView] = useState<PlayerOutputsView | null>(null);
  const [draft, setDraft] = useState<PlayerOutputSettings | null>(null);
  useEffect(() => {
    let cancelled = false;
    void api
      .playerOutputs()
      .then((next) => {
        if (cancelled) return;
        setView(next);
        setDraft({ outputs: next.outputs, defaultRoom: next.defaultRoom });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  if (!view || !draft) return null;
  if (!view.available.length)
    return (
      <section className="space-y-1 rounded-md border p-4">
        <Label>Enceintes du lecteur</Label>
        <p className="text-xs text-muted-foreground">
          Cochez une enceinte (`media_player`) dans la sélection ci-dessus pour y faire jouer la
          radio ou les podcasts des modules. Sans enceinte, le miroir joue.
        </p>
      </section>
    );
  const roomOf = (id: string) => draft.outputs.find((output) => output.entityId === id)?.room;
  const setRoom = (id: string, room: string | null) => {
    const outputs = draft.outputs.filter((output) => output.entityId !== id);
    if (room !== null) outputs.push({ entityId: id, room });
    const defaultRoom =
      draft.defaultRoom && outputs.some((output) => output.room === draft.defaultRoom)
        ? draft.defaultRoom
        : null;
    setDraft({ outputs, defaultRoom });
  };
  const problem = playerOutputsProblem(draft);
  const dirty =
    JSON.stringify(draft) !==
    JSON.stringify({ outputs: view.outputs, defaultRoom: view.defaultRoom });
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
          value={draft.defaultRoom ?? ''}
          onChange={(event) => setDraft({ ...draft, defaultRoom: event.target.value || null })}
        >
          <NativeSelectOption value="">Le miroir</NativeSelectOption>
          {draft.outputs
            .filter((output) => output.room.trim())
            .map((output) => (
              <NativeSelectOption key={output.entityId} value={output.room}>
                {output.room}
              </NativeSelectOption>
            ))}
        </NativeSelect>
      </div>
      {problem && dirty && <p className="text-xs text-destructive">{problem}</p>}
      <Button
        disabled={!dirty || !!problem}
        onClick={() =>
          void run('Enceintes du lecteur enregistrées.', async () => {
            const saved = await api.setPlayerOutputs(draft);
            setView(saved);
            setDraft({ outputs: saved.outputs, defaultRoom: saved.defaultRoom });
          })
        }
      >
        Enregistrer les enceintes
      </Button>
    </section>
  );
}
