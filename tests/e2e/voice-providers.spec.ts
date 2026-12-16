import { expect, test } from '@playwright/test';
import { login, origin, screenshots } from './env';

test('les logos sont chargés localement et le choix reste accessible au clavier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, '/admin#assistant');
  const providers = page.getByRole('group', { name: 'Fournisseur de la conversation' });
  await providers.screenshot({ path: screenshots + '/fournisseurs-mobile.png' });
  for (const [id, label] of [
    ['openai', 'OpenAI · GPT Live'],
    ['mistral', 'Mistral · Voxtral 3'],
    ['xai', 'xAI · Grok Voice'],
    ['localive', 'Localive'],
  ] as const) {
    if (id === 'localive') await page.getByRole('radio', { name: 'Local / personnalisé' }).check();
    const option = providers.getByRole('radio', { name: label, exact: true });
    const logo = providers.locator('label').filter({ hasText: label }).locator('img');
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('alt', '');
    await expect(logo).toHaveAttribute('src', new RegExp('^/assets/' + id + '-'));
    await expect
      .poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await logo.click();
    await expect(option).toBeChecked();
  }
  await providers.getByRole('radio', { name: 'Localive' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(providers.getByRole('radio', { name: 'Serveur compatible Live' })).toBeChecked();
  await expect(page.getByLabel('Serveur Live', { exact: true })).toBeVisible();
});

test('le fournisseur se prépare sans changer la conversation, ni la mémoire', async ({ page }) => {
  await login(page, '/admin#assistant');
  const providers = page.getByRole('group', { name: 'Fournisseur de la conversation' });
  const provider = providers.locator('input:checked');
  const speech = page.locator('#speech-voice');
  const current = async () =>
    (await (await page.request.get('/api/state')).json()).state.voiceProvider;
  await expect(speech).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Distant' })).toBeChecked();
  await expect(providers.getByRole('radio')).toHaveCount(3);
  await expect(providers.getByRole('radio', { name: 'Localive' })).toHaveCount(0);
  const memory = await (await page.request.get('/api/admin/custom-provider')).json();
  const initialVoice = await (await page.request.get('/api/admin/xai-voice')).json();
  const keys = ['MISTRAL_API_KEY', 'XAI_API_KEY', 'OPENAI_API_KEY'];
  const headers = { origin };
  try {
    await expect(page.getByLabel('Serveur Live', { exact: true })).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Extraction des souvenirs' })).toHaveCount(0);
    await page.screenshot({ path: screenshots + '/v1-voix.png', fullPage: true });
    await providers.screenshot({ path: screenshots + '/fournisseurs.png' });
    for (const [id, label] of [
      ['mistral', 'Mistral'],
      ['xai', 'xAI'],
      ['openai', 'OpenAI'],
    ] as const) {
      const previous = await current();
      await providers.getByRole('radio', { name: label }).check();
      const use = page.getByRole('button', { name: 'Utiliser ' + label, exact: true });
      await expect(use).toBeDisabled();
      await expect(speech).toBeHidden();
      const key = page.getByLabel('Clé ' + label, { exact: true });
      await key.fill('test-only-credential-' + id);
      await expect(provider).toBeDisabled();
      await expect(page.getByRole('radio', { name: 'Local / personnalisé' })).toBeDisabled();
      await key
        .locator('xpath=ancestor::form')
        .getByRole('button', { name: 'Enregistrer' })
        .click();
      await expect(use).toBeEnabled();
      expect(await current()).toBe(previous);
      await use.click();
      await expect(use).toBeHidden();
      expect(await current()).toBe(id);
      await page.reload();
      await expect(provider).toHaveValue(id);
      expect(await (await page.request.get('/api/admin/custom-provider')).json()).toEqual(memory);
      if (id === 'mistral') {
        await expect(page.getByText(/voix Marie/)).toBeVisible();
        await expect(page.getByText('Réglages avancés', { exact: true })).toBeHidden();
        await page.goto('/admin#access/openai');
        await expect(page).toHaveURL(/#assistant\/openai$/);
        await expect(provider).toHaveValue('openai');
        await page.reload();
        await expect(provider).toHaveValue('openai');
        expect(await current()).toBe('mistral');
        await page.goto('/admin#assistant');
        await expect(provider).toHaveValue('mistral');
      } else if (id === 'xai') {
        const voice = page.getByLabel('Voix de Grok');
        await voice.selectOption('rex');
        await expect(voice).toHaveValue('rex');
        await page.route('**/api/admin/xai-voice', (route) =>
          route.fulfill({ status: 409, json: { error: 'Voix refusée pour le test.' } }),
        );
        await voice.selectOption('leo');
        await expect(page.getByText('Voix refusée pour le test.')).toBeVisible();
        await expect(voice).toHaveValue('rex');
        await page.setViewportSize({ width: 320, height: 900 });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);
        await page.screenshot({ path: screenshots + '/v1-grok-mobile.png', fullPage: true });
      }
    }
    await expect(speech).toBeVisible();
  } finally {
    await page.request.put('/api/admin/secrets/OPENAI_API_KEY', {
      headers,
      data: { value: 'test-only-restore-key' },
    });
    await page.request.patch('/api/admin/voice-provider', {
      headers,
      data: { provider: 'openai' },
    });
    await page.request.patch('/api/admin/xai-voice', { headers, data: initialVoice });
    for (const key of keys) await page.request.delete('/api/admin/secrets/' + key, { headers });
  }
});

test('le serveur personnalisé et OpenAI se choisissent sans partager les adresses ni les clés', async ({
  page,
}) => {
  const headers = { origin };
  const url = '/api/admin/live-endpoint';
  const serverKey = 'CORNELIUS_LIVE_API_KEY';
  const baseUrl = 'http://127.0.0.1:9889/v1';
  const endpoint = async () => (await page.request.get(url)).json();
  await page.route('**/api/admin/live-endpoint/models', (route) =>
    route.fulfill({
      json: {
        baseUrl,
        customBaseUrl: baseUrl,
        effectiveBaseUrl: baseUrl,
        envBaseUrl: '',
        source: 'admin',
        kind: 'compatible',
        models: ['test'],
      },
    }),
  );
  await login(page, '/admin#assistant');
  const providers = page.getByRole('group', { name: 'Fournisseur de la conversation' });
  const compatible = providers.getByRole('radio', { name: 'Serveur compatible Live' });
  const personal = page.getByRole('radio', { name: 'Local / personnalisé' });
  const remote = page.getByRole('radio', { name: 'Distant' });
  await expect(remote).toBeChecked();
  const before = await endpoint();
  try {
    await personal.check();
    await expect(providers.getByRole('radio')).toHaveCount(2);
    await compatible.check();
    await page.getByLabel('Serveur Live', { exact: true }).fill(baseUrl);
    await expect(remote).toBeDisabled();
    const key = page.getByLabel('Clé du serveur Live', { exact: true });
    const use = page.getByRole('button', { name: 'Utiliser ce serveur' });
    await expect(use).toBeDisabled();
    await key.fill('cle-du-serveur');
    await expect(use).toBeEnabled();
    expect(await endpoint()).toEqual(before);
    await use.click();
    await expect(use).toHaveCount(0);
    expect((await endpoint()).effectiveBaseUrl).toBe(baseUrl);
    await page.reload();
    await expect(personal).toBeChecked();
    await expect(compatible).toBeChecked();
    const credentials = page.locator('details').filter({ hasText: 'Clé du serveur Live' });
    await credentials.locator('summary').click();
    await credentials.getByRole('button', { name: 'Remplacer' }).click();
    await key.fill('cle-du-serveur-5678');
    const refreshed = page.waitForResponse(
      (response) => response.url().endsWith(url) && response.request().method() === 'GET',
    );
    const models = page.waitForResponse('**/api/admin/live-endpoint/models');
    await credentials.getByRole('button', { name: 'Enregistrer' }).click();
    expect((await refreshed).ok()).toBe(true);
    expect((await models).ok()).toBe(true);
    await expect(credentials).toContainText('5678');
    await remote.check();
    await expect(page.getByLabel('Serveur Live', { exact: true })).toHaveCount(0);
    const openai = page.getByLabel('Clé OpenAI', { exact: true });
    await expect(openai).toHaveValue('');
    await openai.fill('cle-openai-test');
    await openai
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'Enregistrer' })
      .click();
    await page.getByRole('button', { name: 'Utiliser OpenAI' }).click();
    await expect(page.getByRole('button', { name: 'Utiliser OpenAI' })).toHaveCount(0);
    expect((await endpoint()).effectiveBaseUrl).toBe(before.effectiveBaseUrl);
    await personal.check();
    await compatible.check();
    await expect(page.getByLabel('Serveur Live', { exact: true })).toHaveValue(baseUrl);
    await expect(use).toBeEnabled();
    await expect(key).toBeHidden();
    // Changer puis retirer la clé du serveur inactif ne doit jamais le réactiver.
    await credentials.locator('summary').click();
    await credentials.getByRole('button', { name: 'Remplacer' }).click();
    await key.fill('cle-remplacee-1234');
    await credentials.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(credentials).toContainText('1234');
    expect((await endpoint()).effectiveBaseUrl).toBe(before.effectiveBaseUrl);
    await credentials.getByRole('button', { name: 'Effacer' }).click();
    await credentials.getByRole('alertdialog').getByRole('button', { name: 'Effacer' }).click();
    await expect(key).toHaveValue('');
    await expect(use).toBeDisabled();
    expect((await endpoint()).effectiveBaseUrl).toBe(before.effectiveBaseUrl);
  } finally {
    await page.request.patch(url, { headers, data: { baseUrl: before.baseUrl } });
    await page.request.delete('/api/admin/secrets/' + serverKey, {
      headers,
      data: { boundUrl: baseUrl },
    });
    await page.request.delete('/api/admin/secrets/OPENAI_API_KEY', { headers });
  }
});

