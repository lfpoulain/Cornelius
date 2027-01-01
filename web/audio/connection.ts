import { captureKey } from './preferences';
import {
  audioPreparation,
  microphoneConstraints,
  preparePcmWorklet,
  preparedAudioContext,
  releaseAudioContext,
  takePreparedMicrophone,
  subscribeAudioPreparation,
} from './preparation';

/** Only local resources: no server request, remote SDP or audio transmission. */
export class LocalAudioConnection {
  readonly peer = new RTCPeerConnection({ iceCandidatePoolSize: 1 });
  readonly events = this.peer.createDataChannel('oai-events');
  // L’offre ne dépend pas du micro : sa piste rejoint l’émetteur dès qu’elle est prête.
  private readonly transceiver = this.peer.addTransceiver('audio', { direction: 'sendrecv' });
  readonly context = preparedAudioContext();
  private readonly settings = captureKey();
  private readonly abort = new AbortController();
  private readonly pcmListeners = new Set<(pcm: ArrayBuffer) => void>();
  private overflowHandler: (() => void) | null = null;
  private overflowed = false;
  private stream: MediaStream | null = null;
  private outgoing: MediaStreamAudioDestinationNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private worklet: AudioWorkletNode | null = null;
  private pendingTrigger = false;
  private silent: GainNode | null = null;
  private capture: Promise<MediaStream> | null = null;
  private description: Promise<string> | null = null;

  constructor(private readonly buffered = false) {}

  usable(buffered = this.buffered): boolean {
    return (
      this.buffered === buffered &&
      !this.abort.signal.aborted &&
      this.settings === captureKey() &&
      this.peer.connectionState !== 'closed' &&
      this.peer.connectionState !== 'failed' &&
      !this.stream?.getAudioTracks().some((track) => track.readyState === 'ended')
    );
  }

  microphone(): Promise<MediaStream> {
    if (!this.capture) {
      this.capture = (async () => {
        this.check();
        const stream =
          takePreparedMicrophone() ??
          (await navigator.mediaDevices.getUserMedia(microphoneConstraints()));
        stream.getTracks().forEach((track) => {
          track.enabled = false;
        });
        if (!this.usable()) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error('Préparation audio annulée.');
        }
        this.stream = stream;
        await preparePcmWorklet(this.context);
        this.check();
        this.source = this.context.createMediaStreamSource(stream);
        this.worklet = new AudioWorkletNode(this.context, 'cornelius-pcm');
        if (this.buffered) this.outgoing = this.context.createMediaStreamDestination();
        this.silent = this.context.createGain();
        this.silent.gain.value = 0;
        this.worklet.port.onmessage = ({ data }: MessageEvent<ArrayBuffer | { type: string }>) => {
          if (this.abort.signal.aborted) return;
          if (data instanceof ArrayBuffer) this.pcmListeners.forEach((listener) => listener(data));
          else if (data.type === 'overflow') {
            this.overflowed = true;
            this.overflowHandler?.();
          }
        };
        if (this.pendingTrigger) this.worklet.port.postMessage({ type: 'trigger' });
        this.pendingTrigger = false;
        this.source.connect(this.worklet);
        if (this.outgoing) this.worklet.connect(this.outgoing);
        this.worklet.connect(this.silent).connect(this.context.destination);
        // Keep wake detection and local VAD active while the session opens.
        stream.getAudioTracks().forEach((track) => {
          track.enabled = true;
        });
        const media = this.buffered ? this.outgoing!.stream : stream;
        await this.transceiver.sender.replaceTrack(media.getAudioTracks()[0] ?? null);
        this.check();
        return stream;
      })();
    }
    return this.capture;
  }

  /** Offre locale immédiate : ni micro ni collecte ICE à attendre, OpenAI fournit ses candidats. */
  offer(): Promise<string> {
    if (!this.description) {
      this.description = (async () => {
        this.check();
        const offer = await this.peer.createOffer();
        this.check();
        await this.peer.setLocalDescription(offer);
        this.check();
        const sdp = this.peer.localDescription?.sdp;
        if (!sdp) throw new Error('Offre WebRTC indisponible.');
        return sdp;
      })();
      // The session can be preparing its audio graph while the offer fails.
      void this.description.catch(() => {});
    }
    return this.description;
  }

  private check() {
    if (!this.usable()) throw new Error('Préparation audio annulée.');
  }

  subscribePcm(listener: (pcm: ArrayBuffer) => void): () => void {
    this.pcmListeners.add(listener);
    return () => this.pcmListeners.delete(listener);
  }

  onOverflow(handler: () => void): void {
    this.overflowHandler = handler;
    if (this.overflowed) handler();
  }

  /** La parole commence ici, moins `lookbackSeconds` (une seconde par défaut). */
  triggerAudio(lookbackSeconds?: number): void {
    if (this.worklet) this.worklet.port.postMessage({ type: 'trigger', lookbackSeconds });
    else this.pendingTrigger = true;
  }

  resetAudio(): void {
    this.pendingTrigger = false;
    this.overflowed = false;
    this.worklet?.port.postMessage({ type: 'reset' });
  }

  catchUpAudio(): void {
    this.worklet?.port.postMessage({ type: 'catchup' });
  }

  playAudio(): void {
    this.worklet?.port.postMessage({ type: 'play' });
  }

  pauseAudio(): void {
    this.worklet?.port.postMessage({ type: 'pause' });
  }

  dispose() {
    if (this.abort.signal.aborted) return;
    this.abort.abort();
    this.pcmListeners.clear();
    this.worklet?.port.postMessage({ type: 'stop' });
    this.worklet?.disconnect();
    this.source?.disconnect();
    this.silent?.disconnect();
    this.outgoing?.stream.getTracks().forEach((track) => track.stop());
    this.stream?.getTracks().forEach((track) => track.stop());
    this.events.close();
    this.peer.close();
    releaseAudioContext(this.context);
  }
}

type WarmConnection = {
  connection: LocalAudioConnection;
  unsubscribe: () => void;
};
let warm: WarmConnection | null = null;

export function releaseWarmAudioConnection() {
  const previous = warm;
  warm = null;
  if (!previous) return;
  previous.unsubscribe();
  previous.connection.dispose();
}

/** Préparation locale seulement : l’appelant la libère quand une ouverture n’est plus attendue. */
export function warmAudioConnection(buffered = false): LocalAudioConnection | null {
  if (!audioPreparation().ready) return null;
  if (warm?.connection.usable(buffered)) return warm.connection;
  releaseWarmAudioConnection();
  const connection = new LocalAudioConnection(buffered);
  warm = {
    connection,
    unsubscribe: subscribeAudioPreparation(() => {
      if (!audioPreparation().ready) releaseWarmAudioConnection();
    }),
  };
  // The capture feeds wake detection and the advanced buffer before any admission.
  void Promise.all([connection.microphone(), connection.offer()]).catch(() => {
    // A speculative failure must not close a session which has since taken ownership.
    if (warm?.connection === connection) releaseWarmAudioConnection();
  });
  return connection;
}

/** Transfer ownership even if microphone acquisition or ICE is still in progress. */
export function takeAudioConnection(buffered = false) {
  const previous = warm;
  warm = null;
  if (previous) {
    previous.unsubscribe();
    if (previous.connection.usable(buffered))
      return { connection: previous.connection, prewarmed: true };
    previous.connection.dispose();
  }
  return { connection: new LocalAudioConnection(buffered), prewarmed: false };
}
