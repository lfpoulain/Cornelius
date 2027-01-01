import type { Scope } from '../../shared/types';
import { webSocketUrl } from '../api';
import { takeAudioConnection } from './connection';
import { meterLevel } from './level';
import { MicrophoneQueue } from './microphone-queue';
import { deviceErrors, reportMediaFailure, type AudioFailure, type AudioLevels } from './session';

/** Server-side provider pipeline. Only scoped PCM crosses the local WebSocket. */
export function createProviderAudioSession(
  scope: Scope,
  onFailure: (kind: AudioFailure) => void,
  onLocked?: (locked: boolean) => void,
) {
  const { connection } = takeAudioConnection(false);
  const context = connection.context;
  const query = new URLSearchParams({
    interactionId: scope.interactionId!,
    profileEpoch: String(scope.profileEpoch),
    contextVersion: String(scope.contextVersion),
  });
  const socket = new WebSocket(webSocketUrl(`/voice-audio?${query}`));
  socket.binaryType = 'arraybuffer';
  let disposed = false;
  let enabled = true;
  let ready = false;
  let nextAt = 0;
  let unsubscribe: (() => void) | null = null;
  let inputSource: MediaStreamAudioSourceNode | null = null;
  const input = context.createAnalyser();
  const output = context.createAnalyser();
  input.fftSize = output.fftSize = 256;
  output.connect(context.destination);
  const samples = new Float32Array(256);
  const playing = new Set<AudioBufferSourceNode>();
  const queued = new MicrophoneQueue();
  // Son bloqué par le navigateur, et annoncé comme tel.
  let locked = false;
  const setLocked = (value: boolean) => {
    if (value === locked) return;
    locked = value;
    onLocked?.(value);
  };
  const flush = () => {
    for (const source of playing) {
      try {
        source.stop();
      } catch {}
      source.disconnect();
    }
    playing.clear();
    nextAt = context.currentTime;
  };
  const fail = (kind: AudioFailure = 'transport') => {
    if (disposed) return;
    reportMediaFailure(scope);
    onFailure(kind);
    dispose();
  };
  const resume = () => {
    if (disposed) return;
    void context
      .resume()
      .then(() => setLocked(context.state !== 'running'))
      .catch(() => setLocked(true));
  };
  window.addEventListener('pointerdown', resume);
  window.addEventListener('keydown', resume);
  /** Chaque trame du micro en fait partir une : son rythme, même quand la page est ralentie. */
  const capture = (pcm: ArrayBuffer) => {
    if (!enabled || disposed) return;
    if (!queued.push(pcm)) return fail();
    if (!ready || socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 64_000) return fail();
    const next = queued.next();
    if (next) socket.send(next);
  };
  const startup = setTimeout(() => {
    if (!ready) fail();
  }, 40_000);
  socket.onmessage = ({ data }) => {
    if (disposed) return;
    if (typeof data === 'string') {
      const event = JSON.parse(data);
      if (event.type === 'ready') {
        ready = true;
        clearTimeout(startup);
      }
      if (event.type === 'interrupted') flush();
      return;
    }
    if (!(data instanceof ArrayBuffer) || !enabled || data.byteLength % 2) return;
    if (context.state !== 'running') {
      setLocked(true);
      return;
    }
    // Une suspension brève (sortie audio changée) se lève seule : le bouton n’a plus lieu d’être.
    setLocked(false);
    if (nextAt - context.currentTime > 2) return fail();
    const pcm = new DataView(data);
    const buffer = context.createBuffer(1, data.byteLength / 2, 16000);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = pcm.getInt16(i * 2, true) / 32768;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    playing.add(source);
    source.onended = () => {
      playing.delete(source);
      source.disconnect();
    };
    nextAt = Math.max(context.currentTime, nextAt);
    source.start(nextAt);
    nextAt += buffer.duration;
  };
  socket.onerror = () => fail();
  socket.onclose = () => fail();
  void connection
    .microphone()
    .then((stream) => {
      if (disposed) return;
      stream
        .getAudioTracks()
        .forEach((track) => track.addEventListener('ended', () => fail('device'), { once: true }));
      inputSource = context.createMediaStreamSource(stream);
      inputSource.connect(input);
      unsubscribe = connection.subscribePcm(capture);
      resume();
    })
    .catch((error) => fail(deviceErrors.has(error?.name) ? 'device' : 'transport'));
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(startup);
    window.removeEventListener('pointerdown', resume);
    window.removeEventListener('keydown', resume);
    socket.close();
    unsubscribe?.();
    queued.clear();
    flush();
    inputSource?.disconnect();
    input.disconnect();
    output.disconnect();
    connection.dispose();
  }
  return {
    ready() {},
    silence: dispose,
    dispose,
    enable(value: boolean) {
      enabled = value;
      if (!value) {
        queued.clear();
        flush();
      }
    },
    levels(): AudioLevels {
      return disposed || !enabled
        ? { input: 0, output: 0 }
        : { input: meterLevel(input, samples), output: meterLevel(output, samples) };
    },
  };
}
