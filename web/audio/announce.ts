import { useEffect, useRef, useState } from 'react';
import type { MirrorState } from '../../shared/types';
import { request } from '../api';
import { reportDiagnostic } from '../diagnostics';
import { audioPreferences } from './preferences';

function report(id: string, status: 'ended' | 'error', reason?: string) {
  void request('/api/announce/status', {
    method: 'POST',
    body: JSON.stringify(reason ? { id, status, reason: reason.slice(0, 300) } : { id, status }),
  }).catch(() => {});
}

/**
 * Annonce vocale de Home Assistant : le miroir lit le son préparé par le serveur, dans la
 * sortie choisie pour la voix, puis accuse la fin (ou l’échec). Monté avec le miroir, écran de
 * veille compris. Rend le moment où la lecture a commencé, pour animer l’orbe.
 */
export function useAnnouncement(state: MirrorState | null): { startedAt: number } | null {
  const id = state?.announcement?.id ?? null;
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const reported = useRef<string | null>(null);

  useEffect(() => {
    setStartedAt(null);
    if (!id) return;
    const element = new Audio();
    element.preload = 'auto';
    element.className = 'mirror-announce-audio';
    element.hidden = true;
    document.body.append(element);
    let closed = false;
    const finish = (status: 'ended' | 'error', reason?: string) => {
      // L’arrêt au changement d’onglet peut rejeter play() après le retrait de l’élément.
      if (closed || reported.current === id) return;
      reported.current = id;
      setStartedAt(null);
      report(id, status, reason);
    };
    const onPlaying = () => setStartedAt((value) => value ?? Date.now());
    const onEnded = () => finish('ended');
    const onError = () => {
      const reason = 'Son de l’annonce illisible par le miroir.';
      reportDiagnostic('warn', 'annonce', new Error(reason));
      finish('error', reason);
    };
    element.addEventListener('playing', onPlaying);
    element.addEventListener('ended', onEnded);
    element.addEventListener('error', onError);
    const { speaker } = audioPreferences();
    const sink = element as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (speaker && sink.setSinkId) void sink.setSinkId(speaker).catch(() => {});
    element.src = `/api/announce/${encodeURIComponent(id)}/audio`;
    void element.play().catch((error: unknown) => {
      // Sans geste sur la page (« Activer la voix »), le navigateur refuse le son.
      finish(
        'error',
        (error as { name?: string }).name === 'NotAllowedError'
          ? 'Son bloqué par le navigateur : touchez le miroir ou activez la voix.'
          : 'Lecture de l’annonce impossible.',
      );
    });
    return () => {
      closed = true;
      element.removeEventListener('playing', onPlaying);
      element.removeEventListener('ended', onEnded);
      element.removeEventListener('error', onError);
      element.pause();
      element.removeAttribute('src');
      element.load();
      element.remove();
    };
  }, [id]);

  return id && startedAt !== null ? { startedAt } : null;
}
