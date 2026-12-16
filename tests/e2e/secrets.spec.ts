import { expect, test } from '@playwright/test';
import { login, origin } from './env';

for (const portable of [false, true]) {
  test(`Accès et sécurité n’expose aucune clé, ${portable ? 'avec' : 'sans'} Cornelius portable`, async ({
    page,
  }) => {
    const requests: string[] = [];
    await page.route('**/api/admin/portable', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), configured: portable, state: 'stopped' },
      });
    });
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/api/admin/secrets')) requests.push(path);
    });
    await login(page, '/admin#access');
    await expect(page.getByRole('heading', { level: 1, name: 'Accès et sécurité' })).toBeVisible();
    const access = page.locator('.admin-settings');
    await expect(access.locator('[data-slot="card-title"]')).toHaveText([
      'Mot de passe administrateur',
      'Accès depuis le réseau local',
      ...(portable ? [/^Cornelius portable/] : []),
    ]);
    await expect(access.locator('#secrets')).toHaveCount(0);
    expect(requests).toEqual([]);
    await access.screenshot({
      path: `.local/screenshots/admin-access${portable ? '-portable' : ''}.png`,
    });
  });
}

test('le jeton reste gérable dans son seul module, même après rechargement', async ({ page }) => {
  await login(page, '/admin#modules');
  const card = page.locator('#module-weather');
  await card.locator('summary').first().click();
  const field = card.getByLabel('Jeton Météo Concept', { exact: true });
  await field.fill('court');
  await expect(field).toHaveAccessibleDescription(/au moins 8 caractères/);
  await expect(card.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await field.fill('meteo-e2e-token-0123456789wxyz');
  try {
    await field
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'Enregistrer' })
      .click();
    await expect(card.getByText('Dans l’administration (se termine par wxyz)')).toBeVisible();
    // La valeur ne revient jamais dans la page.
    await expect(page.locator('body')).not.toContainText('meteo-e2e-token');

    await page.reload();
    await card.locator('summary').first().click();
    const saved = card;
    await expect(field).toHaveCount(0);
    await saved.getByRole('button', { name: 'Remplacer' }).click();
    await expect(field).toHaveValue('');
    await field.fill('test-only-second-value-1234');
    await saved.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(saved).toContainText('se termine par 1234');
    await saved.getByRole('button', { name: 'Effacer' }).click();
    await saved.getByRole('button', { name: 'Annuler' }).click();
    await expect(saved.getByRole('button', { name: 'Effacer' })).toBeFocused();
    await card.screenshot({ path: '.local/screenshots/admin-keys-saved.png' });
    await expect(card.getByRole('button', { name: 'Ajouter une source' })).toBeEnabled();
    await page.getByRole('button', { name: 'Accès et sécurité', exact: true }).click();
    const access = page.locator('.admin-settings');
    await expect(
      access.getByRole('heading', { name: 'Mot de passe administrateur' }),
    ).toBeVisible();
    await expect(access).not.toContainText('Météo Concept');
    await expect(access).not.toContainText('se termine par 1234');
    await page.getByRole('button', { name: 'Modules', exact: true }).click();
    await card.locator('summary').first().click();
    await saved.getByRole('button', { name: 'Effacer' }).click();
    await saved.getByRole('alertdialog').getByRole('button', { name: 'Effacer' }).click();
    await expect(card.getByRole('button', { name: 'Ajouter une source' })).toBeDisabled();
    await expect(field).toHaveValue('');
  } finally {
    await page.request.delete('/api/admin/secrets/CORNELIUS_METEO_CONCEPT_TOKEN', {
      headers: { origin: new URL(page.url()).origin },
    });
  }
});

