import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Empreinte de l’interface servie au navigateur. Vite donne aux fichiers des noms hachés et
 * index.html les cite : l’empreinte d’index.html change donc à chaque `npm run build`. Le miroir
 * la compare à celle de la page qu’il affiche pour se recharger après une mise à jour.
 * Relue seulement quand index.html change (date ou taille) ; null sans interface construite.
 */
export function webBuildReader(staticRoot: string | undefined): () => string | null {
  let cached: { key: string; id: string } | null = null;
  return () => {
    if (!staticRoot) return null;
    const file = join(staticRoot, 'index.html');
    try {
      const stats = statSync(file);
      const key = `${stats.mtimeMs}:${stats.size}`;
      if (cached?.key !== key)
        cached = {
          key,
          id: createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16),
        };
      return cached.id;
    } catch {
      return null;
    }
  };
}
