import { expect, test } from '@playwright/test';
import { fakeHomeAssistant, haState } from '../helpers/home-assistant';
import { login, origin } from './env';

test('assistant local : brouillon, noms privés, persistance et annulation', async ({
  page,
}, testInfo) => {
  const fake = await fakeHomeAssistant();
  const script = haState('script.musique');
  script.attributes.friendly_name = 'Choix musical';
  fake.states.set(script.entity_id, script);
  fake.scriptNames.set(script.entity_id, 'musique');
  fake.scriptServices.set('musique', {
    fields: { recherche: { selector: { text: null }, required: true } },
  });
  const headers = { origin };
  const url = '/api/admin/home-assistant';
  const view = async () => (await page.request.get(url)).json();
  const requests: unknown[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith(url + '/suggest')) requests.push(req.postDataJSON());
  });
  await login(page, '/admin');
  try {
    const connection = await page.request.put(url, {
      headers,
      data: { url: fake.url, token: fake.token, revision: (await view()).revision },
    });
    expect(connection.ok()).toBeTruthy();
    await page.reload();
    await page.getByRole('button', { name: 'Modules', exact: true }).click();
    const panel = page.locator('#module-home-assistant');
    await panel.locator(':scope > summary').click();
    await expect(panel.getByText('script.musique · Script avec paramètres')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Lancer Choix musical' })).toHaveCount(0);
    await panel.getByLabel('Autoriser Prise du bureau', { exact: true }).check();
    await panel.getByRole('button', { name: 'Ajouter avec l’assistant' }).click();
    const helper = panel.getByRole('region', { name: 'Assistant de sélection' });
    await helper
      .getByLabel('Quels appareils souhaitez-vous ajouter ?')
      .fill('les lumières du séjour');
    await helper.getByRole('button', { name: 'Chercher en local' }).click();
    await helper.getByLabel('Retenir light.salon', { exact: true }).check();
    await helper.getByLabel('Nom dans Cornelius').fill('Plafonnier');
    await helper
      .getByLabel('Autres noms, séparés par des virgules')
      .fill('Lumière du canapé, grande lampe');
    expect(requests).toEqual([
      { query: 'les lumières du séjour', revision: (await view()).revision },
    ]);
    expect((await view()).selected).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(helper.getByRole('button', { name: 'Appliquer au brouillon' })).toBeVisible();
    expect(await helper.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await helper.screenshot({ path: testInfo.outputPath('assistant-mobile.png') });
    await helper.getByRole('button', { name: 'Appliquer au brouillon' }).click();
    await expect(panel.getByLabel('Autoriser Plafonnier', { exact: true })).toBeChecked();
    await expect(panel.getByLabel('Autoriser Prise du bureau', { exact: true })).toBeChecked();
    expect((await view()).selected).toEqual([]);
    const bar = panel.getByRole('region', { name: /Sélection des appareils/ });
    await bar.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(bar).toHaveCount(0);
    expect((await view()).labels['light.salon']).toEqual({
      name: 'Plafonnier',
      aliases: ['Lumière du canapé', 'grande lampe'],
    });
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.reload();
    await panel.locator(':scope > summary').click();
    await panel.getByLabel('Rechercher un appareil').fill('grande lampe');
    await expect(panel.getByLabel('Autoriser Plafonnier', { exact: true })).toBeChecked();
    await panel.getByRole('button', { name: 'Reprendre les noms de Lampe du salon' }).click();
    await bar.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(panel.getByLabel('Autoriser Plafonnier', { exact: true })).toBeChecked();
    // Simuler le fournisseur côté interface. Le test ne doit jamais contacter de service IA.
    const revision = (await view()).revision;
    await page.route('**/api/admin/home-assistant/suggest', async (route) => {
      const { ai } = route.request().postDataJSON();
      await route.fulfill({
        json: {
          revision,
          provider: 'Test local · exemple',
          previewId: 'aperçu',
          suggestions: [
            {
              id: 'light.cachee',
              name: ai ? 'Veilleuse' : 'Lampe cachée',
              aliases: [],
              reason: 'Correspondance',
              selected: false,
            },
          ],
        },
      });
    });
    await panel.getByRole('button', { name: 'Ajouter avec l’assistant' }).click();
    await helper.getByLabel('Quels appareils souhaitez-vous ajouter ?').fill('lampe cachée');
    await helper.getByRole('button', { name: 'Chercher en local' }).click();
    const refine = helper.getByRole('button', { name: 'Affiner avec l’IA' });
    await expect(refine).toHaveAccessibleDescription(/Test local/);
    expect(requests.at(-1)).toEqual({ query: 'lampe cachée', revision });
    await refine.click();
    await expect(helper.getByText('Veilleuse', { exact: true })).toBeVisible();
    await expect(refine).toHaveCount(0);
    expect(requests.at(-1)).toEqual({
      query: 'lampe cachée',
      revision,
      ai: true,
      provider: 'Test local · exemple',
      previewId: 'aperçu',
    });
    await expect(helper.getByLabel('Retenir light.cachee')).not.toBeChecked();
    expect((await view()).selected).not.toContain('light.cachee');
    expect(fake.calls).toHaveLength(0);
  } finally {
    await page.request.delete(url, { headers, data: { revision: (await view()).revision } });
    await fake.close();
  }
});
