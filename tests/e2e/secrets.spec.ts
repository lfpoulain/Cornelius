import { expect, test } from '@playwright/test';
import { login, origin } from './env';

test('un jeton de module se saisit dans Clés et accès, compte aussitôt et s’efface', async ({
  page,
}) => {
  await login(page, '/admin#access');
  const card = page.locator('#secrets');
  await expect(card.getByRole('heading', { name: 'Clés et jetons' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Ajouter une clé' })).toBeVisible();
  await expect(card.locator('input[type="password"]')).toHaveCount(0);
  await expect(card.getByText('Jeton Météo Concept', { exact: true })).toHaveCount(0);
  await card.screenshot({ path: '.local/screenshots/admin-keys.png' });
  await card.getByRole('button', { name: 'Ajouter une clé' }).click();
  const choice = card.getByLabel('Service à configurer');
  await choice.selectOption('CORNELIUS_PRIM_API_KEY');
  await expect(
    card.getByLabel('Jeton PRIM d’Île-de-France Mobilités', { exact: true }),
  ).toBeVisible();
  await choice.selectOption('CORNELIUS_METEO_CONCEPT_TOKEN');
  await expect(card.locator('input[type="password"]')).toHaveCount(1);
  const field = card.getByLabel('Jeton Météo Concept', { exact: true });
  await field.fill('court');
  await expect(field).toHaveAccessibleDescription(/au moins 8 caractères/);
  await expect(card.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await field.fill('meteo-e2e-token-0123456789wxyz');
  await expect(choice).toBeDisabled();
  try {
    await field
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'Enregistrer' })
      .click();
    await expect(card.getByText('Dans l’administration (se termine par wxyz)')).toBeVisible();
    // La valeur ne revient jamais dans la page.
    await expect(page.locator('body')).not.toContainText('meteo-e2e-token');

    await expect(choice).toHaveCount(0);
    const saved = card.getByRole('article').filter({ hasText: 'Jeton Météo Concept' });
    await expect(saved.locator('input')).toHaveCount(0);
    await saved.getByRole('button', { name: 'Remplacer' }).click();
    await expect(field).toHaveValue('');
    await field.fill('test-only-second-value-1234');
    await saved.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(saved).toContainText('se termine par 1234');
    await saved.getByRole('button', { name: 'Effacer' }).click();
    await saved.getByRole('button', { name: 'Annuler' }).click();
    await expect(saved.getByRole('button', { name: 'Effacer' })).toBeFocused();
    await card.screenshot({ path: '.local/screenshots/admin-keys-saved.png' });
    // Le module Météo n’affiche plus le jeton manquant, sans redémarrage.
    await page.getByRole('button', { name: 'Modules', exact: true }).click();
    const weather = page
      .locator('[data-slot="card"]')
      .filter({ has: page.locator('#module-weather') });
    await weather.locator('summary').first().click();
    await expect(weather.getByRole('button', { name: 'Ajouter une source' })).toBeEnabled();
    await page.getByRole('button', { name: 'Clés et accès', exact: true }).click();
    await saved.getByRole('button', { name: 'Effacer' }).click();
    await saved.getByRole('alertdialog').getByRole('button', { name: 'Effacer' }).click();
    await expect(saved).toHaveCount(0);
    await expect(card.locator('input[type="password"]')).toHaveCount(0);
  } finally {
    await page.request.delete('/api/admin/secrets/CORNELIUS_METEO_CONCEPT_TOKEN', {
      headers: { origin: new URL(page.url()).origin },
    });
  }
});

test('un lien de module cible un seul service et laisse intactes les clés du fichier', async ({
  page,
}) => {
  await page.route('**/api/admin/secrets', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    for (const secret of data.secrets) {
      if (secret.env === 'OPENAI_API_KEY')
        Object.assign(secret, { source: 'env', configured: true, hint: 'u7Qa' });
    }
    await route.fulfill({ response, json: data });
  });
  await login(page, '/admin#access/annonces');
  const card = page.locator('#secrets');
  await expect(card.getByLabel('Service à configurer')).toHaveValue('CORNELIUS_TRIGGER_TOKEN');
  const saved = card.getByRole('article').filter({ hasText: 'Clé OpenAI' });
  await expect(saved).toContainText('Dans le fichier .env (se termine par u7Qa)');
  await expect(saved.getByRole('button', { name: 'Effacer' })).toHaveCount(0);
  await card.getByLabel('Jeton de déclenchement', { exact: true }).fill('test-only-discarded');
  await card.getByRole('button', { name: 'Annuler' }).click();
  await expect(card.locator('input[type="password"]')).toHaveCount(0);
  await saved.getByRole('button', { name: 'Remplacer' }).click();
  await expect(saved.getByLabel('Clé OpenAI', { exact: true })).toHaveValue('');
  await expect(saved).toContainText('priorité sur le fichier .env');
  await saved.getByRole('button', { name: 'Annuler' }).click();
  await expect(saved).toContainText('u7Qa');
});

for (const width of [390, 1440]) {
  test(`les cartes et le formulaire du module restent accessibles à ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await login(page, '/admin#access');
    const access = page.locator('#secrets');
    await access.getByRole('button', { name: 'Ajouter une clé' }).click();
    await access.getByLabel('Service à configurer').selectOption('CORNELIUS_PRIM_API_KEY');
    await expect(
      access.getByLabel('Jeton PRIM d’Île-de-France Mobilités', { exact: true }),
    ).toBeVisible();
    await access.screenshot({ path: `.local/screenshots/admin-key-add-${width}.png` });
    const cards = page.locator('#secrets article');
    await expect(cards.first()).toBeVisible();
    for (const card of await cards.all()) {
      const box = await card.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      expect(await card.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    }
    const before = await (await page.request.get('/api/admin/custom-provider')).json();
    const keys = ['CUSTOM_OPENAI_API_KEY', 'MISTRAL_API_KEY'];
    try {
      for (const key of keys) {
        expect(
          (
            await page.request.put('/api/admin/secrets/' + key, {
              headers: { origin },
              data: { value: 'test-only-memory-key' },
            })
          ).ok(),
        ).toBe(true);
      }
      await page
        .locator('#secrets')
        .getByRole('link', { name: /Choisir la voix/ })
        .click();
      const fold = page.getByRole('heading', { name: 'Extraction des souvenirs' });
      await fold.click();
      const memory = page.getByRole('group', { name: 'Fournisseur des souvenirs', exact: true });
      await expect(memory).toBeVisible();
      const box = await memory.boundingBox();
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      expect(await memory.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      // Avec OpenAI ou Mistral, rien d’autre à régler : les réglages du serveur n’apparaissent
      // qu’avec « Mon serveur ». La base est partagée par la série : le choix est posé d’abord.
      await memory.getByLabel('Fournisseur mémoire', { exact: true }).selectOption('openai');
      await expect(memory.getByLabel('URL de base', { exact: true })).toHaveCount(0);
      await memory.getByLabel('Fournisseur mémoire', { exact: true }).selectOption('custom');
      await memory.getByLabel('URL de base', { exact: true }).fill('http://127.0.0.1:11434/v1');
      await memory.getByLabel('Modèle mémoire', { exact: true }).fill('local-memory-model');
      const secours = memory.getByLabel('Secours mémoire', { exact: true });
      // Un serveur local repart sans secours : les conversations ne sortent pas de la maison.
      await expect(secours).toHaveValue('none');
      await secours.selectOption('mistral');
      await memory
        .getByRole('button', { name: 'Enregistrer la configuration', exact: true })
        .click();
      await expect(
        page.getByText('Fournisseur mémoire enregistré.', { exact: true }),
      ).toBeVisible();
      await page.reload();
      await fold.click();
      await expect(memory.getByLabel('Modèle mémoire', { exact: true })).toHaveValue(
        'local-memory-model',
      );
      await expect(memory.getByLabel('Fournisseur mémoire', { exact: true })).toHaveValue('custom');
      await expect(secours).toHaveValue('mistral');
      await memory.getByLabel('Fournisseur mémoire', { exact: true }).selectOption('openai');
      await expect(secours).toHaveCount(0);
      await memory.getByLabel('Fournisseur mémoire', { exact: true }).selectOption('custom');
      await memory
        .getByRole('button', { name: 'Enregistrer la configuration', exact: true })
        .click();
      await expect(
        page.getByText('Fournisseur mémoire enregistré.', { exact: true }),
      ).toBeVisible();
      await page.reload();
      await fold.click();
      await expect(secours).toHaveValue('none');
      await memory.screenshot({ path: `.local/screenshots/pr12-memory-${width}.png` });
    } finally {
      await page.request.patch('/api/admin/custom-provider', { headers: { origin }, data: before });
      for (const key of keys)
        await page.request.delete('/api/admin/secrets/' + key, { headers: { origin } });
    }
    await page.goto('/admin#modules');
    await page.locator('#module-weather > summary').click();
    const weather = page
      .locator('[data-slot="card"]')
      .filter({ has: page.locator('#module-weather') });
    const field = weather.getByLabel('Jeton Météo Concept', { exact: true });
    await field.fill('meteo-inline-test-0123456789');
    await field
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'Enregistrer' })
      .click();
    try {
      await expect(weather.getByRole('button', { name: 'Ajouter une source' })).toBeEnabled();
    } finally {
      await page.request.delete('/api/admin/secrets/CORNELIUS_METEO_CONCEPT_TOKEN', {
        headers: { origin: new URL(page.url()).origin },
      });
    }
  });
}

test('la clé mémoire active la découverte sans exposer sa valeur', async ({ page }) => {
  await login(page, '/admin#access');
  const key = 'custom-memory-e2e-only-0123456789';
  await page.locator('#secrets').getByRole('button', { name: 'Ajouter une clé' }).click();
  await page
    .locator('#secrets')
    .getByLabel('Service à configurer')
    .selectOption('CUSTOM_OPENAI_API_KEY');
  const field = page.locator('#secrets').getByLabel('Clé mémoire personnalisée', { exact: true });
  await field.fill(key);
  try {
    await field
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'Enregistrer', exact: true })
      .click();
    await expect(field).toHaveCount(0);
    await page
      .locator('#secrets')
      .getByRole('link', { name: /Choisir la voix/ })
      .click();
    await page.getByRole('heading', { name: 'Extraction des souvenirs' }).click();
    const memory = page.getByRole('group', { name: 'Fournisseur des souvenirs', exact: true });
    await memory.getByLabel('Fournisseur mémoire', { exact: true }).selectOption('custom');
    await memory.getByLabel('URL de base', { exact: true }).fill('http://127.0.0.1:11434/v1');
    await expect(
      memory.getByRole('button', { name: 'Détecter les modèles', exact: true }),
    ).toBeEnabled();
    const saved = await (await page.request.get('/api/admin/custom-provider')).json();
    await page.route('**/api/admin/custom-provider/models', async (route) => {
      expect(route.request().postDataJSON()).toEqual({ baseUrl: 'http://127.0.0.1:11434/v1' });
      await route.fulfill({ json: { ...saved, models: ['local-test'] } });
    });
    await memory.getByRole('button', { name: 'Détecter les modèles' }).click();
    await expect(memory.locator('datalist option')).toHaveAttribute('value', 'local-test');
    await expect(memory.getByLabel('Modèle mémoire')).toHaveValue('');
    expect(await (await page.request.get('/api/admin/custom-provider')).json()).toEqual(saved);
    await memory.getByLabel('URL de base').fill('http://127.0.0.1:11435/v1');
    await expect(memory.locator('datalist option')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(key);
  } finally {
    await page.request.delete('/api/admin/secrets/CUSTOM_OPENAI_API_KEY', {
      headers: { origin: new URL(page.url()).origin },
    });
  }
});
