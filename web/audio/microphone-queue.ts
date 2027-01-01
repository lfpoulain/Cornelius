/** Trames gardées au plus (32 ms chacune) : seize secondes de parole avant l’ouverture. */
const MAX_FRAMES = 500;
/** Retard toléré avant de raccourcir les blancs : une centaine de millisecondes. */
const LATE_FRAMES = 3;
/** Blanc conservé entre deux paroles, en trames : 160 ms. */
const KEPT_BLANK = 5;

/** Niveau d’une trame 16 bits, entre 0 et 1. */
function level(pcm: ArrayBuffer): number {
  const samples = new Int16Array(pcm);
  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  return Math.sqrt(energy / Math.max(1, samples.length)) / 32768;
}

/**
 * Le micro en attente d’envoi à Mistral ou à xAI.
 *
 * Une trame part pour chaque trame reçue : le fournisseur lit le son à sa vitesse, lui en envoyer
 * davantage ne ferait que déplacer l’attente chez lui. Le retard pris pendant l’ouverture, ou
 * lors d’un à-coup, se rattrape sur les blancs ; la parole n’est ni perdue ni accélérée.
 */
export class MicrophoneQueue {
  private frames: { pcm: ArrayBuffer; quiet: boolean }[] = [];
  private noiseFloor = 0.01;
  private blank = 0;

  /** Faux quand le retard dépasse ce qui peut être gardé. */
  push(pcm: ArrayBuffer): boolean {
    if (this.frames.length >= MAX_FRAMES) return false;
    const value = level(pcm);
    // Descend vite vers un silence, remonte lentement : la parole ne relève pas le plancher.
    this.noiseFloor =
      value < this.noiseFloor ? value : this.noiseFloor + (value - this.noiseFloor) * 0.006;
    this.frames.push({ pcm, quiet: value < Math.max(0.006, this.noiseFloor * 2.5) });
    return true;
  }

  /** Trame suivante à envoyer, sans les blancs superflus tant qu’il y a du retard. */
  next(): ArrayBuffer | null {
    while (this.frames.length > LATE_FRAMES && this.blank >= KEPT_BLANK && this.frames[0]!.quiet)
      this.frames.shift();
    const frame = this.frames.shift();
    if (!frame) return null;
    this.blank = frame.quiet ? this.blank + 1 : 0;
    return frame.pcm;
  }

  clear(): void {
    this.frames = [];
    this.blank = 0;
  }
}
