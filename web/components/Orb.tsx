import { memo, useEffect, useRef, useState } from 'react';
import { CARD_COUNT_MAX } from '../../shared/cards';
import type { SessionPhase, VoiceActivity } from '../../shared/types';
import { orbFrameTime } from '../frame-timing';
import { createOrbRenderer, ORB_SIZE, type SceneLayout } from './orb-renderer';
import type { PresencePose } from './orb-presence';

/** Au repos, l’orbe finit ses transitions à pleine cadence, puis ne dessine plus que de loin en loin. */
const SETTLE_MS = 3_000;
const REST_INTERVAL_MS = 230;

interface OrbProps {
  phase: SessionPhase;
  activity?: VoiceActivity | null;
  now: number;
  presence?: PresencePose;
  recognitionKey?: string | null;
  webSearchActive?: boolean;
  /** L’écran de veille la cache : plus rien à dessiner. */
  paused?: boolean;
  /** Personne, ni conversation ni carte : sa respiration ne bouge pas d’un pixel par image. */
  resting?: boolean;
  readAudio?: () => { input: number; output: number };
}

export const Orb = memo(function Orb({
  phase,
  activity = null,
  now,
  presence = 'sleeping',
  recognitionKey = null,
  webSearchActive = false,
  paused = false,
  resting = false,
  readAudio,
}: OrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const restart = useRef(() => {});
  const [rendererState, setRendererState] = useState<'loading' | 'three' | 'fallback'>('loading');
  const [webSearchHeld, setWebSearchHeld] = useState(webSearchActive);
  const showWebSearchRim = phase === 'ready' && (webSearchActive || webSearchHeld);
  useEffect(() => {
    if (phase !== 'ready') {
      setWebSearchHeld(false);
      return;
    }
    if (webSearchActive) {
      setWebSearchHeld(true);
      return;
    }
    const timeout = setTimeout(() => setWebSearchHeld(false), 2_000);
    return () => clearTimeout(timeout);
  }, [phase, webSearchActive]);
  const current = useRef({
    phase,
    activity,
    now,
    presence,
    recognitionKey,
    webSearchActive: showWebSearchRim,
    readAudio,
    receivedAt: performance.now(),
    paused,
    resting,
  });
  const receivedAt = current.current.now === now ? current.current.receivedAt : performance.now();
  current.current = {
    phase,
    activity,
    now,
    presence,
    recognitionKey,
    webSearchActive: showWebSearchRim,
    readAudio,
    receivedAt,
    paused,
    resting,
  };
  // Un changement visible reprend tout de suite la pleine cadence.
  useEffect(() => restart.current(), [paused, resting, phase, presence, recognitionKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let scene: ReturnType<typeof createOrbRenderer>;
    try {
      scene = createOrbRenderer(canvas);
      setRendererState('three');
    } catch {
      setRendererState('fallback');
      return;
    }
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const root = canvas.closest('.mirror-page');
    // Première apparition de chaque carte : sa naissance depuis l’orbe part de cet instant.
    const births = new WeakMap<Element, number>();
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let changedAt = performance.now();
    let last = -Infinity;
    let width = 0;
    let height = 0;
    let ratio = 0;
    let contextLost = false;

    const layout = (): SceneLayout => {
      const bounds = canvas.getBoundingClientRect();
      const anchor = root?.querySelector('.mirror-orb-anchor')?.getBoundingClientRect() ?? bounds;
      return {
        width: bounds.width || ORB_SIZE,
        height: bounds.height || ORB_SIZE,
        orb: {
          x: anchor.left - bounds.left + anchor.width / 2,
          y: anchor.top - bounds.top + anchor.height / 2,
          size: anchor.width || ORB_SIZE,
        },
        cards: Array.from(root?.querySelectorAll<HTMLElement>('.display-card') ?? [])
          .slice(0, CARD_COUNT_MAX)
          .map((card) => {
            const rect = card.getBoundingClientRect();
            const slot = card.closest('.mirror-card-slot') ?? card;
            let born = births.get(card);
            if (born === undefined) {
              born = performance.now();
              births.set(card, born);
            }
            return {
              x: rect.left - bounds.left + rect.width / 2,
              y: rect.top - bounds.top + rect.height / 2,
              width: rect.width,
              height: rect.height,
              radius: parseFloat(getComputedStyle(card).borderTopLeftRadius),
              opacity: Number(getComputedStyle(slot).opacity),
              kind: card.dataset.kind ?? 'luna',
              born,
            };
          }),
      };
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
    const schedule = () => {
      if (current.current.resting && performance.now() - changedAt > SETTLE_MS)
        timer = setTimeout(() => {
          frame = requestAnimationFrame(draw);
        }, REST_INTERVAL_MS);
      else frame = requestAnimationFrame(draw);
    };
    const draw = (timestamp: number) => {
      if (document.hidden || contextLost || current.current.paused) return;
      schedule();
      const next = orbFrameTime(last, timestamp, motion.matches);
      if (next === null) return;
      last = next;
      const viewport = layout();
      if (width !== viewport.width || height !== viewport.height || ratio !== devicePixelRatio) {
        width = viewport.width;
        height = viewport.height;
        ratio = devicePixelRatio;
        scene.resize(width, height, ratio);
      }
      const props = current.current;
      scene.render(
        {
          ...props,
          audio: props.readAudio?.(),
          now: props.now + Math.max(0, timestamp - props.receivedAt),
          timestamp,
          reducedMotion: motion.matches,
        },
        viewport,
      );
    };
    const resume = () => {
      stop();
      changedAt = performance.now();
      if (!document.hidden && !contextLost && !current.current.paused) {
        last = -Infinity;
        frame = requestAnimationFrame(draw);
      }
    };
    restart.current = resume;
    const lost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      stop();
      setRendererState('fallback');
    };
    const restored = () => {
      contextLost = false;
      setRendererState('three');
      resume();
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    document.addEventListener('visibilitychange', resume);
    frame = requestAnimationFrame(draw);
    return () => {
      stop();
      restart.current = () => {};
      document.removeEventListener('visibilitychange', resume);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      scene.dispose();
    };
  }, []);

  const voicePhase =
    phase === 'ready' && activity && (!activity.endsAt || activity.endsAt > now)
      ? activity.phase
      : 'idle';

  return (
    <div
      className="orb orb-fullscreen"
      data-renderer={rendererState}
      data-phase={phase}
      data-voice-phase={voicePhase}
      data-presence={presence}
      data-web-search={showWebSearchRim ? 'active' : 'idle'}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} />
      {rendererState === 'fallback' && <span className="orb-fallback" />}
    </div>
  );
});
