import { useEffect, useRef } from 'react';
import type { MirrorState } from '../../shared/types';
import { reportMeasure } from '../diagnostics';
import { observeDisplayRate } from '../frame-timing';
import type { AudioLevels } from './session';
import { ConversationMeasures } from './measures';

/** Latences et cadence d’affichage pendant une conversation : rien n’est mesuré au repos. */
export function useMeasures(
  state: MirrorState | null,
  fresh: boolean,
  readAudio: () => AudioLevels,
) {
  const interactionId = state?.session.interactionId ?? undefined;
  const currentId = useRef(interactionId);
  currentId.current = interactionId;
  const measures = useRef<ConversationMeasures | null>(null);
  if (!measures.current)
    measures.current = new ConversationMeasures((name, value) =>
      reportMeasure(name, value, currentId.current),
    );
  const live = fresh && state?.session.phase === 'ready' && !state.session.satellite;
  const phase = state?.voice.phase ?? 'idle';
  const signals = state?.voiceSignals;
  const provider = state?.voiceProvider;

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      measures.current?.sample(readAudio().output, Date.now());
    }, 50);
    return () => clearInterval(timer);
  }, [live, readAudio]);

  useEffect(() => {
    measures.current?.reset();
  }, [interactionId]);

  useEffect(() => {
    if (live) measures.current?.onPhase(phase, Date.now(), signals, provider);
    else measures.current?.reset(signals);
  }, [live, phase, signals, provider, interactionId]);

  // La cadence compte sous charge. Au repos, une mesure toutes les 5 s, jour et nuit, chassait
  // tout le reste du journal et tenait le navigateur éveillé.
  useEffect(() => {
    if (!live) return;
    return observeDisplayRate(window, (fps) => reportMeasure('images', fps, currentId.current));
  }, [live]);
}
