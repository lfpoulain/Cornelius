import { expect, test } from '@playwright/test';
import type { ModuleStoreView, StoreModuleView } from '../../shared/module-store';
import { login } from './env';

function entry(id: string, name: string, changes: Partial<StoreModuleView> = {}): StoreModuleView {
  return {
    id,
    name,
    version: '1.0.0',
    description: 'Module de test.',
    icon: null,
    minCoreVersion: null,
    compatible: true,
    installed: false,
    loaded: false,
    loadedVersion: null,
    problem: null,
    nextVersion: null,
    ...changes,
  };
}

test('le catalogue filtre les modules sans masquer une mise à jour ni réduire la portée du retrait', async ({
  page,
}) => {
  const catalogue: ModuleStoreView = {
    available: true,
    autoCheck: false,
    pendingRestart: false,
    coreVersion: '0.5.0',
    repositories: [
      {
        id: 'demo',
        name: 'exemple/modules-du-foyer',
        url: 'https://example.test/exemple/modules-du-foyer',
        official: false,
        branch: null,
        commit: 'aaaaaaaa',
        checkedAt: null,
        error: null,
        update: { commit: 'bbbbbbbb', changed: 1, added: 0 },
        modules: [
          entry('meteo', 'Météo libre', { description: 'Prévisions de pluie.' }),
          entry('cycles', 'Vélos', { installed: true, loaded: true, nextVersion: '1.1.0' }),
          entry('radio', 'Radio', { installed: true, problem: 'Lecture du module impossible.' }),
          entry('ancienne', 'Ancienne radio', {
            loaded: true,
            problem: 'Déjà installé depuis un autre dépôt.',
          }),
          entry('trains', 'Trains', { compatible: false, problem: 'Demande Cornelius 2.0.0.' }),
        ],
      },
    ],
    local: {
      directory: '/test/mes-modules',
      modules: [{ id: 'marche', name: 'Marché', version: '1.0.0', overridden: false }],
    },
  };
  const writes: string[] = [];
  await page.route(/\/api\/admin\/module-store(?:\/|$)/u, (route) => {
    if (route.request().method() !== 'GET') writes.push(route.request().url());
    return route.fulfill({ json: catalogue });
  });
  await login(page, '/admin#catalogue');
  const search = page.getByLabel('Rechercher dans le catalogue');
  const filter = page.getByLabel('Afficher', { exact: true });
  const list = page.getByRole('list', { name: 'Modules de exemple/modules-du-foyer' });
  const names = list.getByRole('heading');
  await expect(names).toHaveText(['Météo libre', 'Vélos', 'Radio', 'Ancienne radio', 'Trains']);
  await search.fill('meteo pluie');
  await expect(names).toHaveText(['Météo libre']);
  await expect(list.getByRole('button', { name: 'Installer Météo libre' })).toBeEnabled();
  await filter.selectOption('installed');
  await expect(page.getByText('Aucun module ne correspond à ces critères.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mettre à jour le dépôt' })).toBeVisible();
  await page.getByRole('button', { name: 'Tout afficher', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(filter).toHaveValue('all');

  await filter.selectOption('installed');
  await expect(names).toHaveText(['Vélos', 'Radio']);
  await filter.selectOption('blocked');
  await expect(names).toHaveText(['Radio', 'Ancienne radio', 'Trains']);
  await expect(list.getByText('Non chargé')).toBeVisible();
  await expect(list.getByText('Retiré au redémarrage')).toBeVisible();
  await expect(list.getByText('Actif après redémarrage')).toHaveCount(0);
  await expect(list.getByRole('button', { name: 'Désinstaller Radio' })).toBeEnabled();
  const blocked = list.getByRole('button', { name: 'Installer Trains' });
  await expect(blocked).toBeDisabled();
  await expect(blocked).toHaveAccessibleDescription('Demande Cornelius 2.0.0.');

  await filter.selectOption('local');
  await expect(list).toBeHidden();
  await expect(page.getByText('Marché', { exact: false })).toBeVisible();
  await filter.selectOption('available');
  await expect(names).toHaveText(['Météo libre']);
  await page.setViewportSize({ width: 320, height: 900 });
  const remove = page.getByRole('button', { name: 'Retirer le dépôt' });
  await remove.click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('2 modules (Vélos, Radio)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
  expect(writes).toEqual([]);
});