test('l’ancien lien des annonces ouvre leur jeton dans le module Home Assistant', async ({
  page,
}) => {
  await login(page, '/admin#access/annonces');
  await expect(page).toHaveURL(/#modules\/annonces$/);
  const module = page.locator('#module-home-assistant');
  const token = module.getByLabel('Jeton de déclenchement', { exact: true });
  await expect(token).toBeInViewport();
  await expect(page.locator('#secrets')).toHaveCount(0);
  await page.reload();
  await expect(token).toBeInViewport();
});

test('l’ancien lien OpenAI mène à la conversation et permet de remplacer la clé du fichier', async ({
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
  await login(page, '/admin#access/openai');
  await expect(page).toHaveURL(/#assistant\/openai$/);
  await expect(page.getByLabel('Fournisseur de la conversation')).toHaveValue('openai');
  const saved = page.locator('[data-slot="card"]').filter({ hasText: 'Voix de Cornelius' });
  await expect(saved).toContainText('Dans le fichier .env (se termine par u7Qa)');
  await expect(saved.getByRole('button', { name: 'Effacer' })).toHaveCount(0);
  await saved.getByRole('button', { name: 'Remplacer' }).click();
  await expect(saved.getByLabel('Clé OpenAI', { exact: true })).toHaveValue('');
  await expect(saved).toContainText('priorité sur le fichier .env');
  await saved.getByRole('button', { name: 'Annuler' }).click();
  await expect(saved).toContainText('u7Qa');
});

test('Home Assistant gère le jeton des annonces sans connexion préalable', async ({ page }) => {
  await login(page, '/admin#modules');
  const module = page.locator('#module-home-assistant');
  await module.locator('summary').first().click();
  const input = module.getByLabel('Jeton de déclenchement', { exact: true });
  await expect(input).toBeHidden();
  await module.getByText('Annonces et déclenchement à distance', { exact: true }).click();
  await input.fill('only-for-test-trigger-4567');
  try {
    await input
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'Enregistrer' })
      .click();
    await expect(module).toContainText('se termine par 4567');
    await expect(module).not.toContainText('only-for-test-trigger');
    await module.getByRole('button', { name: 'Effacer', exact: true }).click();
    await module.getByRole('alertdialog').getByRole('button', { name: 'Effacer' }).click();
    await expect(input).toHaveValue('');
  } finally {
    await page.request.delete('/api/admin/secrets/CORNELIUS_TRIGGER_TOKEN', {
      headers: { origin },
    });
  }
});

for (const width of [390, 1440]) {
  test(`les cartes et le formulaire du module restent accessibles à ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await login(page, '/admin#modules');
    const transit = page.locator('#module-transit');
    await transit.locator('summary').first().click();
    await expect(
      transit.getByLabel('Jeton PRIM d’Île-de-France Mobilités', { exact: true }),
    ).toBeVisible();
    await transit.screenshot({ path: `.local/screenshots/admin-key-add-${width}.png` });
    for (const card of await page.locator('.admin-module-card:visible').all()) {
      const box = await card.boundingBox();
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
      await page.goto('/admin#memory');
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
      const backup = memory.getByRole('group', { name: 'Clé Mistral', exact: true });
      await backup.getByRole('button', { name: 'Remplacer' }).click();
      await backup.getByLabel('Clé Mistral', { exact: true }).fill('test-only-backup-key-9876');
      await expect(secours).toBeDisabled();
      await backup.getByRole('button', { name: 'Enregistrer', exact: true }).click();
      await expect(backup).toContainText('se termine par 9876');
      await expect(secours).toBeEnabled();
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

test('la conversation et la mémoire partagent la même clé OpenAI', async ({ page }) => {
  await login(page, '/admin#memory');
  await page.getByRole('heading', { name: 'Extraction des souvenirs' }).click();
  const memory = page.getByRole('group', { name: 'Fournisseur des souvenirs', exact: true });
  await expect(memory.getByLabel('Fournisseur mémoire', { exact: true })).toHaveValue('openai');
  await memory.getByLabel('Clé OpenAI', { exact: true }).fill('test-only-shared-key-abcd');
  try {
    await memory.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(memory).toContainText('se termine par abcd');
    await page.goto('/admin#assistant');
    const voice = page.locator('[data-slot="card"]').filter({ hasText: 'Voix de Cornelius' });
    await expect(voice).toContainText('se termine par abcd');
    await voice.getByRole('button', { name: 'Remplacer' }).click();
    await voice.getByLabel('Clé OpenAI', { exact: true }).fill('test-only-shared-key-efgh');
    await voice.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(voice).toContainText('se termine par efgh');
    await page.goto('/admin#memory');
    await page.getByRole('heading', { name: 'Extraction des souvenirs' }).click();
    await expect(memory).toContainText('se termine par efgh');
  } finally {
    await page.request.delete('/api/admin/secrets/OPENAI_API_KEY', { headers: { origin } });
  }
});

test('la clé mémoire se remplace et s’efface sans exposer sa valeur', async ({ page }) => {
  await login(page, '/admin#memory');
  const key = 'custom-memory-e2e-only-0123456789';
  await page.getByRole('heading', { name: 'Extraction des souvenirs' }).click();
  const memory = page.getByRole('group', { name: 'Fournisseur des souvenirs', exact: true });
  await memory.getByLabel('Fournisseur mémoire', { exact: true }).selectOption('custom');
  const field = memory.getByLabel('Clé mémoire personnalisée', { exact: true });
  await field.fill(key);
  try {
    await field
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'Enregistrer', exact: true })
      .click();
    await expect(field).toHaveCount(0);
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
    await memory.getByRole('button', { name: 'Remplacer' }).click();
    await expect(field).toHaveValue('');
    await field.fill('custom-memory-replaced-4321');
    await memory.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(memory).toContainText('se termine par 4321');
    await memory.getByRole('button', { name: 'Effacer', exact: true }).click();
    await memory.getByRole('alertdialog').getByRole('button', { name: 'Effacer' }).click();
    await expect(field).toHaveValue('');
    await expect(memory.getByRole('button', { name: 'Détecter les modèles' })).toBeDisabled();
  } finally {
    await page.request.delete('/api/admin/secrets/CUSTOM_OPENAI_API_KEY', {
      headers: { origin: new URL(page.url()).origin },
    });
  }
});
