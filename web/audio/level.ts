/** Niveau sonore d’un analyseur, entre 0 et 1, amplifié pour animer l’orbe. */
export function meterLevel(meter: AnalyserNode, samples: Float32Array<ArrayBuffer>): number {
  meter.getFloatTimeDomainData(samples);
  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  return Math.min(1, Math.sqrt(energy / samples.length) * 5);
}
