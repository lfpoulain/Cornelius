import { randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import { BrowserCameraRelay } from './browser-camera.js';
import type { SessionController } from './controller.js';
import type { PerceptionBridge } from './perception.js';

const STARTUP_MS = 10_000;
const RECOGNITION_MS = 8_000;

/** Une tentative par conversation. Le jeton de l’appareil ne suffit pas à réutiliser un
 * ancien canal : seul le satellite qui a reçu « start » connaît l’identifiant éphémère. */
export class SatelliteCamera {
  readonly sourceId = randomUUID();
  private readonly relay: BrowserCameraRelay;
  private deadline: number;
  private connected = false;
  private stopped = false;
  private sequence = -1;
  private pending = false;

  constructor(
    private readonly controller: SessionController,
    private readonly perception: PerceptionBridge,
    private readonly satelliteId: string,
    private readonly interactionId: string,
    private readonly minFacePixels: 48 | 72,
    private readonly audio: WebSocket,
    private readonly now = Date.now,
  ) {
    this.deadline = now() + STARTUP_MS;
    this.relay = new BrowserCameraRelay(
      () => this.audio.readyState === 1,
      (frame) => this.forward(frame),
      () => this.stop(),
      now,
    );
  }

  start(): boolean {
    if (!this.active() || !this.perception.startSatelliteCamera(this)) return false;
    this.signal('start');
    return true;
  }

  private signal(state: 'start' | 'stop'): void {
    if (this.audio.readyState === 1)
      this.audio.send(JSON.stringify({ type: 'camera', state, sessionId: this.sourceId }));
  }

  private active(): boolean {
    const session = this.controller.sessionState();
    return (
      !this.stopped &&
      this.audio.readyState === 1 &&
      this.now() < this.deadline &&
      session.satellite?.id === this.satelliteId &&
      session.interactionId === this.interactionId &&
      (session.phase === 'connecting' || session.phase === 'ready') &&
      !this.controller.activeProfile()
    );
  }

  accepts(sessionId: string): boolean {
    return !this.connected && sessionId === this.sourceId && this.active();
  }

  connect(socket: WebSocket): void {
    this.connected = true;
    this.relay.connect(socket, () => this.active());
  }

  private forward(frame: Buffer): boolean {
    const sequence = frame.readUInt32BE(1);
    if (sequence <= this.sequence) return false;
    if (this.sequence < 0) this.deadline = this.now() + RECOGNITION_MS;
    this.sequence = sequence;
    this.pending = true;
    return this.perception.satelliteFrame(this, sequence, this.minFacePixels, frame.subarray(5));
  }

  /** Une réponse de perception ancienne ou sans image en attente n’accorde aucun droit. */
  result(event: Record<string, unknown>): void {
    if (event.sourceId !== this.sourceId || event.sequence !== this.sequence || !this.pending)
      return;
    const people = event.people;
    if (
      !this.active() ||
      event.accepted !== true ||
      !Array.isArray(people) ||
      people.length > 8 ||
      !people.every(
        (p) =>
          typeof p?.trackId === 'string' &&
          (p.profileId === null || typeof p.profileId === 'string'),
      )
    )
      return this.stop();
    this.pending = false;
    this.relay.acknowledge(this.sequence);
    if (this.controller.satelliteFaces(this.satelliteId, this.interactionId, people)) this.stop();
  }

  tick(): void {
    if (!this.active()) this.stop();
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.signal('stop');
    this.relay.close();
    this.perception.stopSatelliteCamera(this);
  }
}
