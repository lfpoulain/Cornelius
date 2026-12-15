/** Contrôle commun au formulaire et au serveur, sans reproduire la valeur dans l’erreur. */
export function secretValueError(value: unknown): string | null {
  if (typeof value !== 'string') return 'Valeur invalide.';
  const text = value.trim();
  if (text.length < 8) return 'Valeur trop courte. Saisissez au moins 8 caractères.';
  if (text.length > 512) return 'Valeur trop longue. La limite est de 512 caractères.';
  if (/\s/.test(text)) return 'La valeur ne doit contenir ni espace ni retour à la ligne.';
  return null;
}
