import { useState } from 'react';
import { playerOutput, type PlayerContext, type PlayerMirrorState } from '../../shared/player';
import { stopPlayer } from '../audio/player';

/** État lisible de ce qui joue : en direct, baissé, en pause pendant une conversation. */
export function nowPlayingState(player: PlayerMirrorState, context: PlayerContext): string {
  // Sur une enceinte : la pièce, l’enceinte gère elle-même son son.
  if (player.room) {
    const room = player.room.charAt(0).toUpperCase() + player.room.slice(1);
    return player.status === 'loading' ? `${room} · connexion…` : room;
  }
  if (player.status === 'loading') return 'Connexion…';
  const { paused, gain } = playerOutput(player.kind, player.volume, context);
  if (paused) return 'En pause';
  if (gain === 0) return 'Son coupé';
  if (context.conversation) return 'Son baissé';
  return player.kind === 'live' ? 'En direct' : 'Lecture';
}

/**
 * Ce qui joue sur le miroir, avec la typographie des informations permanentes : logo relayé
 * par le serveur, titre, précision (ou titre en cours lu dans le flux) et un bouton pour
 * arrêter.
 */
export function NowPlaying({
  player,
  context,
  nowTitle = null,
}: {
  player: PlayerMirrorState | null;
  context: PlayerContext;
  /** Titre en cours lu dans le flux (ID3 d'un flux HLS) : remplace la précision du module. */
  nowTitle?: string | null;
}) {
  const [brokenImage, setBrokenImage] = useState<string | null>(null);
  if (!player) return null;
  const image = player.image && brokenImage !== player.id;
  return (
    <aside className="mirror-ambient mirror-player" aria-label="En cours de lecture">
      <section className="ambient-module mirror-player-module" data-layout="metric">
        {image && (
          <img
            className="mirror-player-logo"
            src={`/api/player/${encodeURIComponent(player.id)}/image`}
            alt=""
            onError={() => setBrokenImage(player.id)}
          />
        )}
        <div className="mirror-player-text">
          <h2 className="ambient-heading">{nowPlayingState(player, context)}</h2>
          <p className="ambient-value mirror-player-title">{player.title}</p>
          {(nowTitle ?? player.subtitle) && (
            <p className="ambient-subtitle">{nowTitle ?? player.subtitle}</p>
          )}
        </div>
        <button
          type="button"
          className="mirror-player-stop"
          onClick={() => void stopPlayer()}
          aria-label={`Arrêter ${player.title}`}
        >
          Arrêter
        </button>
      </section>
    </aside>
  );
}
