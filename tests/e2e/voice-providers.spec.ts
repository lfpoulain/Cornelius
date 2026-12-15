import { expect, test } from '@playwright/test';
import { login, origin, screenshots } from './env';

test('le fournisseur se prépare sans changer la conversation, ni la mémoire', async ({ page }) => {
  await login(page, '/admin#assistant');
  const provider = page.getByLabel('Fournisseur de la conversation');
  const speech = page.locator('#speech-voice');
  const current = async () =>
    (await (await page.request.get('/api/state')).json()).state.voiceProvider;
  await expect(speech).toBeVisible();
  const memory = await (await page.request.get('/api/admin/custom-provider')).json();
  const initialVoice = await (await page.request.get('/api/admin/xai-voice')).json();
  const keys = ['MISTRAL_API_KEY', 'XAI_API_KEY', 'OPENAI_API_KEY'];
  const headers = { origin };
  try {
    await expect(page.getByLabel('Serveur Live', { exact: true })).toBeHidden();
    await expect(page.getByLabel('Fournisseur mémoire')).toBeHidden();
    await page.screenshot({ path: screenshots + '/v1-voix.png', fullPage: true });
    for (const [id, label] of [
      ['mistral', 'Mistral'],
      ['xai', 'xAI'],
      ['openai', 'OpenAI'],
    ] as const) {
      const previous = await current();
      await provider.selectOption(id);
      const use = page.getByRole('button', { name: 'Utiliser ' + label, exact: true });
      await expect(use).toBeDisabled();
      await expect(speech).toBeHidden();
      const key = page.getByLabel('Clé ' + label, { exact: true });
      await key.fill('test-only-credential-' + id);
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

test('Localive est identifié même si le serveur est replié et une adresse non enregistrée reste protégée', async ({
  page,
}) => {
  const baseUrl = 'http://127.0.0.1:8787/v1';
  await page.route('**/api/admin/live-endpoint', (route) =>
    route.fulfill({
      json: {
        baseUrl,
        effectiveBaseUrl: baseUrl,
        envBaseUrl: '',
        source: 'admin',
        kind: 'localive',
        models: ['test'],
      },
    }),
  );
  await login(page, '/admin#assistant');
  await expect(page.getByLabel('Voix de Localive')).toBeVisible();
  await expect(page.getByText(/reçoit le son et la clé OpenAI/)).toContainText(baseUrl);
  await expect(page.getByText('Clé du serveur Live', { exact: true })).toBeVisible();
  await expect(page.getByText(/valeur fictive de huit caractères/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Obtenir la clé sur platform/ })).toHaveCount(0);
  const url = page.getByLabel('Serveur Live', { exact: true });
  await expect(url).toBeHidden();
  await page.locator('summary').filter({ hasText: 'Serveur Live' }).click();
  await url.fill('http://127.0.0.1:8888/v1');
  await expect(page.getByLabel('Fournisseur de la conversation')).toBeDisabled();
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(url).toHaveValue(baseUrl);
  await expect(page.getByLabel('Fournisseur de la conversation')).toBeEnabled();
});