test('une adresse Localive historique est reconnue et sa clé ne suit pas une nouvelle adresse', async ({
  page,
}) => {
  const baseUrl = 'http://127.0.0.1:8787/v1';
  await page.route('**/api/admin/live-endpoint', (route) =>
    route.fulfill({
      json: {
        baseUrl,
        effectiveBaseUrl: baseUrl,
        customBaseUrl: baseUrl,
        legacyKey: true,
        envBaseUrl: '',
        source: 'admin',
        kind: 'localive',
        models: ['test'],
      },
    }),
  );
  await login(page, '/admin#assistant');
  await expect(page.getByLabel('Voix de Localive')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Local / personnalisé' })).toBeChecked();
  const compatible = page.getByRole('radio', { name: 'Serveur compatible Live' });
  await expect(compatible).toBeChecked();
  await expect(page.getByText(/transmet encore la clé OpenAI/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Obtenir la clé sur platform/ })).toHaveCount(0);
  const url = page.getByLabel('Serveur Live', { exact: true });
  await expect(url).toHaveValue(baseUrl);
  await url.fill('http://127.0.0.1:8888/v1');
  await expect(page.getByLabel('Clé du serveur Live', { exact: true })).toHaveValue('');
  await expect(page.getByText(/valeur fictive de huit caractères/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
  await expect(compatible).toBeDisabled();
  await page.getByRole('button', { name: 'Annuler les modifications' }).click();
  await expect(url).toHaveValue(baseUrl);
  await expect(compatible).toBeEnabled();
});
